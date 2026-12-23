/**
 * Le seul voisin d'une cage, et la seule sortie. Il laisse passer des questions aux IA, rien d'autre :
 *   /ia/<fournisseur>/…  vers l'Edge Function ia-tour, avec le passe du moment (OpenCode ne l'a pas) ;
 *   /zen/v1/…            vers opencode.ai, pour les seuls modèles offerts de commun/agents.js.
 * Journal : une ligne par échange, jamais son contenu.
 */
import { createServer } from 'node:http'
import { AGENTS } from '../commun/agents.js'

const SUPABASE = process.env.SUPABASE ?? ''
const ZEN = process.env.ZEN || 'https://opencode.ai/zen'
const OUTILS = process.env.OUTILS === '1'
const SECRET = process.env.SECRET ?? ''
let passe = process.env.PASSE ?? ''

const MAX = 1_000_000
const OFFERTS = new Set(AGENTS.filter((a) => a.cle === null).flatMap((a) => a.modeles))
const RELAIS = new Set(AGENTS.filter((a) => a.cle).map((a) => `/ia/${a.cle}/${a.cle === 'anthropic' ? 'messages' : 'chat/completions'}`))
const ZENS = new Set(['/zen/v1/chat/completions', '/zen/v1/responses', '/zen/v1/messages'])

/** Une cage qui s'emballe s'arrête là. */
const PAR_MINUTE = 40
/** @type {number[]} */
let departs = []
function trop() {
  const t = Date.now()
  departs = departs.filter((d) => t - d < 60_000)
  return departs.length >= PAR_MINUTE || !departs.push(t)
}

/**
 * Où va cette demande, ou pourquoi elle est refusée.
 * @param {string} methode @param {string} chemin @param {any} corps @param {boolean} outils
 * @returns {{ url: string, zen: boolean } | { refus: string }}
 */
export function aiguiller(methode, chemin, corps, outils = OUTILS) {
  if (methode !== 'POST') return { refus: 'méthode' }
  const zen = ZENS.has(chemin)
  if (!zen && !RELAIS.has(chemin)) return { refus: 'adresse' }
  if (!corps || typeof corps !== 'object') return { refus: 'demande illisible' }
  if (zen && !OFFERTS.has(corps.model)) return { refus: 'modèle hors de la liste' }
  if (!outils && ['tools', 'functions', 'tool_choice'].some((k) => corps[k] !== undefined && !(Array.isArray(corps[k]) && !corps[k].length))) return { refus: 'outil proposé au modèle' }
  return zen ? { url: ZEN + chemin.slice(4), zen } : { url: `${SUPABASE}/functions/v1/ia-tour${chemin.slice(3)}`, zen }
}

/**
 * Quota de la minute : ça vaut la peine d'attendre. Quota du jour : non. Rend les millisecondes d'attente, ou 0.
 * @param {string | null} apres  l'en-tête retry-after @param {string} texte @param {number} essai
 */
export function attente(apres, texte, essai) {
  if (!OUTILS || essai >= 3 || /per.?day|daily|perday|insufficient|billing|credit|limite du jour/i.test(texte)) return 0
  const s = Number(apres) || Number(/retry in ([\d.]+)s/i.exec(texte)?.[1]) || 15 * (essai + 1)
  return s <= 65 ? Math.ceil(s * 1000) + 500 : 0
}

const dormir = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms))
const A_PART = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding', 'x-nido-passe', 'expect', 'upgrade', 'keep-alive', 'te', 'trailer'])

const serveur = createServer(async (q, r) => {
  const chemin = (q.url ?? '').split('?')[0]
  const repondre = (/** @type {number} */ code, /** @type {string} */ message) => {
    if (r.headersSent) return void r.end()
    r.writeHead(code, { 'content-type': 'application/json' })
    r.end(JSON.stringify({ error: { message } }))
  }
  try {
    /** @type {Buffer[]} */
    const morceaux = []
    let taille = 0
    for await (const m of q) {
      if ((taille += m.length) > MAX) return repondre(413, 'Demande trop longue')
      morceaux.push(m)
    }
    const brut = Buffer.concat(morceaux)
    if (SECRET && chemin === '/passe' && q.headers['x-secret'] === SECRET) { passe = brut.toString(); return repondre(200, 'ok') }
    let corps = null
    try { corps = JSON.parse(brut.toString()) } catch { /* illisible : refusé juste après */ }
    const vers = aiguiller(q.method ?? '', chemin, corps)
    if ('refus' in vers || trop()) {
      const refus = 'refus' in vers ? vers.refus : 'trop de demandes'
      console.log(`${new Date().toISOString()} REFUS ${refus} ${q.method} ${chemin.slice(0, 80)}`)
      return repondre(403, `Refusé par le portier : ${refus}`)
    }
    /** @type {Record<string, string>} */
    const entetes = vers.zen
      ? Object.fromEntries(Object.entries(q.headers).filter(([k, v]) => typeof v === 'string' && !A_PART.has(k)).map(([k, v]) => [k, String(v)]))
      : { 'content-type': 'application/json', 'x-nido-passe': passe, ...(q.headers['anthropic-version'] && { 'anthropic-version': String(q.headers['anthropic-version']) }) }
    const fin = new AbortController()
    r.on('close', () => fin.abort())
    for (let essai = 0; ; essai++) {
      const s = await fetch(vers.url, { method: 'POST', headers: entetes, body: brut, redirect: 'error', signal: fin.signal })
      console.log(`${new Date().toISOString()} ${chemin} ${brut.length} octets, réponse ${s.status}`)
      if ([402, 429, 503, 529].includes(s.status)) {
        const ms = attente(s.headers.get('retry-after'), (await s.text()).slice(0, 4000), essai)
        if (ms) { await dormir(ms); continue }
        // OpenCode insisterait longtemps sur ces codes, et sur les mots anglais du message. 402 l'arrête net : au suivant.
        return repondre(402, 'Quota épuisé pour le moment')
      }
      r.writeHead(s.status, { 'content-type': s.headers.get('content-type') ?? 'application/json' })
      if (s.body) for await (const m of s.body) r.write(m)
      return void r.end()
    }
  } catch { repondre(502, 'Impossible de joindre l’IA') }
})
if (process.argv[1]?.endsWith('portier.js')) {
  serveur.listen(4000)
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0))
}

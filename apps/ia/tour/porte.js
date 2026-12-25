/**
 * La porte d'OpenCode : le seul voisin de sa cage, et sa seule sortie.
 *   POST /nido/v1/chat/completions  le modèle « Nido » : les agents se relaient ici, sur la conversation entière qu'envoie OpenCode ;
 *   CONNECT hôte:443                Internet en HTTPS (npm, git, relais du téléphone), jamais la maison ni la tour ;
 *   POST /passe                     le chef y dépose le passe du moment. La cage n'en connaît pas le secret.
 * Journal : une ligne par échange, jamais son contenu.
 */
import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { createServer } from 'node:http'
import { BlockList, connect, isIPv6 } from 'node:net'
import { enService } from '../commun/agents.js'

const SUPABASE = process.env.SUPABASE ?? ''
const ZEN = process.env.ZEN || 'https://opencode.ai/zen'
const SECRET = process.env.SECRET ?? ''
const MAX = 1_000_000

// 1. Internet, mais seulement Internet -----------------------------------------------------------------
const PRIVES = new BlockList()
for (const [r, n] of /** @type {[string, number][]} */ ([['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]])) PRIVES.addSubnet(r, n, 'ipv4')
// En IPv6, seul 2000::/3 est public ; on en retire les adresses qui en cachent une autre (6to4, Teredo).
const PUBLIC6 = new BlockList()
PUBLIC6.addSubnet('2000::', 3, 'ipv6')
const CACHE6 = new BlockList()
CACHE6.addSubnet('2001::', 32, 'ipv6')
CACHE6.addSubnet('2002::', 16, 'ipv6')

/** @param {string} ip */
export const publique = (ip) => (isIPv6(ip) ? PUBLIC6.check(ip, 'ipv6') && !CACHE6.check(ip, 'ipv6') : !PRIVES.check(ip, 'ipv4'))

/** L'adresse où aller, ou null. On se connecte à l'adresse vérifiée, pas au nom : il ne peut pas changer entre-temps. @param {string} cible */
export async function adresse(cible, chercher = lookup) {
  const m = /^([a-z0-9.-]{1,253}|\[[0-9a-f:.]+\]):443$/i.exec(cible)
  if (!m) return null
  const toutes = await chercher(m[1].replace(/^\[|\]$/g, ''), { all: true }).catch(() => [])
  return toutes.length && toutes.every((a) => publique(a.address)) ? toutes[0].address : null
}

// 2. Le relais ---------------------------------------------------------------------------------------------
/** @typedef {{ agent: string, cle: string | null, modele: string }} Coureur */
/** @type {{ passe: string, choix: unknown, cles: string[] }} */
let equipe = { passe: '', choix: [], cles: [] }

/** Claude n'est pas du relais : il parle un autre langage que les autres. @param {unknown} choix @param {string[]} cles @returns {Coureur[]} */
export const coureurs = (choix, cles) => enService(choix, cles).filter((a) => a.id !== 'anthropic')
  .flatMap((a) => a.modeles.map((modele) => ({ agent: a.id, cle: a.cle, modele })))

const court = (/** @type {string} */ id) => createHash('sha256').update(id).digest('hex').slice(0, 9)

/**
 * La même demande, dans ce que chaque fournisseur accepte. L'historique peut avoir été écrit par un autre.
 * @param {any} corps @param {Coureur} c
 */
export function traduire(corps, { agent, modele }) {
  const d = { ...corps, model: modele, messages: [] }
  for (const m of corps.messages ?? []) {
    const n = { ...m }
    if (agent !== 'opencode') { delete n.reasoning_content; delete n.reasoning_details; delete n.reasoning }
    if (n.tool_calls) {
      n.tool_calls = n.tool_calls.map((/** @type {any} */ t, /** @type {number} */ i) => {
        const { extra_content: signe, ...appel } = t
        // Gemini signe ses appels d'outil et refuse ceux qui ne le sont pas ; cette valeur, prévue par Google, sert pour ceux des autres.
        if (agent === 'gemini') return signe ? t : i ? appel : { ...appel, extra_content: { google: { thought_signature: 'skip_thought_signature_validator' } } }
        return agent === 'mistral' ? { ...appel, id: court(t.id) } : appel
      })
    }
    if (agent === 'mistral') {
      if (n.tool_call_id) n.tool_call_id = court(n.tool_call_id)
      // Il refuse une question juste après un résultat d'outil.
      if (n.role === 'user' && d.messages.at(-1)?.role === 'tool') d.messages.push({ role: 'assistant', content: 'D’accord.' })
    }
    d.messages.push(n)
  }
  if (agent === 'mistral') {
    if (d.max_completion_tokens) d.max_tokens = d.max_completion_tokens
    delete d.max_completion_tokens
    delete d.stream_options
  }
  return d
}

/** Combien de temps laisser un modèle tranquille après un refus. @param {number} code @param {string | null} apres @param {string} texte */
export function repos(code, apres, texte) {
  if (code === 400 || code === 413 || code === 422) return 0 // La demande ne lui va pas ; la suivante ira peut-être.
  if (code === 429 && !/per.?day|perday|daily|insufficient|billing|credit|limite du jour/i.test(texte)) {
    const s = Number(apres) || Number(/retry in ([\d.]+)s/i.exec(texte)?.[1])
    if (s) return Math.min(s, 600) * 1000
    return 60_000
  }
  return 600_000
}

/** @type {Map<string, number>} */
const auRepos = new Map()

/**
 * @param {any} corps
 * @param {Coureur[]} equipiers
 * @param {(c: Coureur, corps: string, fin: AbortSignal) => Promise<Response>} demander
 * @param {AbortSignal} parti  OpenCode a raccroché
 * @returns {Promise<{ type: string, debut: Uint8Array, suite: ReadableStreamDefaultReader<Uint8Array> } | null>}
 */
export async function relayer(corps, equipiers, demander, parti, premierMot = 45_000) {
  const cle = (/** @type {Coureur} */ c) => `${c.agent}/${c.modele}`
  const prets = equipiers.filter((c) => (auRepos.get(cle(c)) ?? 0) < Date.now())
  for (const c of prets.length ? prets : equipiers) {
    if (parti.aborted) return null
    const fin = new AbortController()
    const couper = () => fin.abort()
    parti.addEventListener('abort', couper, { once: true })
    const montre = setTimeout(couper, premierMot)
    let pause = 600_000
    try {
      const r = await demander(c, JSON.stringify(traduire(corps, c)), fin.signal)
      if (r.ok && r.body) {
        // Tant que rien n'est parti vers OpenCode, on peut encore changer d'agent.
        const suite = r.body.getReader()
        const { value, done } = await suite.read()
        if (!done && !/^(data: )?\s*[[{]\s*\{?\s*"error"/.test(new TextDecoder().decode(value.slice(0, 200)))) {
          clearTimeout(montre)
          auRepos.delete(cle(c))
          console.log(`${new Date().toISOString()} ${cle(c)} répond`)
          return { type: r.headers.get('content-type') ?? 'application/json', debut: value, suite }
        }
      } else pause = repos(r.status, r.headers.get('retry-after'), (await r.text()).slice(0, 4000))
      console.log(`${new Date().toISOString()} ${cle(c)} passe la main (${r.status})`)
    } catch {
      if (parti.aborted) return null
      console.log(`${new Date().toISOString()} ${cle(c)} passe la main (muet)`)
    }
    clearTimeout(montre)
    fin.abort()
    if (pause) auRepos.set(cle(c), Date.now() + pause)
  }
  return null
}

/** @param {import('node:http').IncomingHttpHeaders} recus */
const demandeur = (recus) => (/** @type {Coureur} */ c, /** @type {string} */ corps, /** @type {AbortSignal} */ signal) => {
  /** @type {Record<string, string>} */
  const entetes = { 'content-type': 'application/json' }
  if (c.cle) entetes['x-nido-passe'] = equipe.passe
  else { // Les modèles offerts : OpenCode s'y présente lui-même.
    entetes.authorization = 'Bearer public'
    for (const [k, v] of Object.entries(recus)) if ((k.startsWith('x-opencode-') || k === 'user-agent') && typeof v === 'string') entetes[k] = v
  }
  return fetch(c.cle ? `${SUPABASE}/functions/v1/ia-tour/${c.cle}/chat/completions` : `${ZEN}/v1/chat/completions`,
    { method: 'POST', headers: entetes, body: corps, redirect: 'error', signal })
}

// 3. Le serveur --------------------------------------------------------------------------------------------
const serveur = createServer(async (q, r) => {
  const repondre = (/** @type {number} */ code, /** @type {string} */ message, entetes = {}) => {
    if (r.headersSent) return void r.end()
    r.writeHead(code, { 'content-type': 'application/json', ...entetes })
    r.end(JSON.stringify({ error: { message } }))
  }
  try {
    if (q.method !== 'POST') return repondre(403, 'Refusé par la porte')
    /** @type {Buffer[]} */
    const morceaux = []
    let taille = 0
    for await (const m of q) {
      if ((taille += m.length) > MAX) return repondre(413, 'Conversation trop longue : compacte-la ou ouvre une nouvelle session')
      morceaux.push(m)
    }
    const brut = Buffer.concat(morceaux).toString()
    if (q.url === '/passe' && SECRET && q.headers['x-secret'] === SECRET) { equipe = JSON.parse(brut); return repondre(200, 'ok') }
    if (q.url !== '/nido/v1/chat/completions') return repondre(403, 'Refusé par la porte')
    if (!equipe.passe) return repondre(503, 'La tour se prépare, réessaie dans une minute', { 'retry-after': '20' })
    const parti = new AbortController()
    r.on('close', () => parti.abort())
    const rep = await relayer(JSON.parse(brut), coureurs(equipe.choix, equipe.cles), demandeur(q.headers), parti.signal)
    // OpenCode attend et réessaie tout seul sur ce code : le travail reprend quand un quota revient.
    if (!rep) return repondre(429, 'Tous les agents sont à court de quota pour le moment', { 'retry-after': '60' })
    r.writeHead(200, { 'content-type': rep.type })
    r.write(rep.debut)
    for (;;) {
      const { value, done } = await rep.suite.read()
      if (done) break
      r.write(value)
    }
    r.end()
  } catch { if (r.headersSent) r.destroy(); else repondre(502, 'Impossible de joindre l’IA') }
})

serveur.on('connect', async (q, client, tete) => {
  client.on('error', () => {})
  const ou = await adresse(q.url ?? '')
  if (!ou) {
    console.log(`${new Date().toISOString()} REFUS ${String(q.url).replace(/[^\w.:[\]-]/g, '').slice(0, 80)}`)
    return void client.end('HTTP/1.1 403 Forbidden\r\n\r\n')
  }
  const dehors = connect(443, ou, () => {
    client.write('HTTP/1.1 200 OK\r\n\r\n')
    dehors.write(tete)
    dehors.pipe(client).pipe(dehors)
  })
  dehors.on('error', () => client.destroy())
  client.on('close', () => dehors.destroy())
  dehors.on('close', () => client.destroy())
})

if (process.argv[1]?.endsWith('porte.js')) {
  serveur.listen(4000)
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0))
}

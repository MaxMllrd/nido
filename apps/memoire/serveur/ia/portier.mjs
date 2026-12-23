/**
 * Tout ce qui entre et sort de l'OpenCode d'une personne passe ici, et rien d'autre. OpenCode est dans une cage : un réseau
 * sans issue, dont ce portier est le seul voisin.
 *   Entrée (4096), depuis l'appli : le mot de passe, une session Nido de cette personne vérifiée par double authentification,
 *     puis seulement la conversation et la liste des modèles.
 *   Sortie (4000), depuis OpenCode : seulement des questions aux IA dont la personne a donné la clé. La clé est ajoutée ici : OpenCode ne l'a pas.
 * Journal (docker logs) : une ligne par échange, jamais son contenu.
 */
import { createPublicKey, timingSafeEqual, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { request as requestHttps } from 'node:https'

const CAGE = { host: 'cage', port: 4096 }
const MAX_CORPS = 2_000_000
const PAR_MINUTE = 20
const PAR_JOUR = Number(process.env.IA_PAR_JOUR || 600)

/** Les seules adresses joignables, et le seul geste permis chez chacune : demander un texte. */
export const FOURNISSEURS = {
  mistral: { secret: process.env.IA_CLE_MISTRAL, hote: 'api.mistral.ai', chemin: /^\/v1\/chat\/completions$/, cle: (c) => ({ authorization: `Bearer ${c}` }) },
  google: { secret: process.env.IA_CLE_GOOGLE, hote: 'generativelanguage.googleapis.com', chemin: /^\/v1beta\/models\/[\w.-]+:(streamG|g)enerateContent$/, cle: (c) => ({ 'x-goog-api-key': c }) },
}

const noter = (quoi, detail) => console.log(`${new Date().toISOString()} ${quoi} ${detail}`)
const repondre = (r, code, corps) => {
  if (r.headersSent) return r.end()
  r.writeHead(code, { 'content-type': 'application/json' })
  r.end(JSON.stringify(corps ?? {}))
}
async function lireCorps(q) {
  const morceaux = []
  let taille = 0
  for await (const m of q) {
    if ((taille += m.length) > MAX_CORPS) return null
    morceaux.push(m)
  }
  return Buffer.concat(morceaux)
}

const attendu = Buffer.from(`Basic ${btoa(`opencode:${process.env.OPENCODE_SERVER_PASSWORD}`)}`)
function motDePasseBon(q) {
  const recu = Buffer.from(q.headers.authorization ?? '')
  return recu.length === attendu.length && timingSafeEqual(recu, attendu)
}

/**
 * La session Nido de la personne, signée par Supabase : la bonne personne, la double authentification, et pas périmée.
 * Le mot de passe de l'IA, même volé, ne sert donc à rien hors de l'appli ouverte par son propriétaire.
 */
function sessionBonne(q) {
  try {
    const [entete, contenu, signature, ...trop] = String(q.headers['x-nido-session']).split('.')
    const { alg, kid } = JSON.parse(Buffer.from(entete, 'base64url'))
    const jwk = JSON.parse(readFileSync('/travail/cles.json', 'utf8')).keys.find((k) => k.kid === kid)
    if (trop.length || !jwk || jwk.alg !== alg || !['ES256', 'RS256'].includes(alg)) return false
    const cle = { key: createPublicKey({ key: jwk, format: 'jwk' }), ...(alg === 'ES256' && { dsaEncoding: 'ieee-p1363' }) }
    if (!verify('sha256', Buffer.from(`${entete}.${contenu}`), cle, Buffer.from(signature, 'base64url'))) return false
    const c = JSON.parse(Buffer.from(contenu, 'base64url'))
    return c.sub === process.env.COMPTE && c.aal === 'aal2' && c.aud === 'authenticated' && c.role === 'authenticated' && c.exp > Date.now() / 1000
  } catch { return false }
}
/** Les essais de memoire.sh se lancent dans ce conteneur même : personne d'autre n'y est. */
const dIci = (q) => ['127.0.0.1', '::ffff:127.0.0.1'].includes(q.socket.remoteAddress)

const ouvert = [['GET', /^\/global\/health$/], ['POST', /^\/session$/], ['POST', /^\/session\/\w+\/message$/], ['DELETE', /^\/session\/\w+$/]]

async function modeles() {
  const r = await fetch(`http://${CAGE.host}:${CAGE.port}/config/providers`, { headers: { authorization: attendu.toString() } })
  if (!r.ok) throw new Error(`OpenCode : ${r.status}`)
  const { providers } = await r.json()
  const { defauts } = JSON.parse(readFileSync('/travail/defauts.json', 'utf8'))
  const liste = providers.flatMap((p) => Object.values(p.models)
    // Ni les modèles retirés, ni ceux qui ne discutent pas (voix, images, calcul de ressemblance).
    .filter((m) => m.status !== 'deprecated' && m.capabilities?.output?.text !== false && m.limit?.context && !/embed|-tts|-live/.test(m.id))
    .map((m) => ({ id: `${p.id}/${m.id}`, nom: m.name, contexte: m.limit.context, gratuit: !m.cost?.input && !m.cost?.output })))
  return { defauts, modeles: liste.sort((a, b) => a.nom.localeCompare(b.nom)) }
}

const entree = createServer(async (q, r) => {
  try {
    const { pathname } = new URL(q.url, 'http://ia')
    if (!motDePasseBon(q)) { noter('ENTREE refusée', 'mot de passe'); return repondre(r, 401) }
    if (!dIci(q) && (!sessionBonne(q) || (q.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin')) { noter('ENTREE refusée', 'session Nido'); return repondre(r, 403) }
    if (q.method === 'GET' && pathname === '/modeles') return repondre(r, 200, await modeles())
    if (!ouvert.some(([m, chemin]) => q.method === m && chemin.test(pathname))) { noter('ENTREE refusée', `${q.method} ${pathname.slice(0, 80)}`); return repondre(r, 404) }
    const corps = await lireCorps(q)
    if (!corps) return repondre(r, 413)
    const suite = request({ ...CAGE, method: q.method, path: pathname, headers: { authorization: attendu.toString(), 'content-type': 'application/json', 'content-length': corps.length } }, (s) => {
      r.writeHead(s.statusCode, { 'content-type': s.headers['content-type'] ?? 'application/json' })
      s.pipe(r)
    })
    suite.on('error', () => repondre(r, 502))
    r.on('close', () => suite.destroy())
    suite.end(corps)
  } catch { repondre(r, 502) }
})

/** Combien de questions sont parties : une boucle ou un vol de mot de passe ne vide pas le compte. */
const departs = []
function tropDeQuestions() {
  const t = Date.now()
  while (departs.length && t - departs[0] > 86_400_000) departs.shift()
  if (departs.length >= PAR_JOUR || departs.filter((d) => t - d < 60_000).length >= PAR_MINUTE) return true
  departs.push(t)
  return false
}

/**
 * Quota épuisé ou service surchargé : OpenCode insisterait longtemps. 402 l'arrête net, et l'appli passe au modèle suivant.
 * Le message ne cite ni le code d'origine ni ses mots anglais : OpenCode les cherche dans le texte, et insisterait aussi.
 */
const EPUISE = new Set([402, 429, 503, 529])
const sortie = createServer(async (q, r) => {
  const refuser = (code, pourquoi) => { noter('SORTIE refusée', pourquoi); repondre(r, code, { error: { message: `Refusé par le portier : ${pourquoi}` } }) }
  try {
    const { pathname, search } = new URL(q.url, 'http://ia')
    const fournisseur = Object.values(FOURNISSEURS).find((f) => f.secret && f.chemin.test(pathname))
    if (!fournisseur || q.method !== 'POST') return refuser(403, `${q.method} ${pathname.slice(0, 80)}`)
    const corps = await lireCorps(q)
    if (!corps) return refuser(413, 'question trop longue')
    let demande
    try { demande = JSON.parse(corps) } catch { return refuser(400, 'question illisible') }
    // Aucun outil n'est jamais proposé au modèle, même si OpenCode changeait d'avis.
    if (['tools', 'toolConfig', 'tool_choice', 'functions'].some((k) => demande[k] !== undefined && !(Array.isArray(demande[k]) && !demande[k].length))) return refuser(403, 'un outil était proposé au modèle')
    if (tropDeQuestions()) return refuser(403, 'trop de questions')
    const suite = requestHttps({
      host: fournisseur.hote, port: 443, method: 'POST', path: pathname + (search === '?alt=sse' ? search : ''), timeout: 170_000,
      headers: { 'content-type': 'application/json', 'content-length': corps.length, accept: q.headers.accept ?? '*/*', ...fournisseur.cle(fournisseur.secret) },
    }, (s) => {
      noter('SORTIE', `${fournisseur.hote} ${corps.length} octets, réponse ${s.statusCode}`)
      if (EPUISE.has(s.statusCode)) {
        s.resume()
        return repondre(r, 402, { error: { message: 'Modèle indisponible pour le moment' } })
      }
      // Ni redirection suivie, ni en-tête du fournisseur transmis.
      r.writeHead(s.statusCode, { 'content-type': s.headers['content-type'] ?? 'application/json' })
      s.pipe(r)
    })
    suite.on('timeout', () => suite.destroy())
    suite.on('error', (e) => { noter('SORTIE en échec', e.code ?? 'coupée'); repondre(r, 502, { error: { message: `Impossible de joindre ${fournisseur.hote}` } }) })
    r.on('close', () => suite.destroy())
    suite.end(corps)
  } catch { repondre(r, 502) }
})

entree.listen(4096)
sortie.listen(4000)
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0))

/**
 * Tout ce qui entre et sort de l'OpenCode d'une personne passe ici, et rien d'autre. OpenCode est dans une cage : un réseau
 * sans issue, dont ce portier est le seul voisin.
 *   Entrée (4096), depuis l'appli : une session Nido de cette personne vérifiée par double authentification,
 *     puis seulement la conversation, la liste des modèles et ses clés d'IA (les changer demande en plus un code à 6 chiffres récent).
 *   Sortie (4000), depuis OpenCode : seulement des questions aux IA dont la personne a donné la clé. La clé est ajoutée ici : OpenCode ne l'a pas,
 *     et rien ne permet de la relire.
 * Journal (docker logs) : une ligne par échange, jamais son contenu.
 */
import { createPublicKey, timingSafeEqual, verify } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { request as requestHttps } from 'node:https'

const CAGE = { host: 'cage', port: 4096 }
const MAX_CORPS = 2_000_000
const PAR_MINUTE = 20
const PAR_JOUR = Number(process.env.IA_PAR_JOUR || 600)

/** Les seules adresses joignables, et le seul geste permis chez chacune : demander un texte. */
export const FOURNISSEURS = {
  mistral: {
    hote: 'api.mistral.ai', chemin: /^\/v1\/chat\/completions$/, cle: (c) => ({ authorization: `Bearer ${c}` }), habituel: 'mistral-small-latest',
    essai: (m) => ['/v1/chat/completions', { model: m, messages: [{ role: 'user', content: 'Réponds : prêt.' }] }],
  },
  google: {
    hote: 'generativelanguage.googleapis.com', chemin: /^\/v1beta\/models\/[\w.-]+:(streamG|g)enerateContent$/, cle: (c) => ({ 'x-goog-api-key': c }), habituel: 'gemini-flash-latest',
    essai: (m) => [`/v1beta/models/${m}:generateContent`, { contents: [{ role: 'user', parts: [{ text: 'Réponds : prêt.' }] }] }],
  },
}

/** Les clés, dans l'ordre où leurs modèles servent : [["mistral", "…"], …]. Écrites par memoire.sh ou depuis l'appli. */
const FICHIER_CLES = '/travail/cles-ia/cles.json'
let cles = new Map(JSON.parse(readFileSync(FICHIER_CLES, 'utf8')))
function garderCles(neuves) {
  // À côté puis renommé : une coupure de courant ne laisse pas un fichier à moitié écrit.
  writeFileSync(`${FICHIER_CLES}.neuf`, JSON.stringify([...neuves]), { mode: 0o600 })
  renameSync(`${FICHIER_CLES}.neuf`, FICHIER_CLES)
  cles = neuves
}

/** Pose une question sans rien de personnel au fournisseur `nom` avec la clé `cle`. `refusee` : la clé elle-même ne marche pas. */
async function essayer(nom, cle) {
  const { hote, habituel, cle: entetes, essai } = FOURNISSEURS[nom]
  const [chemin, corps] = essai(habituel)
  let r, texte
  try {
    r = await fetch(`https://${hote}${chemin}`, { method: 'POST', redirect: 'error', headers: { ...entetes(cle), 'content-type': 'application/json' }, body: JSON.stringify(corps), signal: AbortSignal.timeout(30_000) })
    texte = await r.text()
  } catch (e) { return { ok: false, refusee: false, code: 0, cause: `La tour n’arrive pas à joindre ${hote}.`, message: String(e.cause?.code ?? e.name) } }
  noter('ESSAI', `${hote}, réponse ${r.status}`)
  if (r.ok) return { ok: true, code: r.status }
  let message = texte
  try { const j = JSON.parse(texte); message = j.error?.message ?? j.message ?? j.detail ?? texte } catch { /* pas du JSON */ }
  message = (typeof message === 'string' ? message : JSON.stringify(message)).replaceAll(cle, '(clé)').replace(/[^\x20-\x7e\u00a0-\u024f]+/g, ' ').slice(0, 200)
  const refusee = r.status === 401 || r.status === 403 || (r.status === 400 && /api.?key/i.test(message))
  const cause = refusee ? 'Clé refusée : mal copiée, effacée, ou sans droit sur ce modèle.'
    : r.status === 429 ? 'Quota épuisé, trop de demandes à la fois, ou offre pas encore activée sur ce compte.'
    : r.status === 402 ? 'Offre pas activée, ou crédit épuisé sur ce compte.'
    : r.status === 404 ? 'Ce modèle n’existe pas pour ce compte.'
    : r.status >= 500 ? 'Panne ou surcharge chez le fournisseur : réessaie plus tard.' : 'Demande refusée par le fournisseur.'
  return { ok: false, refusee, code: r.status, cause, message }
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

/** Le mot de passe d'OpenCode lui-même, entre la cage, ce portier et les essais de memoire.sh. La personne ne le voit jamais. */
const attendu = Buffer.from(`Basic ${btoa(`opencode:${process.env.OPENCODE_SERVER_PASSWORD}`)}`)
function motDePasseBon(q) {
  const recu = Buffer.from(q.headers.authorization ?? '')
  return recu.length === attendu.length && timingSafeEqual(recu, attendu)
}

/**
 * La session Nido de la personne, signée par Supabase : la bonne personne, la double authentification, et pas périmée.
 * Elle voyage dans un en-tête à part : un autre site ne peut pas la faire envoyer par le navigateur.
 */
function sessionDe(q) {
  try {
    const [entete, contenu, signature, ...trop] = String(q.headers['x-nido-session']).split('.')
    const { alg, kid } = JSON.parse(Buffer.from(entete, 'base64url'))
    const jwk = JSON.parse(readFileSync('/travail/cles.json', 'utf8')).keys.find((k) => k.kid === kid)
    if (trop.length || !jwk || jwk.alg !== alg || !['ES256', 'RS256'].includes(alg)) return null
    const cle = { key: createPublicKey({ key: jwk, format: 'jwk' }), ...(alg === 'ES256' && { dsaEncoding: 'ieee-p1363' }) }
    if (!verify('sha256', Buffer.from(`${entete}.${contenu}`), cle, Buffer.from(signature, 'base64url'))) return null
    const c = JSON.parse(Buffer.from(contenu, 'base64url'))
    return c.sub === process.env.COMPTE && c.aal === 'aal2' && c.aud === 'authenticated' && c.role === 'authenticated' && c.exp > Date.now() / 1000 ? c : null
  } catch { return null }
}
/** Le code à 6 chiffres vient d'être tapé : un appareil laissé ouvert ne suffit pas à changer une clé. */
const RECENT = 5 * 60
const codeRecent = (session) => Array.isArray(session?.amr) && session.amr.some((x) => x?.method === 'totp' && Math.abs(Date.now() / 1000 - x.timestamp) < RECENT)
/** Les essais de memoire.sh se lancent dans ce conteneur même : personne d'autre n'y est. */
const dIci = (q) => ['127.0.0.1', '::ffff:127.0.0.1'].includes(q.socket.remoteAddress) && motDePasseBon(q)

const ouvert = [['GET', /^\/global\/health$/], ['POST', /^\/session$/], ['POST', /^\/session\/\w+\/message$/], ['DELETE', /^\/session\/\w+$/]]

async function modeles() {
  const r = await fetch(`http://${CAGE.host}:${CAGE.port}/config/providers`, { headers: { authorization: attendu.toString() } })
  if (!r.ok) throw new Error(`OpenCode : ${r.status}`)
  const { providers } = await r.json()
  const liste = providers.filter((p) => cles.has(p.id)).flatMap((p) => Object.values(p.models)
    // Ni les modèles retirés, ni ceux qui ne discutent pas (voix, images, calcul de ressemblance).
    .filter((m) => m.status !== 'deprecated' && m.capabilities?.output?.text !== false && m.limit?.context && !/embed|-tts|-live/.test(m.id))
    .map((m) => ({ id: `${p.id}/${m.id}`, nom: m.name, contexte: m.limit.context, gratuit: !m.cost?.input && !m.cost?.output })))
  return { defauts: [...cles.keys()].map((n) => `${n}/${FOURNISSEURS[n].habituel}`), modeles: liste.sort((a, b) => a.nom.localeCompare(b.nom)) }
}

/** Quels fournisseurs ont une clé. Jamais la clé, ni même sa fin. */
const etatCles = () => Object.fromEntries(Object.keys(FOURNISSEURS).map((n) => [n, cles.has(n)]))

async function changerCle(q, r, nom, session) {
  if (!codeRecent(session)) { noter('CLE refusée', 'code à 6 chiffres trop ancien'); return repondre(r, 428) }
  const neuves = new Map(cles)
  if (q.method === 'DELETE') {
    neuves.delete(nom)
    garderCles(neuves)
    noter('CLE retirée', nom)
    return repondre(r, 200, { cles: etatCles() })
  }
  let cle
  try { cle = JSON.parse(await lireCorps(q)).cle } catch { /* illisible */ }
  if (typeof cle !== 'string' || !/^[\w.-]{16,300}$/.test(cle)) return repondre(r, 400)
  if (tropDeQuestions()) return repondre(r, 429)
  const essai = await essayer(nom, cle)
  // Une clé refusée ne remplace pas celle qui marche. Un quota épuisé, si : la clé est bonne.
  if (!essai.refusee && essai.code) {
    const suite = new Map(cles)
    suite.set(nom, cle)
    garderCles(suite)
    noter('CLE changée', nom)
  }
  return repondre(r, 200, { essai, cles: etatCles() })
}

const entree = createServer(async (q, r) => {
  try {
    const { pathname } = new URL(q.url, 'http://ia')
    const session = sessionDe(q)
    if (!dIci(q) && (!session || (q.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin')) { noter('ENTREE refusée', 'session Nido'); return repondre(r, 403) }
    if (q.method === 'GET' && pathname === '/modeles') return repondre(r, 200, await modeles())
    if (q.method === 'GET' && pathname === '/cles') return repondre(r, 200, { cles: etatCles() })
    const [, geste, nom] = /^\/(cles|essai)\/(\w+)$/.exec(pathname) ?? []
    if (nom && Object.hasOwn(FOURNISSEURS, nom)) {
      if (geste === 'cles' && ['PUT', 'DELETE'].includes(q.method)) return await changerCle(q, r, nom, session)
      if (geste === 'essai' && dIci(q) && cles.has(nom)) return repondre(r, 200, await essayer(nom, cles.get(nom)))
    }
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
    const [nom, fournisseur] = Object.entries(FOURNISSEURS).find(([n, f]) => cles.has(n) && f.chemin.test(pathname)) ?? []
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
      headers: { 'content-type': 'application/json', 'content-length': corps.length, accept: q.headers.accept ?? '*/*', ...fournisseur.cle(cles.get(nom)) },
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

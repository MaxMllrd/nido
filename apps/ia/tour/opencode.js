/** OpenCode : sa configuration, et une question posée à un modèle par son mode « serveur » (la discussion). */
import { AGENTS } from '../commun/agents.js'

/** @typedef {{ url: string, motDePasse: string }} Ouvert */

const CONSIGNE = `Tu es l’assistant de Nido, l’appli de la maison. Réponds dans la langue de la personne, en français par défaut.
Va droit au but, avec des mots simples. Mets en forme seulement si ça aide à lire.
Tu ne peux ni chercher sur Internet, ni ouvrir de fichier, ni agir ailleurs : si la question en a besoin, dis-le.
Si tu n’es pas sûr d’une information, dis-le aussi.
La demande peut commencer par la conversation déjà eue : continue-la naturellement, sans la résumer ni en parler. Une partie a pu être écrite par un autre modèle : reprends-la comme la tienne.`

const LIBRAIRIES = /** @type {Record<string, string>} */ ({ mistral: '@ai-sdk/mistral', anthropic: '@ai-sdk/anthropic' })

/** Le portier, seul voisin d'OpenCode : c'est lui qui sort, et la clé est ajoutée encore plus loin (ia-tour). */
const PORTIER = 'http://portier:4000'

/** Les fournisseurs, tous derrière le portier. @param {string} portier */
export const fournisseurs = (portier = PORTIER) => ({
  enabled_providers: AGENTS.map((a) => a.id),
  provider: Object.fromEntries(AGENTS.map((a) => [a.id, a.cle === null ? { options: { baseURL: `${portier}/zen/v1` } } : {
    npm: LIBRAIRIES[a.id] ?? '@ai-sdk/openai-compatible',
    name: a.nom,
    options: { baseURL: `${portier}/ia/${a.cle}`, apiKey: 'aucune' }, // Pas une vraie clé : elle reste dans le coffre-fort de Nido.
    models: Object.fromEntries(a.modeles.map((m) => [m, { name: m, tool_call: true, limit: { context: 128_000, output: 16_000 } }])),
  }])),
})

/** La discussion : aucun outil. */
export function configuration(portier = PORTIER) {
  return {
    autoupdate: false,
    share: 'disabled',
    permission: { '*': 'deny' },
    compaction: { auto: false },
    default_agent: 'nido',
    agent: { nido: { mode: 'primary', prompt: CONSIGNE, permission: { '*': 'deny' } } },
    ...fournisseurs(portier),
  }
}

/** Ce qu'il faut à OpenCode pour démarrer sans rien aller chercher ailleurs. @param {object} config */
export const environnement = (config) => ({
  OPENCODE_CONFIG_CONTENT: JSON.stringify(config),
  OPENCODE_DISABLE_AUTOUPDATE: '1',
  OPENCODE_DISABLE_MODELS_FETCH: '1',
  OPENCODE_DISABLE_LSP_DOWNLOAD: '1',
  OPENCODE_DISABLE_DEFAULT_PLUGINS: '1',
  OPENCODE_DISABLE_EXTERNAL_SKILLS: '1',
  OPENCODE_DISABLE_CLAUDE_CODE: '1',
  // Sinon il cherche des paquets au démarrage : 15 s de processeur pour rien.
  npm_config_registry: 'http://127.0.0.1:9',
  npm_config_fetch_retries: '0',
})

/** @param {Ouvert} o @param {string} methode @param {string} chemin @param {unknown} [corps] @param {AbortSignal} [signal] */
const appeler = (o, methode, chemin, corps, signal = AbortSignal.timeout(15_000)) => fetch(o.url + chemin, {
  method: methode,
  headers: { authorization: `Basic ${btoa(`opencode:${o.motDePasse}`)}`, 'content-type': 'application/json' },
  ...(corps !== undefined && { body: JSON.stringify(corps) }),
  signal,
})

/** @param {Ouvert} o */
export async function enForme(o) {
  // Délai court : une demande arrivée pendant le démarrage peut rester sans réponse pour toujours.
  try { return (await appeler(o, 'GET', '/global/health', undefined, AbortSignal.timeout(1_500))).ok } catch { return false }
}

/** @param {Ouvert} o @param {string} session */
export const arreter = (o, session) => appeler(o, 'POST', `/session/${session}/abort`, {})

/** @param {Response} r */
async function* evenements(r) {
  if (!r.body) return
  let reste = ''
  for await (const morceau of r.body.pipeThrough(new TextDecoderStream())) {
    const blocs = (reste + morceau).split('\n\n')
    reste = /** @type {string} */ (blocs.pop())
    for (const b of blocs) if (b.startsWith('data: ')) yield JSON.parse(b.slice(6))
  }
}

/** @param {number | undefined} code @param {string} message @returns {'quota' | 'cle' | 'panne'} */
export function raisonDe(code, message) {
  if (code === 429 || code === 402 || /quota|rate.?limit|too many|exhaust|credit|billing|trop de demandes/i.test(message)) return 'quota'
  if (code === 401 || code === 403 || /api.?key|unauthori|aucune cl/i.test(message)) return 'cle'
  return 'panne'
}

/** @typedef {{ texte: string, arrete: boolean } | { raison: 'quota' | 'cle' | 'panne' }} Resultat */

/**
 * Pose une question à un modèle. Au premier refus on rend la main : OpenCode, seul, insisterait des minutes.
 * @param {Ouvert} o
 * @param {{ fournisseur: string, modele: string, question: string, attente: number, limite: number }} q  attente : délai du premier mot
 * @param {(texte: string) => void} surTexte
 * @param {(session: string) => void} surSession
 * @returns {Promise<Resultat>}
 */
export async function demander(o, q, surTexte, surSession) {
  const fin = new AbortController()
  const total = setTimeout(() => fin.abort(), q.limite)
  let premier = setTimeout(() => fin.abort(), q.attente)
  let session = ''
  let texte = ''
  try {
    const flux = await appeler(o, 'GET', '/event', undefined, fin.signal)
    if (!flux.ok) return { raison: 'panne' }
    /** @type {Set<string>} Les morceaux de réponse, pour ne pas montrer la réflexion du modèle. */
    const reponses = new Set()
    for await (const { type, properties: p } of evenements(flux)) {
      if (type === 'server.connected') {
        const creee = await appeler(o, 'POST', '/session', { title: 'Nido' }) // Un titre donné évite qu'OpenCode en demande un à l'IA.
        if (!creee.ok) return { raison: 'panne' }
        session = (await creee.json()).id
        surSession(session)
        const lancee = await appeler(o, 'POST', `/session/${session}/prompt_async`, {
          agent: 'nido', model: { providerID: q.fournisseur, modelID: q.modele }, parts: [{ type: 'text', text: q.question }],
        })
        if (!lancee.ok) return { raison: 'panne' }
      }
      if (!session || p?.sessionID !== session) continue
      if (type === 'message.part.updated' && p.part.type === 'text') reponses.add(p.part.id)
      if (type === 'message.part.updated' && p.part.type === 'reasoning') { clearTimeout(premier) }
      if (type === 'message.part.delta' && p.field === 'text' && reponses.has(p.partID)) {
        clearTimeout(premier)
        texte += p.delta
        surTexte(p.delta)
      }
      if (type === 'session.status' && p.status.type === 'retry') return { raison: raisonDe(undefined, String(p.status.message)) }
      if (type === 'session.error') {
        if (p.error?.name === 'MessageAbortedError') return { texte, arrete: true }
        return { raison: raisonDe(p.error?.data?.statusCode, String(p.error?.data?.message ?? '')) }
      }
      if (type === 'session.idle') return texte.trim() ? { texte, arrete: false } : { raison: 'panne' }
    }
    return { raison: 'panne' }
  } catch {
    return { raison: 'panne' }
  } finally {
    clearTimeout(total)
    clearTimeout(premier)
    fin.abort()
    // La conversation est dans Nido : rien ne reste chez OpenCode.
    if (session) await arreter(o, session).then(() => appeler(o, 'DELETE', `/session/${session}`)).catch(() => {})
  }
}

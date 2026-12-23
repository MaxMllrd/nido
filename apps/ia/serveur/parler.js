/** Une question de bout en bout : la garder, réveiller OpenCode, faire répondre un agent, garder la réponse. */
import { enService } from '../commun/agents.js'
import { Refus } from './nido.js'
import { arreter } from './opencode.js'
import { relayer } from './relais.js'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * @typedef {{
 *   connecter: (auth: string | null) => Promise<import('./nido.js').Personne>,
 *   ouvrir: (qui: import('./nido.js').Personne, surReveil: () => void) => Promise<import('./opencode.js').Ouvert>,
 *   dejaOuverte: (id: string) => Promise<{ ouvert: import('./opencode.js').Ouvert } | null>,
 *   garderEnVie: (travail: Promise<unknown>) => void,
 *   delais?: { attente?: number, limite?: number },
 * }} Outils
 */

/** @param {unknown} e */
function refuser(e) {
  if (!(e instanceof Refus)) console.error('nido-ia', e instanceof Error ? e.message : 'erreur')
  return e instanceof Refus ? { code: e.code, message: e.message } : { code: 502, message: 'L’IA n’a pas pu démarrer. Réessaie dans un instant.' }
}
/** @param {unknown} e */
const reponseRefus = (e) => { const { code, message } = refuser(e); return Response.json({ message }, { status: code }) }

/** @param {Request} req */
async function lire(req) {
  const texte = await req.text()
  try { return JSON.parse(texte.length < 200_000 ? texte : '') } catch { throw new Refus(400, 'Demande illisible ou trop longue.') }
}

/**
 * POST { conversation: uuid | null, texte: string | null } → un flux d'événements. texte null : redemander la réponse.
 * @param {Request} req @param {Outils} outils
 */
export async function parler(req, outils) {
  try {
    const qui = await outils.connecter(req.headers.get('authorization'))
    const { conversation, texte } = await lire(req)
    if ((conversation !== null && !UUID.test(conversation)) || (texte !== null && typeof texte !== 'string')) throw new Refus(400, 'Demande illisible.')
    const agents = enService(...(await Promise.all([qui.choix(), qui.cles()])))
    if (!agents.length) throw new Refus(409, 'Aucun agent n’est allumé. Choisis-en un dans « Mes agents ».')
    const id = await qui.demander(conversation, texte)

    const encodeur = new TextEncoder()
    /** @type {ReadableStreamDefaultController<Uint8Array> | null} */
    let sortie = null
    const envoyer = (/** @type {string} */ s) => { try { sortie?.enqueue(encodeur.encode(s)) } catch { sortie = null } }
    const dire = (/** @type {unknown} */ n) => envoyer(`data: ${JSON.stringify(n)}\n\n`)

    const travail = async () => {
      dire({ quoi: 'conversation', id })
      const battement = setInterval(() => envoyer(': \n\n'), 10_000)
      try {
        const messages = await qui.messages(id)
        const ouvert = await outils.ouvrir(qui, () => dire({ quoi: 'reveil' }))
        const r = await relayer(ouvert, agents, messages, dire, outils.delais)
        if (!r.agent) dire({ quoi: 'erreur', message: 'Aucun agent n’a pu répondre.' })
        else if (!r.texte.trim()) dire({ quoi: 'erreur', message: 'Réponse arrêtée.' })
        else {
          await qui.repondre(id, { texte: r.texte.slice(0, 200_000), agent: r.agent, passages: r.passages })
          dire({ quoi: 'fini' })
        }
      } catch (e) {
        dire({ quoi: 'erreur', message: refuser(e).message })
      } finally {
        clearInterval(battement)
        try { sortie?.close() } catch { /* déjà fermé */ }
      }
    }
    const flux = new ReadableStream({
      start(c) {
        sortie = c
        // Le téléphone peut se verrouiller : la réponse va au bout et sera là au retour.
        outils.garderEnVie(travail())
      },
      cancel() { sortie = null },
    })
    return new Response(flux, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
  } catch (e) { return reponseRefus(e) }
}

/** DELETE { session } → arrête la réponse en cours ; ce qui est déjà écrit est gardé. @param {Request} req @param {Outils} outils */
export async function arreterReponse(req, outils) {
  try {
    const qui = await outils.connecter(req.headers.get('authorization'))
    const { session } = await lire(req)
    if (typeof session !== 'string' || !/^ses_\w{1,60}$/.test(session)) throw new Refus(400, 'Demande illisible.')
    const machine = await outils.dejaOuverte(qui.id)
    if (machine) await arreter(machine.ouvert, session)
    return new Response(null, { status: 204 })
  } catch (e) { return reponseRefus(e) }
}

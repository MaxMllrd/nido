/** Nido vu du serveur : tout passe par la session de la personne, donc par les règles d'accès de la base. Aucune clé secrète ici. */
export const SUPABASE = 'https://xekskwmyyafnjuumunqc.supabase.co'
const CLE_PUBLIQUE = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq'

/** Une erreur dont le message est écrit pour la personne. */
export class Refus extends Error {
  /** @param {number} code @param {string} message */
  constructor(code, message) { super(message); this.code = code }
}

/** @type {Record<string, [number, string]>} Les refus de ia_demander (voir la migration). */
const REFUS = {
  bloquee: [403, 'Tu n’as pas accès à Nido IA.'],
  introuvable: [404, 'Cette conversation n’existe plus.'],
  rien: [409, 'Cette question a déjà sa réponse.'],
  longueur: [400, 'Ta question est vide ou trop longue.'],
  limite: [429, 'Tu as posé 200 questions aujourd’hui, c’est la limite. À demain !'],
}

/** @typedef {{ auteur: 'moi' | 'ia', texte: string }} Message */

/**
 * @param {string | null} auth  l'en-tête « Bearer … » reçu de l'appli
 * @param {string} base
 */
export async function connecter(auth, base = SUPABASE) {
  const jeton = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(auth ?? '')?.[1]
  if (!jeton) throw new Refus(401, 'Reconnecte-toi à Nido.')
  /** @param {string} chemin @param {unknown} [corps] */
  const appeler = async (chemin, corps) => {
    const r = await fetch(base + chemin, {
      method: corps === undefined ? 'GET' : 'POST',
      headers: { apikey: CLE_PUBLIQUE, authorization: `Bearer ${jeton}`, 'content-type': 'application/json', prefer: 'return=minimal' },
      ...(corps !== undefined && { body: JSON.stringify(corps) }),
      signal: AbortSignal.timeout(15_000),
    })
    const texte = await r.text()
    const lu = texte ? JSON.parse(texte) : null
    if (r.status === 401) throw new Refus(401, 'Ta session a expiré, rouvre Nido.')
    if (!r.ok) {
      const connu = REFUS[lu?.hint]
      if (connu) throw new Refus(...connu)
      throw new Error(`Supabase ${r.status} sur ${chemin.split('?')[0]}`)
    }
    return lu
  }
  const { id } = await appeler('/auth/v1/user')
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new Refus(401, 'Reconnecte-toi à Nido.')

  return {
    id,
    jeton,
    /** @param {string | null} conversation @param {string | null} texte @returns {Promise<string>} */
    demander: (conversation, texte) => appeler('/rest/v1/rpc/ia_demander', { p_conversation: conversation, p_texte: texte }),
    /** @param {string} conversation @returns {Promise<Message[]>} */
    messages: async (conversation) => (await appeler(`/rest/v1/ia_messages?select=auteur,texte&conversation_id=eq.${conversation}&order=id.desc&limit=200`)).reverse(),
    /** @returns {Promise<unknown>} */
    choix: async () => (await appeler('/rest/v1/ia_reglages?select=agents'))[0]?.agents,
    /** @returns {Promise<string[]>} Les fournisseurs dont la personne a donné la clé. La clé elle-même ne vient jamais ici. */
    cles: async () => (await appeler('/rest/v1/portail_api_keys?select=fournisseur')).map((/** @type {{ fournisseur: string }} */ c) => c.fournisseur),
    /** @param {string} conversation @param {{ texte: string, agent: string, passages: unknown[] }} reponse */
    repondre: (conversation, reponse) => appeler('/rest/v1/ia_messages', { conversation_id: conversation, auteur: 'ia', ...reponse }),
  }
}
/** @typedef {Awaited<ReturnType<typeof connecter>>} Personne */

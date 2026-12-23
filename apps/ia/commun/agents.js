/**
 * Les agents qui se relaient. Partagé par l'écran et la fonction serveur.
 * Un agent = un fournisseur d'IA ; ses modèles sont essayés dans l'ordre (chez Gemini, chacun a son propre quota gratuit).
 *
 * @typedef {{ id: string, nom: string, emoji: string, detail: string, cle: string | null, payant: boolean, modeles: string[] }} Agent
 * @typedef {{ id: string, actif: boolean }} Choix
 */

/** @type {Agent[]} Dans l'ordre habituel. `cle` : le nom de la clé dans Nido › IA ; null = sans clé. */
export const AGENTS = [
  { id: 'gemini', nom: 'Gemini', emoji: '✨', detail: 'Google, avec ta clé gratuite', cle: 'gemini', payant: false, modeles: ['gemini-flash-latest', 'gemini-flash-lite-latest'] },
  { id: 'mistral', nom: 'Mistral', emoji: '🌬️', detail: 'IA française, avec ta clé', cle: 'mistral', payant: false, modeles: ['mistral-small-latest', 'mistral-large-latest'] },
  // Offerts par OpenCode, sans compte. Seulement ceux qui annoncent ne rien garder et ne pas s'entraîner sur les messages.
  { id: 'opencode', nom: 'OpenCode', emoji: '🎁', detail: 'Modèles offerts, sans clé', cle: null, payant: false, modeles: ['deepseek-v4.1-flash-free', 'hy4-flash-free', 'mimo-v2.6-flash-free'] },
  { id: 'anthropic', nom: 'Claude', emoji: '🧡', detail: 'Anthropic, payant', cle: 'anthropic', payant: true, modeles: ['claude-haiku-5-5'] },
]

/**
 * L'ordre de la personne, complété par les agents qu'elle ne connaît pas encore. Un agent payant ne s'allume jamais tout seul.
 * @param {unknown} choix
 * @returns {(Agent & { actif: boolean })[]}
 */
export function ranger(choix) {
  const connus = Array.isArray(choix) ? choix.filter((c) => c && AGENTS.some((a) => a.id === c.id)) : []
  const vus = new Map(connus.map((c) => [c.id, c.actif === true]))
  const ordre = [...vus.keys(), ...AGENTS.map((a) => a.id).filter((id) => !vus.has(id))]
  return ordre.map((id) => {
    const agent = /** @type {Agent} */ (AGENTS.find((a) => a.id === id))
    return { ...agent, actif: vus.get(id) ?? !agent.payant }
  })
}

/**
 * Les agents qui peuvent répondre : allumés, et avec leur clé s'il en faut une.
 * @param {unknown} choix
 * @param {string[]} cles
 */
export const enService = (choix, cles) => ranger(choix).filter((a) => a.actif && (a.cle === null || cles.includes(a.cle)))

/** Pourquoi un agent a passé la main. @type {Record<string, string>} */
export const RAISONS = { quota: 'n’a plus de quota', cle: 'refuse la clé', panne: 'ne répond pas' }

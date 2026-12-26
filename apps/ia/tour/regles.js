/** Ce que l'atelier a le droit d'envoyer sur GitHub. Vérifié par le facteur, hors de portée de l'IA. */
export const MAX_FICHIERS = 200
export const MAX_PATCH = 4_000_000

/** Un changement, tel que git le décrit. @typedef {{ chemin: string, etat: string, mode: string }} Changement */

/**
 * Pourquoi ce changement est refusé, ou null s'il est permis.
 * @param {string} appli @param {Changement} c
 */
export function refuser(appli, { chemin, etat, mode }) {
  if (etat !== 'D' && mode !== '100644' && mode !== '100755') return 'lien ou sous-module'
  const bouts = chemin.split('/')
  if (bouts.some((b) => b.startsWith('.'))) return 'fichier de réglage caché'
  const nom = /** @type {string} */ (bouts.at(-1))
  // Ils décident de ce qui s'installe et de ce qui se met en ligne : à changer à la main.
  if (/^(package(-lock)?|vercel)\.json$/.test(nom)) return 'dépendances ou réglage de mise en ligne'
  if (chemin === 'README.md' || (bouts[0] === 'docs' && nom.endsWith('.md'))) return null
  if (chemin.startsWith(`apps/${appli}/`)) return null
  if (/^supabase\/tests\/\w+\.sql$/.test(chemin)) return null
  if (/^supabase\/migrations\/\d{14}_\w+\.sql$/.test(chemin)) return etat === 'A' ? null : 'migration déjà en place'
  return 'hors de l’appli choisie'
}

/** La branche où arrive tout ce que fait le vrai OpenCode. */
export const BRANCHE_OPENCODE = 'opencode'

/**
 * Pour le vrai OpenCode : tout le dépôt, sauf ce qui est à Léa et ce qui décide de la mise en ligne.
 * @param {Changement} c
 */
export function refuserOpencode({ chemin, etat, mode }) {
  if (etat !== 'D' && mode !== '100644' && mode !== '100755') return 'lien ou sous-module'
  if (/homy/i.test(chemin)) return 'Homy, l’appli de Léa'
  if (chemin.split('/').some((b) => b.startsWith('.'))) return 'fichier de réglage caché'
  if (/(^|\/)vercel\.json$/.test(chemin)) return 'réglage de mise en ligne'
  if (chemin.startsWith('supabase/migrations/') && etat !== 'A') return 'migration déjà en place'
  return null
}

/** Le nom de la branche, dérivé du titre : rien d'autre que des lettres, des chiffres et des tirets. @param {string} appli @param {string} titre @param {string} id */
export function brancheDe(appli, titre, id) {
  const mots = titre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
  return `${appli}/atelier-${mots ? `${mots}-` : ''}${id.slice(0, 6)}`
}

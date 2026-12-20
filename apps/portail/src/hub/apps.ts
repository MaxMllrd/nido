/**
 * Ouvrir une appli du portail. La liste vient de Supabase (table portail_apps,
 * voir portail.ts) ; public/ateliers.json reste la liste de secours hors ligne
 * et sert au menu « changer d'appli » d'Auto dIAg.
 */
type Openable = { adresse: string };

/** L'appli intégrée à ce site (dIAy) s'ouvre par une ancre, les autres par leur adresse. */
export const isHere = (a: Openable) => a.adresse.startsWith('/#');

export function openAtelier(a: Openable) {
  if (isHere(a)) location.hash = a.adresse.slice(1);
  else location.assign(a.adresse);
}

import list from '../../public/ateliers.json';

/**
 * Les applis du site. Pour en ajouter une : une entrée de plus dans
 * public/ateliers.json (lu aussi par la version en ligne d'Auto dIAg pour son
 * menu « changer d'appli »). « logiciel » = dossier du bucket Supabase où
 * GitHub dépose sa version PC (laisser vide s'il n'y en a pas).
 */
export type Atelier = {
  id: string;
  nom: string;
  atelier: string;
  description: string;
  note?: string;
  adresse: string;
  icone: string;
  couleur: string;
  couleurClaire: string;
  /** Capture d'écran affichée sur la carte (dans public/miniatures/). */
  miniature?: string;
  logiciel?: string;
};

export const ATELIERS: Atelier[] = list;

/** L'appli intégrée à ce site (dIAy) s'ouvre par une ancre, les autres par leur adresse. */
export const isHere = (a: Atelier) => a.adresse.startsWith('/#');

export function openAtelier(a: Atelier) {
  if (isHere(a)) location.hash = a.adresse.slice(1);
  else location.assign(a.adresse);
}

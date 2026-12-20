/** Adresse de l'atelier mécanique (version en ligne d'Auto dIAg, servie sous ce site). */
export const MECANIQUE_URL = '/mecanique/';

/**
 * Logiciels PC à jour : déposés par GitHub à chaque nouvelle version dans le
 * stockage privé Supabase (bucket « logiciels »), un dossier par logiciel.
 */
export const SOFTWARE_BUCKET = 'logiciels';
export type SoftwareFolder = 'autodiag' | 'diay';

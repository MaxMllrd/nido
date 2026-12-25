import { hub } from '../auth';

/**
 * Onglet Serveur : la tour appelle Nido toutes les 15 secondes (programme public/tour/nido-tour.py), jamais l'inverse.
 * Les droits sont dans la base (migration 20261223214903_serveur) : `serveur_vue` ne rend à un accès simple que
 * l'essentiel, et null à quelqu'un qui n'a pas d'accès. Rien n'est « caché » par l'écran.
 */
export type Situation = 'non_reliee' | 'allumee' | 'demarre' | 'eteinte' | 'redemarre' | 'injoignable';
export type Alimentation = 'eteindre' | 'redemarrer';
export type ActionAdmin =
  | 'maj_verifier'
  | 'maj_installer'
  | 'nettoyer'
  | 'journaux'
  | 'service_redemarrer'
  | 'conteneur_demarrer'
  | 'conteneur_arreter'
  | 'conteneur_redemarrer';

export type Alerte = { id: number; texte: string; le: string };
export type EnCours = { id: number; action: 'allumer' | Alimentation; par: string | null; pas_avant: string; pris: boolean };

export type Etat = {
  version?: string;
  cpu?: { pourcent: number | null; coeurs: number; charge: number[]; modele: string | null };
  memoire?: { total: number; utilise: number; pourcent: number; echange_total: number; echange_utilise: number };
  temperature?: number | null;
  disques?: { point: string; total: number; utilise: number; libre: number; pourcent: number }[];
  sante_disques?: { nom: string; modele: string; taille: number; ok: boolean | null; heures: number | null; temperature: number | null; secteurs: number | null }[];
  reseau?: { nom: string; adresses: string[]; recu: number; envoye: number; debit_recu: number | null; debit_envoye: number | null; signal: number | null }[];
  services?: { nom: string; actif: boolean; etat: string; redemarrable: boolean }[];
  pannes?: string[];
  conteneurs?: { nom: string; image: string; etat: string; detail: string }[] | null;
  gourmands?: { nom: string; memoire: number }[];
  sessions?: string[];
  systeme?: { nom: string; compte: string | null; version: string; noyau: string };
  mises_a_jour?: { nombre: number; securite: number; paquets: string[]; redemarrage: boolean } | null;
  occupe?: string | null;
  terminal?: boolean;
};
export type Statut = 'en_attente' | 'pris' | 'fait' | 'echec' | 'expire' | 'annule';
export type Ordre = { id: number; action: string; cible: string | null; par: string | null; cree_le: string; statut: Statut; resultat: string | null };
export type Evenement = { id: number; type: string; texte: string; le: string };

type Commun = { situation: Situation; depuis: string | null; prise: boolean; canal: string | null; en_cours: EnCours[]; alertes: Alerte[] };
export type VueAdmin = Commun & {
  acces: 'admin';
  etat: Etat | null;
  dernier_signe: string | null;
  reliee_le: string | null;
  prise_hote: string | null;
  prise_appareil: string | null;
  ordres: Ordre[];
  evenements: Evenement[];
  membres: { user_id: string; nom: string }[];
};
export type Vue = (Commun & { acces: 'simple' }) | VueAdmin;
export type Mesure = { le: string; cpu: number | null; memoire: number | null; temperature: number | null };
export type Base = { taille: number; fichiers: number; comptes: number; tables: { nom: string; lignes: number; taille: number }[] };

async function rpc<T>(nom: string, params?: Record<string, unknown>): Promise<T> {
  const { data, error } = await hub().rpc(nom, params);
  if (error) throw new Error(error.message);
  return data as T;
}

export const lireVue = () => rpc<Vue | null>('serveur_vue');
export const demander = (action: Alimentation | ActionAdmin, cible?: string, pasAvant?: Date) =>
  rpc<number>('serveur_demander', { p_action: action, p_cible: cible ?? null, p_pas_avant: pasAvant?.toISOString() ?? null });
export const annuler = (id: number) => rpc<void>('serveur_annuler', { p_ordre: id });
export const alerteVue = (id: number) => rpc<void>('serveur_alerte_vue', { p_evenement: id });
export const lireMesures = (heures: number) => rpc<Mesure[]>('serveur_mesures_lire', { p_heures: heures });
export const lireBase = () => rpc<Base>('serveur_base');
export const donnerAcces = (user: string, oui: boolean) => rpc<void>('serveur_acces_donner', { p_user: user, p_oui: oui });
export const nouveauCode = () => rpc<string>('serveur_code');
export const delier = () => rpc<void>('serveur_delier');
export const reglerPrise = (hote: string, appareil: string, cle: string) => rpc<void>('serveur_prise', { p_hote: hote, p_appareil: appareil, p_cle: cle });
export const retirerPrise = () => rpc<void>('serveur_prise_retirer');

/** Allumer passe par l'Edge Function serveur-prise : elle seule peut lire la clé de la prise. */
export async function allumer(): Promise<string> {
  const { data, error } = await hub().functions.invoke<{ message: string }>('serveur-prise', { method: 'POST' });
  if (error) {
    const corps = (await (error as { context?: Response }).context?.json?.().catch(() => null)) as { message?: string } | null;
    throw new Error(corps?.message ?? 'La commande d’allumage ne répond pas.');
  }
  return data?.message ?? 'La tour démarre.';
}

/** Attend que la tour ait répondu à un ordre (elle passe toutes les 15 secondes). */
export async function attendreResultat(id: number, secondes = 90): Promise<string> {
  for (const fin = Date.now() + secondes * 1000; Date.now() < fin; ) {
    await new Promise((r) => setTimeout(r, 2500));
    const o = await rpc<{ statut: Statut; resultat: string | null }>('serveur_resultat', { p_ordre: id });
    if (o.statut === 'fait') return o.resultat ?? '';
    if (o.statut === 'echec') throw new Error(o.resultat || 'La tour n’a pas réussi.');
    if (o.statut === 'expire' || o.statut === 'annule') throw new Error('La tour n’a pas pris la demande.');
  }
  throw new Error('Toujours en cours : le résultat apparaîtra dans le journal, plus bas.');
}

export function octets(n: number): string {
  const u = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let i = 0;
  while (n >= 1000 && i < u.length - 1) (n /= 1000), i++;
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: n < 10 && i > 1 ? 1 : 0 })} ${u[i]}`;
}

/** Points d'une courbe, coupée quand la tour était éteinte (trou de plus de `trou` ms entre deux mesures). */
export function morceaux(points: { t: number; v: number }[], trou: number): { t: number; v: number }[][] {
  const res: { t: number; v: number }[][] = [];
  for (const p of points) {
    const dernier = res.at(-1);
    if (dernier && p.t - dernier.at(-1)!.t <= trou) dernier.push(p);
    else res.push([p]);
  }
  return res;
}

/** Prochaine fois qu'il sera `heure` h pile (aujourd'hui ou demain). */
export function prochaine(heure: number, maintenant = new Date()): Date {
  const d = new Date(maintenant);
  d.setHours(heure, 0, 0, 0);
  if (d <= maintenant) d.setDate(d.getDate() + 1);
  return d;
}

/* ---------- Invite de commande (migration serveur_terminal) ---------- */

export type Lecture = { sortie: { n: number; d: string }[]; statut: 'demande' | 'ouvert' | 'ferme'; raison: string | null };
export const ouvrirTerminal = (lignes: number, colonnes: number) => rpc<string>('serveur_terminal_ouvrir', { p_lignes: lignes, p_colonnes: colonnes });
export const lireTerminal = (id: string, recu: number) => rpc<Lecture>('serveur_terminal_lire', { p_terminal: id, p_recu: recu });
export const ecrireTerminal = (id: string, n: number, texte: string, lignes: number, colonnes: number) =>
  rpc<void>('serveur_terminal_ecrire', { p_terminal: id, p_n: n, p_donnees: enBase64(texte), p_lignes: lignes, p_colonnes: colonnes });
export const fermerTerminal = (id: string) => rpc<void>('serveur_terminal_fermer', { p_terminal: id });

export function enBase64(texte: string): string {
  let s = '';
  for (const o of new TextEncoder().encode(texte)) s += String.fromCharCode(o);
  return btoa(s);
}
export const deBase64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

/** « Ctrl » tactile : la lettre tapée ensuite devient un raccourci (Ctrl puis C = arrêter la commande). */
export const avecCtrl = (touche: string) => (/^[a-z@[\\\]^_]$/i.test(touche) ? String.fromCharCode(touche.toUpperCase().charCodeAt(0) & 31) : touche);

import { hub } from '../auth';

/**
 * Appels du panel admin (fonctions Supabase réservées à l'administrateur,
 * voir supabase/migrations/20261220162303_portail_admin_panel.sql).
 */

export type Ban = { id: number; ip: string | null; motif: string | null; cree_le: string; expire_le: string | null; leve_le: string | null };

export type AdminUser = {
  id: string;
  email: string;
  nom: string;
  surnom: string | null;
  avatar: string | null;
  inscrit: string;
  derniere_connexion: string | null;
  confirme: boolean;
  admin: boolean;
  ban: Ban | null;
  en_ligne: boolean;
  dernier_signe: string | null;
  derniere_ip: string | null;
  connexions: number;
  secondes: number;
  secondes_7j?: number;
  jours_actifs_30j?: number;
  appli_favorite?: string | null;
  double_auth?: boolean;
  prenom?: string | null;
  nom_famille?: string | null;
  note?: string | null;
  messages: number;
  applis_bloquees: string[];
  applis_masquees: string[];
};

/** Pourquoi une connexion s'est terminée (calculé par le serveur). */
export type FinRaison = 'deconnexion' | 'fermeture' | 'cache' | 'inactivite' | 'admin' | 'inconnue';
export const RAISONS: Record<string, string> = {
  deconnexion: 'Déconnexion',
  fermeture: 'Onglet fermé',
  cache: 'Mise en arrière-plan',
  inactivite: 'Inactivité',
  admin: 'Close par l’admin',
  inconnue: 'Fin non enregistrée',
  en_cours: 'En cours',
};

export type UserDetail = {
  sessions: {
    id: string;
    debut: string;
    dernier: string;
    fin: string | null;
    raison?: FinRaison | null;
    ip: string | null;
    plateforme: string | null;
    appareil: string | null;
    en_ligne: boolean;
    secondes: number;
    applis?: { app_id: string; secondes: number }[];
  }[];
  applis: { app_id: string; secondes: number; ouvertures: number; derniere?: string }[];
  ips: string[];
  bans: (Ban & { user_id: string })[];
  note?: { note: string; modifie_le: string } | null;
  journal?: { action: string; details: Record<string, unknown>; cree_le: string }[];
};

export type Action =
  | 'suspendre'
  | 'bannir'
  | 'reactiver'
  | 'deconnecter'
  | 'promouvoir'
  | 'retrograder'
  | 'bloquer_app'
  | 'debloquer_app'
  | 'supprimer'
  | 'renommer'
  | 'confirmer_email'
  | 'masquer_app'
  | 'afficher_app'
  | 'reinitialiser_double_auth'
  | 'fermer_connexions';

export type BanRow = Ban & { user_id: string | null; email: string | null; actif: boolean };

export type Annonce = {
  id: number;
  titre: string;
  message: string;
  niveau: 'info' | 'important' | 'urgent';
  cible: string[] | null;
  cree_le: string;
  expire_le: string | null;
  actif: boolean;
  vues?: number;
  destinataires?: number;
};

export type JournalRow = { id: number; action: string; cible_email: string | null; details: Record<string, unknown>; cree_le: string };

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await hub().rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const loadUsers = () => rpc<AdminUser[]>('portail_admin_users');
export const loadUser = (id: string) => rpc<UserDetail>('portail_admin_user', { p_user: id });
export const userAction = (id: string, action: Action, param: Record<string, unknown> = {}) =>
  rpc<void>('portail_admin_action', { p_user: id, p_action: action, p_param: param });

export const saveNote = (id: string, note: string) => rpc<void>('portail_admin_note', { p_user: id, p_note: note });
export const fermerSession = (id: string) => rpc<void>('portail_admin_fermer_session', { p_session: id });
export const exportUser = (id: string) => rpc<Record<string, unknown>>('portail_admin_export', { p_user: id });

/** Télécharge un fichier généré dans le navigateur (export JSON ou CSV). */
export function telecharger(nom: string, contenu: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([contenu], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lignes → CSV (séparateur « ; » pour Excel en français). */
export function csv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v: unknown) => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\ufeff' + [cols.join(';'), ...rows.map((r) => cols.map((c) => cell(r[c])).join(';'))].join('\n');
}

/* ---------- Catalogue des applis ---------- */

export type AdminApp = {
  id: string;
  nom: string;
  description: string;
  note: string | null;
  icone: string;
  categorie: string;
  ordre: number;
  actif: boolean;
  adresse: string;
  couleur: string;
  couleur_claire: string;
  secondes_30j: number;
  utilisateurs_30j: number;
  derniere_utilisation: string | null;
  masquee_par: number;
  bloquee_pour: number;
};
export const loadAdminApps = () => rpc<AdminApp[]>('portail_admin_apps');
export const modifierApp = (id: string, patch: Partial<Pick<AdminApp, 'nom' | 'description' | 'note' | 'icone' | 'categorie' | 'ordre' | 'actif'>>) =>
  rpc<void>('portail_admin_app_modifier', { p_id: id, p_patch: patch });

/* ---------- Analytics ---------- */

export type Cle = { cle: string; connexions: number; secondes?: number };
export type Analytics = {
  periode: { jours: number; debut: string; fin: string; fuseau: string };
  kpi: {
    connexions: number;
    connexions_avant: number;
    secondes: number;
    secondes_avant: number;
    utilisateurs_actifs: number;
    utilisateurs_actifs_avant: number;
    duree_moyenne: number;
    duree_mediane: number;
    duree_max: number;
    en_ligne: number;
    actifs_24h: number;
    actifs_7j: number;
    actifs_30j: number;
    utilisateurs_total: number;
    inscrits_periode: number;
    ouvertures_applis: number;
    secondes_applis: number;
    messages: number;
    premiere_donnee: string | null;
  };
  par_jour: { jour: string; connexions: number; utilisateurs: number; secondes: number; inscrits: number }[];
  heures: { jour: number; heure: number; secondes: number; connexions: number }[];
  applis: { app_id: string; secondes: number; ouvertures: number; utilisateurs: number; moyenne: number; jours_actifs: number; derniere: string }[];
  applis_par_jour: { jour: string; app_id: string; secondes: number }[];
  plateformes: Cle[];
  systemes: Cle[];
  navigateurs: Cle[];
  fins: Cle[];
  durees: { tranche: string; connexions: number }[];
  utilisateurs: {
    id: string;
    nom: string;
    avatar: string | null;
    secondes: number;
    connexions: number;
    jours_actifs: number;
    moyenne: number;
    dernier: string;
    appli_favorite: string | null;
    secondes_avant: number;
  }[];
  retention: { avant: number; revenus: number; nouveaux: number };
  annonces: { id: number; titre: string; cree_le: string; vues: number; destinataires: number }[];
  contenus: { table: string; total: number; periode: number | null }[];
  conservation: Record<string, number>;
};
export const loadAnalytics = (jours: number, user: string | null) => rpc<Analytics>('portail_admin_analytics', { p_jours: jours, p_user: user });

export const loadBans = () => rpc<BanRow[]>('portail_admin_bans');
export const banIp = (ip: string, motif: string, jours: number | null) => rpc<void>('portail_admin_ban_ip', { p_ip: ip, p_motif: motif, p_jours: jours });
export const unban = (id: number) => rpc<void>('portail_admin_unban', { p_ban: id });

export const loadAnnoncesAdmin = () => rpc<Annonce[]>('portail_admin_annonces');
export const publishAnnonce = (a: { titre: string; message: string; niveau: Annonce['niveau']; cible: string[] | null; jours: number | null }) =>
  rpc<number>('portail_admin_annonce', { p_titre: a.titre, p_message: a.message, p_niveau: a.niveau, p_cible: a.cible, p_jours: a.jours });
export const withdrawAnnonce = (id: number) => rpc<void>('portail_admin_annonce_retirer', { p_id: id });

export async function loadJournal(): Promise<JournalRow[]> {
  const { data, error } = await hub().from('portail_admin_journal').select('id, action, cible_email, details, cree_le').order('cree_le', { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as JournalRow[];
}

/* ---------- Côté utilisateur : statut (bannissement) et annonces ---------- */

export type Statut = { banni: boolean; motif?: string | null; jusqua?: string | null; par_ip?: boolean; inscription?: 'en_attente' | 'refusee' };

/** Fonctionne aussi sans être connecté (bannissement par adresse IP). */
export async function loadStatut(): Promise<Statut> {
  try {
    const { data, error } = await hub().rpc('portail_statut');
    if (error || !data) return { banni: false };
    return data as Statut;
  } catch {
    return { banni: false };
  }
}

/** Annonces actives pour moi, pas encore lues. */
export async function loadUnreadAnnonces(userId: string): Promise<Annonce[]> {
  const [{ data: list }, { data: vues }] = await Promise.all([
    hub().from('portail_annonces').select('id, titre, message, niveau, cible, cree_le, expire_le, actif').eq('actif', true).order('cree_le'),
    hub().from('portail_annonces_vues').select('annonce_id').eq('user_id', userId),
  ]);
  const seen = new Set((vues ?? []).map((v: { annonce_id: number }) => v.annonce_id));
  const now = Date.now();
  return ((list ?? []) as Annonce[]).filter(
    (a) => !seen.has(a.id) && (!a.expire_le || new Date(a.expire_le).getTime() > now) && (!a.cible || a.cible.includes(userId)),
  );
}

export async function markAnnonceSeen(id: number): Promise<void> {
  await hub().from('portail_annonces_vues').upsert({ annonce_id: id }, { onConflict: 'annonce_id,user_id', ignoreDuplicates: true });
}

let annonceChannels = 0;
export function watchAnnonces(onNew: () => void): () => void {
  const ch = hub()
    .channel(`portail-annonces-${++annonceChannels}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_annonces' }, () => onNew())
    .subscribe();
  return () => void hub().removeChannel(ch);
}

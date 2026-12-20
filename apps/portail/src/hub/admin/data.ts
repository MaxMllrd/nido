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
  messages: number;
  applis_bloquees: string[];
  applis_masquees: string[];
};

export type UserDetail = {
  sessions: { id: string; debut: string; dernier: string; fin: string | null; ip: string | null; plateforme: string | null; appareil: string | null; en_ligne: boolean; secondes: number }[];
  applis: { app_id: string; secondes: number; ouvertures: number }[];
  ips: string[];
  bans: (Ban & { user_id: string })[];
};

export type Action = 'suspendre' | 'bannir' | 'reactiver' | 'deconnecter' | 'promouvoir' | 'retrograder' | 'bloquer_app' | 'debloquer_app' | 'supprimer';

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

export type Statut = { banni: boolean; motif?: string | null; jusqua?: string | null; par_ip?: boolean };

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

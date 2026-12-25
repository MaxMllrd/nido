import type { RealtimeChannel } from '@supabase/supabase-js';
import fallback from '../../public/ateliers.json';
import { hub } from './auth';

/**
 * Données du portail, stockées dans Supabase (tables public.portail_*, voir
 * supabase/migrations/20261220123724_portail_init.sql) : les mêmes sur le site, le mobile, Windows et Mac.
 */

export type Theme = 'systeme' | 'clair' | 'sombre';
export type MenuStyle = 'auto' | 'lateral' | 'bas';
export type Preferences = {
  theme: Theme;
  accent: string;
  menu: MenuStyle;
  densite: 'confort' | 'compact';
  animations: boolean;
  /** IA locale choisie dans l'onglet Tutoriel (lue par les sous-applis qui savent s'en servir). */
  ia_locale?: { outil: 'ollama' | 'lmstudio'; url: string; modele: string } | null;
  /** Réglages › Notifications : interrupteur général + un par genre (voir Notifications.tsx). */
  notifications?: Partial<{ actives: boolean; messages: boolean; amis: boolean; groupes: boolean; jeux: boolean; trophees: boolean; serveur: boolean }>;
  /** Fenêtres de rappel « Ne plus demander » (ex. 'ia-invite', 'parley-niveau'), sur tous les appareils. */
  rappels_masques?: string[];
};

/** Libellés des rappels qu'on peut masquer (Réglages › Notifications › Rappels masqués). */
export const RAPPELS: Record<string, string> = {
  'ia-invite': 'Configurer une IA ou une clé API',
  'parley-niveau': 'Parley : changer de niveau',
  'parley-cle': 'Parley : ajouter sa clé Gemini',
};
export const DEFAULT_PREFS: Preferences = { theme: 'systeme', accent: '#6d5efc', menu: 'auto', densite: 'confort', animations: true };
export const ACCENTS = ['#6d5efc', '#2f7cf6', '#0ea5a4', '#16a34a', '#f59e0b', '#ef4444', '#ec4899', '#7a5230'];

export type Profile = {
  prenom: string;
  nom: string;
  surnom: string;
  avatar: string;
  preferences: Preferences;
};
export const EMPTY_PROFILE: Profile = { prenom: '', nom: '', surnom: '', avatar: '', preferences: DEFAULT_PREFS };

export type App = {
  id: string;
  nom: string;
  atelier: string;
  description: string;
  note?: string | null;
  adresse: string;
  icone: string;
  couleur: string;
  couleurClaire: string;
  miniature?: string | null;
  logiciel?: string | null;
  /** Catégorie d'affichage (Bricolage, Learning…), voir APP_CATEGORIES. */
  categorie?: string | null;
  ordre: number;
};

export type AppPref = { app_id: string; masquee: boolean; position: number | null };
export type ApiKey = { fournisseur: string; libelle: string | null; apercu: string; updated_at: string };

/* ---------- Préférences en cache local (appliquées avant même la connexion) ---------- */

const CACHE_KEY = 'portail.prefs';

export function cachedPrefs(): Preferences {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Applique thème, accent et densité au document, et les garde pour les sous-applis du même site. */
export function applyPrefs(p: Preferences) {
  const root = document.documentElement;
  const dark = p.theme === 'sombre' || (p.theme === 'systeme' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'sombre' : 'clair';
  root.dataset.densite = p.densite;
  root.dataset.animations = p.animations ? 'oui' : 'non';
  root.style.setProperty('--accent-portail', p.accent);
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0b10' : '#f6f6f9');
  localStorage.setItem(CACHE_KEY, JSON.stringify(p));
  localStorage.setItem('portail.theme', dark ? 'sombre' : 'clair');
}

/**
 * Copies pour les sous-applis du même site (lues par /ateliers/kit.js) :
 * prénom, surnom et avatar, puis applis dans l'ordre choisi et applis masquées.
 */
export function shareWithApps(p: { profile?: Profile | null; apps?: (App & { masquee: boolean })[] }) {
  try {
    if (p.profile) {
      const { prenom, nom, surnom, avatar } = p.profile;
      localStorage.setItem('portail.profil', JSON.stringify({ prenom, nom, surnom, avatar }));
    }
    if (p.apps?.length) {
      localStorage.setItem('portail.apps', JSON.stringify(p.apps.map(({ id, nom, atelier, adresse, icone, couleur }, i) => ({ id, nom, atelier, adresse, icone, couleur, ordre: i }))));
      localStorage.setItem('portail.masquees', JSON.stringify(p.apps.filter((a) => a.masquee).map((a) => a.id)));
    }
  } catch {
    /* stockage plein ou interdit */
  }
}

/* ---------- Catégories d'applis ---------- */

/** Catégories connues, dans l'ordre d'affichage. Une catégorie vide n'est jamais montrée. */
export const APP_CATEGORIES: { id: string; label: string; emoji: string }[] = [
  { id: 'bricolage', label: 'Bricolage', emoji: '🛠️' },
  { id: 'learning', label: 'Learning', emoji: '🎓' },
  { id: 'maison', label: 'Maison', emoji: '🏠' },
  { id: 'loisirs', label: 'Loisirs', emoji: '🎲' },
  { id: 'autres', label: 'Autres applis', emoji: '✨' },
];

/** Catégorie par défaut des applis existantes, tant que la base n'a pas la colonne « categorie ». */
const CATEGORIE_PAR_DEFAUT: Record<string, string> = { mecanique: 'bricolage', menuiserie: 'bricolage', anglais: 'learning' };

export function categorieOf(a: Pick<App, 'id' | 'categorie'>): string {
  const c = a.categorie || CATEGORIE_PAR_DEFAUT[a.id] || 'autres';
  return APP_CATEGORIES.some((k) => k.id === c) ? c : 'autres';
}

/** Regroupe les applis par catégorie, en gardant leur ordre ; seules les catégories non vides sortent. */
export function groupByCategorie<T extends Pick<App, 'id' | 'categorie'>>(apps: T[]): { categorie: (typeof APP_CATEGORIES)[number]; apps: T[] }[] {
  return APP_CATEGORIES.map((categorie) => ({ categorie, apps: apps.filter((a) => categorieOf(a) === categorie.id) })).filter((g) => g.apps.length > 0);
}

/* ---------- Catalogue ---------- */

type AppRow = {
  id: string; nom: string; atelier: string; description: string; note: string | null; adresse: string;
  icone: string; couleur: string; couleur_claire: string; miniature: string | null; logiciel: string | null; categorie?: string | null; ordre: number;
};

const FALLBACK: App[] = fallback.map((a, i) => ({ ...a, ordre: i * 10 }));

/** Applis du catalogue (Supabase), ou la liste embarquée si la base est injoignable. */
export async function loadApps(): Promise<App[]> {
  try {
    const { data, error } = await hub().from('portail_apps').select('*').order('ordre').abortSignal(AbortSignal.timeout(5000));
    if (error || !data?.length) return FALLBACK;
    return (data as AppRow[]).map(({ couleur_claire, ...r }) => ({ ...r, couleurClaire: couleur_claire }));
  } catch {
    return FALLBACK;
  }
}

/* ---------- Profil ---------- */

type ProfileRow = { prenom: string | null; nom: string | null; surnom: string | null; avatar: string | null; preferences: Partial<Preferences> | null };

const toProfile = (r: ProfileRow | null): Profile =>
  r
    ? { prenom: r.prenom ?? '', nom: r.nom ?? '', surnom: r.surnom ?? '', avatar: r.avatar ?? '', preferences: { ...DEFAULT_PREFS, ...(r.preferences ?? {}) } }
    : { ...EMPTY_PROFILE, preferences: cachedPrefs() };

export async function loadProfile(): Promise<Profile> {
  const { data, error } = await hub().from('portail_profiles').select('prenom, nom, surnom, avatar, preferences').abortSignal(AbortSignal.timeout(6000)).maybeSingle();
  if (error) throw error;
  return toProfile(data as ProfileRow | null);
}

export async function saveProfile(userId: string, p: Profile): Promise<void> {
  const { error } = await hub()
    .from('portail_profiles')
    .upsert({ user_id: userId, prenom: p.prenom.trim() || null, nom: p.nom.trim() || null, surnom: p.surnom.trim() || null, avatar: p.avatar || null, preferences: p.preferences });
  if (error) throw error;
}

/* ---------- Applis masquées / ordre ---------- */

export async function loadAppPrefs(): Promise<AppPref[]> {
  const { data, error } = await hub().from('portail_app_prefs').select('app_id, masquee, position').abortSignal(AbortSignal.timeout(6000));
  if (error) throw error;
  return (data ?? []) as AppPref[];
}

export async function saveAppPrefs(userId: string, prefs: AppPref[]): Promise<void> {
  if (!prefs.length) return;
  const { error } = await hub().from('portail_app_prefs').upsert(prefs.map((p) => ({ user_id: userId, ...p })));
  if (error) throw error;
}

/** Applis dans l'ordre choisi par l'utilisateur, avec l'info « masquée ». */
export function arrange(apps: App[], prefs: AppPref[]): (App & { masquee: boolean })[] {
  const by = new Map(prefs.map((p) => [p.app_id, p]));
  return apps
    .map((a) => ({ ...a, masquee: by.get(a.id)?.masquee ?? false, pos: by.get(a.id)?.position ?? a.ordre }))
    .sort((a, b) => a.pos - b.pos || a.ordre - b.ordre)
    .map(({ pos: _pos, ...a }) => a);
}

/* ---------- Clés API ---------- */

export const PROVIDERS: { id: string; nom: string; aide: string }[] = [
  { id: 'gemini', nom: 'Google Gemini', aide: 'aistudio.google.com/apikey' },
  { id: 'anthropic', nom: 'Anthropic Claude', aide: 'console.anthropic.com' },
  { id: 'openai', nom: 'OpenAI', aide: 'platform.openai.com/api-keys' },
  { id: 'mistral', nom: 'Mistral', aide: 'console.mistral.ai' },
];

export async function loadApiKeys(): Promise<ApiKey[]> {
  const { data, error } = await hub().from('portail_api_keys').select('fournisseur, libelle, apercu, updated_at').order('fournisseur').abortSignal(AbortSignal.timeout(6000));
  if (error) throw error;
  return (data ?? []) as ApiKey[];
}

export async function setApiKey(fournisseur: string, cle: string, libelle?: string): Promise<void> {
  const { error } = await hub().rpc('portail_set_api_key', { p_fournisseur: fournisseur, p_cle: cle, p_libelle: libelle ?? null });
  if (error) throw error;
}

export async function deleteApiKey(fournisseur: string): Promise<void> {
  const { error } = await hub().rpc('portail_delete_api_key', { p_fournisseur: fournisseur });
  if (error) throw error;
}

/* ---------- Suggestions = messages internes à l'administrateur ---------- */

export const CATEGORIES = [
  { id: 'evolution', label: 'Une évolution', emoji: '🚀' },
  { id: 'appli', label: 'Une nouvelle appli', emoji: '✨' },
  { id: 'bug', label: 'Un souci', emoji: '🐞' },
  { id: 'autre', label: 'Autre chose', emoji: '💬' },
];

/** Contexte joint au message : l'heure, le jour et l'appareil de l'expéditeur. */
function contexte() {
  const now = new Date();
  return {
    envoye_le: now.toISOString(),
    heure_locale: now.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }),
    fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone,
    appareil: navigator.userAgent,
    ecran: `${screen.width}×${screen.height}`,
    langue: navigator.language,
  };
}

/** Envoie la suggestion à l'administrateur (nom et e-mail ajoutés côté serveur). */
export async function sendSuggestion(categorie: string, message: string): Promise<void> {
  const { error } = await hub().from('portail_suggestions').insert({ categorie, message, contexte: contexte() });
  if (error) throw error;
}

/* ---------- Administration ---------- */

/**
 * membre : le compte est administrateur ; ok : la session peut administrer
 * (double authentification validée, exigée côté serveur).
 */
export async function checkAdmin(): Promise<{ membre: boolean; ok: boolean }> {
  const { data, error } = await hub().rpc('portail_admin_statut');
  if (error || !data) return { membre: false, ok: false };
  const d = data as { membre?: boolean; ok?: boolean };
  return { membre: !!d.membre, ok: !!d.ok };
}

export type Message = {
  id: number;
  user_id: string;
  categorie: string;
  message: string;
  created_at: string;
  auteur_nom: string | null;
  auteur_email: string | null;
  contexte: { heure_locale?: string; fuseau?: string; appareil?: string; ecran?: string } | null;
  lu_at: string | null;
};

export async function loadMessages(): Promise<Message[]> {
  const { data, error } = await hub().from('portail_suggestions').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw error;
  return (data ?? []) as Message[];
}

export async function markRead(id: number, lu: boolean): Promise<void> {
  const { error } = await hub().from('portail_suggestions').update({ lu_at: lu ? new Date().toISOString() : null }).eq('id', id);
  if (error) throw error;
}

export async function deleteMessage(id: number): Promise<void> {
  const { error } = await hub().from('portail_suggestions').delete().eq('id', id);
  if (error) throw error;
}

export type AdminSession = {
  id: string;
  user_id: string;
  nom: string;
  email: string;
  avatar: string | null;
  debut: string;
  dernier: string;
  fin: string | null;
  en_ligne: boolean;
  secondes: number;
  /** Fin de la connexion : deconnexion, fermeture, cache, inactivite, admin (null tant qu'elle est en cours). */
  raison?: string | null;
  ip?: string | null;
  plateforme: string | null;
  appareil: string | null;
  app_courante: string | null;
  applis: { app_id: string; secondes: number }[];
};
export type AdminOverview = {
  utilisateurs: { id: string; email: string; nom: string; avatar: string | null; inscrit: string; derniere_connexion: string | null }[];
  sessions: AdminSession[];
  applis: { app_id: string; secondes: number; ouvertures: number; utilisateurs: number }[];
};

export async function loadOverview(jours: number): Promise<AdminOverview> {
  const { data, error } = await hub().rpc('portail_admin_overview', { p_jours: jours });
  if (error) throw error;
  return data as AdminOverview;
}

/** Prévient l'admin d'un nouveau message ou d'une connexion qui bouge. */
let adminChannels = 0;
export function watchAdmin(onChange: (what: 'messages' | 'sessions') => void): () => void {
  // Un canal par abonné : Supabase refuse d'ajouter des écouteurs à un canal déjà ouvert.
  const ch = hub()
    .channel(`portail-admin-${++adminChannels}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_suggestions' }, () => onChange('messages'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_sessions' }, () => onChange('sessions'))
    .subscribe();
  return () => void hub().removeChannel(ch);
}

/* ---------- Présence (script partagé public/portail-presence.js) ---------- */

type Presence = { start: (app?: string | null) => void; end: () => void };
declare global {
  interface Window {
    portailPresence?: Presence;
  }
}
let presenceLoading: Promise<Presence | undefined> | null = null;

function presence(): Promise<Presence | undefined> {
  presenceLoading ??= new Promise((resolve) => {
    if (window.portailPresence) return resolve(window.portailPresence);
    const s = document.createElement('script');
    s.src = '/portail-presence.js';
    s.onload = () => resolve(window.portailPresence);
    s.onerror = () => resolve(undefined);
    document.head.appendChild(s);
  });
  return presenceLoading;
}

/** Signale l'appli ouverte (null = accueil du portail). */
export function setPresence(app: string | null) {
  void presence().then((p) => p?.start(app));
}

export async function endPresence() {
  (await presence())?.end();
}

/* ---------- IA locale ---------- */

export const IA_OUTILS = {
  ollama: { nom: 'Ollama', url: 'http://127.0.0.1:11434', test: '/api/tags' },
  lmstudio: { nom: 'LM Studio', url: 'http://127.0.0.1:1234/v1', test: '/models' },
} as const;

/** Liste les modèles installés, ou lève une erreur si l'IA locale ne répond pas. */
export async function testLocalAi(outil: keyof typeof IA_OUTILS, url?: string): Promise<string[]> {
  const base = (url || IA_OUTILS[outil].url).replace(/\/$/, '');
  const res = await fetch(base + IA_OUTILS[outil].test, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  return outil === 'ollama'
    ? ((json.models ?? []) as { name: string }[]).map((m) => m.name)
    : ((json.data ?? []) as { id: string }[]).map((m) => m.id);
}

/* ---------- Direct ---------- */

/** Prévient quand le profil, les applis masquées ou les clés changent sur un autre appareil. */
export function watch(userId: string, onChange: (table: 'profil' | 'applis' | 'cles') => void): () => void {
  const filter = `user_id=eq.${userId}`;
  const ch: RealtimeChannel = hub()
    .channel(`portail-${userId}-${++adminChannels}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_profiles', filter }, () => onChange('profil'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_app_prefs', filter }, () => onChange('applis'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_api_keys', filter }, () => onChange('cles'))
    .subscribe();
  return () => void hub().removeChannel(ch);
}

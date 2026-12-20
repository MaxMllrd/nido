import type { RealtimeChannel } from '@supabase/supabase-js';
import fallback from '../../public/ateliers.json';
import { hub } from './auth';

/**
 * Données du portail, stockées dans Supabase (tables public.portail_*, voir
 * supabase/portail.sql) : les mêmes sur le site, le mobile, Windows et Mac.
 */

export type Theme = 'systeme' | 'clair' | 'sombre';
export type MenuStyle = 'auto' | 'lateral' | 'bas';
export type Preferences = {
  theme: Theme;
  accent: string;
  menu: MenuStyle;
  densite: 'confort' | 'compact';
  animations: boolean;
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

/* ---------- Catalogue ---------- */

type AppRow = {
  id: string; nom: string; atelier: string; description: string; note: string | null; adresse: string;
  icone: string; couleur: string; couleur_claire: string; miniature: string | null; logiciel: string | null; ordre: number;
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

/* ---------- Suggestions ---------- */

export const SUGGESTION_EMAIL = '327900960+MaxMllrd@users.noreply.github.com';
export const CATEGORIES = [
  { id: 'evolution', label: 'Une évolution', emoji: '🚀' },
  { id: 'appli', label: 'Une nouvelle appli', emoji: '✨' },
  { id: 'bug', label: 'Un souci', emoji: '🐞' },
  { id: 'autre', label: 'Autre chose', emoji: '💬' },
];

/** Garde la suggestion en base, puis ouvre l'e-mail pré-rempli. */
export async function sendSuggestion(categorie: string, message: string, from: string): Promise<string> {
  await hub().from('portail_suggestions').insert({ categorie, message });
  const cat = CATEGORIES.find((c) => c.id === categorie)?.label ?? categorie;
  const subject = `[Mes ateliers] ${cat}`;
  const body = `${message}\n\n—\nEnvoyé depuis Mes ateliers par ${from}`;
  return `mailto:${SUGGESTION_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/* ---------- Direct ---------- */

/** Prévient quand le profil, les applis masquées ou les clés changent sur un autre appareil. */
export function watch(userId: string, onChange: (table: 'profil' | 'applis' | 'cles') => void): () => void {
  const filter = `user_id=eq.${userId}`;
  const ch: RealtimeChannel = hub()
    .channel(`portail-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_profiles', filter }, () => onChange('profil'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_app_prefs', filter }, () => onChange('applis'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'portail_api_keys', filter }, () => onChange('cles'))
    .subscribe();
  return () => void hub().removeChannel(ch);
}

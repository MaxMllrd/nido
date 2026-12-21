import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL, SITE_URL } from '../config';
import { isDesktop } from '../platform';
import { migrateProject, type Project } from '../core/project';
import { planMerge, type RemoteProject } from './merge';
import type { LocalRepository, Workshop } from './repository';

/**
 * Synchronisation des projets et de l'atelier avec un compte Supabase.
 *
 * Fonctionnement « local d'abord » : l'appli lit et écrit toujours sur l'appareil,
 * puis envoie et récupère les changements dès qu'il y a du réseau (après chaque
 * modification, au retour de la connexion, et en direct quand un autre appareil modifie).
 */

export interface CloudConfig {
  url: string;
  anonKey: string;
}

export type SyncState = 'not-configured' | 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncStatus {
  state: SyncState;
  email?: string;
  lastSync?: string;
  error?: string;
}

const KEY_CONFIG = 'diay.cloud.v1';
/** Schéma Postgres propre à dIAy : le projet Supabase peut être partagé avec d'autres applis. */
export const DB_SCHEMA = 'diay';
/** L'utilisateur a choisi de ne pas utiliser le projet par défaut. */
const KEY_FORGOTTEN = 'diay.cloud.forgotten';

export function loadCloudConfig(): CloudConfig | null {
  try {
    const raw = localStorage.getItem(KEY_CONFIG);
    if (raw) return JSON.parse(raw) as CloudConfig;
  } catch {
    /* ignore */
  }
  if (localStorage.getItem(KEY_FORGOTTEN)) return null;
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_SUPABASE_URL;
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || DEFAULT_SUPABASE_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export class CloudSync {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private client: SupabaseClient<any, any, any> | null = null;
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private listeners = new Set<(s: SyncStatus) => void>();
  status: SyncStatus = { state: 'not-configured' };

  constructor(
    private repo: LocalRepository,
    /** Appelé quand des données venues du serveur ont été enregistrées sur l'appareil. */
    private onRemoteChange: () => void,
  ) {
    window.addEventListener('online', () => this.schedule(0));
    window.addEventListener('focus', () => this.schedule(0));
    // Retour sur l'onglet : on relit le serveur (la vérité). En arrière-plan, pas de relecture (limites gratuites).
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.schedule(0));
    setInterval(() => document.visibilityState === 'visible' && this.schedule(0), 60_000);
    const cfg = loadCloudConfig();
    if (cfg) void this.configure(cfg, false);
  }

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private set(s: Partial<SyncStatus>) {
    this.status = { ...this.status, ...s };
    this.listeners.forEach((fn) => fn(this.status));
  }

  async configure(cfg: CloudConfig, persist = true): Promise<void> {
    const url = cfg.url.trim().replace(/\/+$/, '');
    const anonKey = cfg.anonKey.trim();
    if (!/^https:\/\/.+/.test(url) || !anonKey) throw new Error('Adresse ou clé Supabase invalide.');
    if (persist) {
      localStorage.setItem(KEY_CONFIG, JSON.stringify({ url, anonKey }));
      localStorage.removeItem(KEY_FORGOTTEN);
    }
    await this.teardown();
    this.client = createClient(url, anonKey, { db: { schema: DB_SCHEMA }, auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' } });
    this.client.auth.onAuthStateChange((_event, session) => {
      if (session) {
        this.set({ email: session.user.email ?? undefined, error: undefined });
        this.listen();
        this.schedule(0);
      } else {
        this.set({ state: 'signed-out', email: undefined });
      }
    });
    const { data } = await this.client.auth.getSession();
    if (!data.session) this.set({ state: 'signed-out' });
  }

  async forget(): Promise<void> {
    await this.signOut();
    await this.teardown();
    localStorage.removeItem(KEY_CONFIG);
    localStorage.setItem(KEY_FORGOTTEN, '1');
    this.client = null;
    this.set({ state: 'not-configured', email: undefined, lastSync: undefined, error: undefined });
  }

  async signIn(email: string, password: string): Promise<void> {
    const c = this.need();
    const { error } = await c.auth.signInWithPassword({ email, password });
    if (error) throw new Error(translateAuthError(error.message));
  }

  /** Crée le compte. Renvoie true si Supabase demande de confirmer l'adresse e-mail. */
  async signUp(email: string, password: string): Promise<boolean> {
    const c = this.need();
    const emailRedirectTo = isDesktop || location.protocol === 'file:' ? SITE_URL : location.origin;
    const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo } });
    if (error) throw new Error(translateAuthError(error.message));
    return !data.session;
  }

  async signOut(): Promise<void> {
    if (this.client) await this.client.auth.signOut();
  }

  // ---- Partage (Nido Core) ---------------------------------------------------------------
  // Les groupes et les partages vivent dans le schéma public (tables core_*) ; un projet partagé
  // est lisible par les membres du groupe, jamais recopié automatiquement dans leur compte.

  private async moi(): Promise<{ c: SupabaseClient<any, any, any>; uid: string }> {
    const c = this.need();
    const { data } = await c.auth.getSession();
    if (!data.session) throw new Error('Connecte-toi pour partager.');
    return { c, uid: data.session.user.id };
  }

  async groupes(): Promise<{ id: string; nom: string }[]> {
    const { c } = await this.moi();
    const { data, error } = await c.schema('public').from('core_groupes').select('id, nom').order('nom');
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; nom: string }[];
  }

  async partagesDuProjet(id: string): Promise<{ id: string; groupe_id: string | null }[]> {
    const { c, uid } = await this.moi();
    const { data, error } = await c
      .schema('public')
      .from('core_partages')
      .select('id, groupe_id')
      .eq('ressource_type', 'diay_projet')
      .eq('ressource_id', id)
      .eq('proprietaire', uid);
    if (error) throw new Error(error.message);
    return (data ?? []) as { id: string; groupe_id: string | null }[];
  }

  /** Le projet doit déjà être synchronisé (il doit exister côté serveur pour être partagé). */
  async partagerProjet(id: string, groupe: string): Promise<void> {
    const { c } = await this.moi();
    await this.syncNow();
    const { error } = await c.schema('public').rpc('core_partager', { p_type: 'diay_projet', p_id: id, p_groupe: groupe, p_droit: 'lecture' });
    if (error) throw new Error(/introuvable/.test(error.message) ? 'Projet pas encore synchronisé : réessaie dans un instant.' : error.message);
  }

  async retirerPartage(partage: string): Promise<void> {
    const { c } = await this.moi();
    const { error } = await c.schema('public').rpc('core_revoquer_partage', { p_partage: partage });
    if (error) throw new Error(error.message);
  }

  /** Projets que d'autres m'ont partagés (lecture seule). */
  async projetsPartagesAvecMoi(): Promise<Project[]> {
    const { c, uid } = await this.moi();
    const { data, error } = await c.from('projects').select('data').neq('user_id', uid).eq('deleted', false);
    if (error) throw new Error(error.message);
    return ((data ?? []) as { data: Project }[]).map((r) => migrateProject(r.data));
  }

  /** Demande une synchronisation après un court délai (regroupe les frappes rapides). */
  schedule(delay = 1500): void {
    if (!this.client) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), delay);
  }

  async syncNow(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.doSync().finally(() => {
      this.running = null;
      if (this.again) {
        this.again = false;
        this.schedule(0);
      }
    });
    return this.running;
  }

  private async doSync(): Promise<void> {
    const c = this.client;
    if (!c) return;
    const { data: sess } = await c.auth.getSession();
    if (!sess.session) return;
    if (!navigator.onLine) {
      this.set({ state: 'offline' });
      return;
    }
    this.set({ state: 'syncing' });
    try {
      let changed = false;

      // Projets
      // Seulement MES projets : ceux qu'on me partage (Nido Core) ne doivent jamais être recopiés dans mon compte.
      const { data: rows, error } = await c.from('projects').select('id, data, updated_at, deleted').eq('user_id', sess.session.user.id);
      if (error) throw error;
      // Premier branchement d'un nouvel appareil : on ne garde pas le projet d'exemple jamais modifié.
      const locals = this.repo.listProjects();
      const remoteRows = (rows ?? []) as RemoteProject[];
      if (remoteRows.some((r) => !r.deleted) && locals.length === 1 && locals[0].createdAt === locals[0].updatedAt && !remoteRows.some((r) => r.id === locals[0].id)) {
        this.repo.removeLocal(locals[0].id);
        changed = true;
      }
      const plan = planMerge(this.repo.listProjects(), remoteRows, this.repo.listDeleted());
      for (const p of plan.pull) {
        this.repo.saveProject(migrateProject(p));
        changed = true;
      }
      for (const id of plan.removeLocal) {
        this.repo.removeLocal(id);
        changed = true;
      }
      const upserts = [
        ...plan.push.map((p) => ({ id: p.id, data: p, updated_at: p.updatedAt, deleted: false })),
        ...plan.pushDeletes.map((t) => ({ id: t.id, data: {}, updated_at: t.deletedAt, deleted: true })),
      ];
      if (upserts.length) {
        const { error: e } = await c.from('projects').upsert(upserts, { onConflict: 'user_id,id' });
        if (e) throw e;
      }
      this.repo.clearDeleted([...plan.clearTombstones, ...plan.pushDeletes.map((t) => t.id)]);

      // Atelier (matières et prix)
      const { data: ws, error: we } = await c.from('workshops').select('data, updated_at').maybeSingle();
      if (we) throw we;
      const local = this.repo.storedWorkshop();
      const localAt = local?.updatedAt ? new Date(local.updatedAt).getTime() : 0;
      const remoteAt = ws ? new Date(ws.updated_at as string).getTime() : 0;
      if (ws && remoteAt > localAt) {
        this.repo.saveWorkshop({ ...(ws.data as Workshop), updatedAt: ws.updated_at as string });
        changed = true;
      } else if (local && localAt > remoteAt) {
        const { error: e } = await c.from('workshops').upsert({ data: local, updated_at: local.updatedAt }, { onConflict: 'user_id' });
        if (e) throw e;
      }

      if (changed) this.onRemoteChange();
      this.set({ state: 'synced', lastSync: new Date().toISOString(), error: undefined });
    } catch (e) {
      const msg = (e as { message?: string }).message ?? String(e);
      if (!navigator.onLine || /fetch|network/i.test(msg)) this.set({ state: 'offline' });
      else this.set({ state: 'error', error: explainDbError(msg) });
    }
  }

  private listen() {
    if (!this.client || this.channel) return;
    this.channel = this.client
      .channel('diay-sync')
      .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'projects' }, () => this.schedule(300))
      .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'workshops' }, () => this.schedule(300))
      .subscribe();
  }

  private async teardown() {
    if (this.channel && this.client) await this.client.removeChannel(this.channel);
    this.channel = null;
  }

  private need(): SupabaseClient<any, any, any> {
    if (!this.client) throw new Error('Renseigne d\'abord l\'adresse et la clé de ton projet Supabase.');
    return this.client;
  }
}

function explainDbError(msg: string): string {
  if (/schema must be one of|invalid schema/i.test(msg)) return 'Le schéma « diay » n\'est pas exposé : dans Supabase, Project Settings > Data API > Exposed schemas, ajoute « diay ».';
  if (/relation .* does not exist|could not find the table/i.test(msg)) return 'Les tables ne sont pas créées dans Supabase : lance le script supabase/migrations/20261220081446_diay_init_schema.sql dans le SQL Editor.';
  if (/permission denied/i.test(msg)) return 'Accès refusé par Supabase : relance le script supabase/migrations/20261220081446_diay_init_schema.sql (droits du schéma « diay »).';
  return msg;
}

function translateAuthError(msg: string): string {
  if (/failed to fetch|network/i.test(msg)) return 'Impossible de joindre Supabase : vérifie ta connexion et l\'adresse du projet.';
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou mot de passe incorrect.';
  if (/email not confirmed/i.test(msg)) return 'Adresse e-mail pas encore confirmée : clique sur le lien reçu par e-mail.';
  if (/already registered/i.test(msg)) return 'Un compte existe déjà avec cette adresse : connecte-toi.';
  if (/password should be at least/i.test(msg)) return 'Le mot de passe doit faire au moins 6 caractères.';
  return msg;
}

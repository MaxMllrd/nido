import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL } from '../config';
import { SOFTWARE_BUCKET, type SoftwareFolder } from './links';

/**
 * Connexion de la page d'accueil. Même projet Supabase et même clé de stockage
 * (« diay.auth ») que dIAy et que la version en ligne d'Auto dIAg : une seule
 * connexion sert aux deux ateliers.
 */
let client: SupabaseClient | null = null;

/** Repère la réponse « porte fermée » du serveur (porte blindée) et prévient l'écran (voir porte.ts). */
async function fetchSurveille(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const r = await fetch(input, init);
  if (r.status === 403)
    void r
      .clone()
      .text()
      .then((t) => t.includes('nido_porte_fermee') && window.dispatchEvent(new Event('nido-porte-fermee')))
      .catch(() => undefined);
  return r;
}

export function hub(): SupabaseClient {
  client ??= createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' },
    global: { fetch: fetchSurveille },
  });
  return client;
}

export function hubAuth(): SupabaseClient['auth'] {
  return hub().auth;
}

export type Platform = 'windows' | 'mac';
export type Download = { url: string; name: string; date: string; sizeMb: number; platform: Platform };

/** Système de l'ordinateur qui visite le site (téléphones et tablettes : aucun). */
export function visitorPlatform(): Platform | null {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
  const p = `${nav.userAgentData?.platform ?? ''} ${navigator.platform} ${navigator.userAgent}`.toLowerCase();
  if (/iphone|ipad|ipod|android/.test(p) || (p.includes('mac') && navigator.maxTouchPoints > 1)) return null;
  if (p.includes('mac')) return 'mac';
  if (p.includes('win')) return 'windows';
  return null;
}

/** Dernières versions PC d'un logiciel (une par système), avec des liens valables 10 minutes. */
export async function latestDownloads(folder: SoftwareFolder): Promise<Partial<Record<Platform, Download>>> {
  const bucket = hub().storage.from(SOFTWARE_BUCKET);
  const { data, error } = await bucket.list(folder, { limit: 50, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw error;
  const out: Partial<Record<Platform, Download>> = {};
  for (const f of data ?? []) {
    if (!f.id) continue;
    const platform: Platform = /-mac-/i.test(f.name) ? 'mac' : 'windows';
    if (out[platform]) continue;
    const signed = await bucket.createSignedUrl(`${folder}/${f.name}`, 600, { download: f.name });
    if (signed.error) throw signed.error;
    const size = Number((f.metadata as { size?: number } | null)?.size ?? 0);
    out[platform] = { url: signed.data.signedUrl, name: f.name, date: f.created_at ?? '', sizeMb: Math.round(size / 1e5) / 10, platform };
  }
  return out;
}

export type { Session };

/** Messages d'erreur de Supabase, en clair. */
export function authMessage(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes('banned')) return 'Ce compte attend la validation de l’administrateur, ou il a été bloqué.';
  if (m.includes('database error saving new user')) return 'Les inscriptions sont fermées pour le moment.';
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('email not confirmed')) return 'Confirme d’abord ton adresse avec le lien reçu par e-mail.';
  if (m.includes('already registered')) return 'Ce compte existe déjà : connecte-toi.';
  if (m.includes('password should be') || m.includes('at least')) return 'Mot de passe trop court (10 caractères minimum).';
  if (m.includes('rate limit')) return 'Trop d’essais, réessaie dans quelques minutes.';
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion internet.';
  return raw;
}

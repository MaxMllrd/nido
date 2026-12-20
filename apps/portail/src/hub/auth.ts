import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL } from '../config';
import { SOFTWARE_BUCKET, type SoftwareFolder } from './links';

/**
 * Connexion de la page d'accueil. Même projet Supabase et même clé de stockage
 * (« diay.auth ») que dIAy et que la version en ligne d'Auto dIAg : une seule
 * connexion sert aux deux ateliers.
 */
let client: SupabaseClient | null = null;

function hub(): SupabaseClient {
  client ??= createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' },
  });
  return client;
}

export function hubAuth(): SupabaseClient['auth'] {
  return hub().auth;
}

export type Download = { url: string; name: string; date: string; sizeMb: number };

/** Dernière version PC d'un logiciel, avec un lien de téléchargement valable 10 minutes. */
export async function latestDownload(folder: SoftwareFolder): Promise<Download | null> {
  const bucket = hub().storage.from(SOFTWARE_BUCKET);
  const { data, error } = await bucket.list(folder, { limit: 20, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw error;
  const file = (data ?? []).find((f) => f.id && f.name !== '.emptyFolderPlaceholder');
  if (!file) return null;
  const signed = await bucket.createSignedUrl(`${folder}/${file.name}`, 600, { download: file.name });
  if (signed.error) throw signed.error;
  const size = Number((file.metadata as { size?: number } | null)?.size ?? 0);
  return { url: signed.data.signedUrl, name: file.name, date: file.created_at ?? '', sizeMb: Math.round(size / 1e5) / 10 };
}

export type { Session };

/** Messages d'erreur de Supabase, en clair. */
export function authMessage(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('email not confirmed')) return 'Confirme d’abord ton adresse avec le lien reçu par e-mail.';
  if (m.includes('already registered')) return 'Ce compte existe déjà : connecte-toi.';
  if (m.includes('password should be') || m.includes('at least')) return 'Mot de passe trop court (6 caractères minimum).';
  if (m.includes('rate limit')) return 'Trop d’essais, réessaie dans quelques minutes.';
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion internet.';
  return raw;
}

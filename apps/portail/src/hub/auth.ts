import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL } from '../config';

/**
 * Connexion de la page d'accueil. Même projet Supabase et même clé de stockage
 * (« diay.auth ») que dIAy et que la version en ligne d'Auto dIAg : une seule
 * connexion sert aux deux ateliers.
 */
let client: SupabaseClient | null = null;

export function hubAuth(): SupabaseClient['auth'] {
  client ??= createClient(DEFAULT_SUPABASE_URL, DEFAULT_SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' },
  });
  return client.auth;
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

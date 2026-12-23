import { createClient } from '@supabase/supabase-js'

const ADRESSE = 'https://xekskwmyyafnjuumunqc.supabase.co'
export const CLE_SESSION = 'memoire.auth'

/** Un serveur éteint ne refuse pas la connexion, il ne répond rien : au-delà de 15 secondes, on le considère absent. */
const avecLimite: typeof fetch = (adresse, o) =>
  fetch(adresse, { ...o, signal: o?.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000) })

// Projet Supabase partagé par toutes les applis Nido : il dit toujours qui est connecté.
// Clé publishable : faite pour être dans le navigateur, la sécurité vient des règles RLS.
// Ne mets JAMAIS ici une clé secrète (service_role, clé d'IA…).
export const supabase = createClient(ADRESSE, 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: CLE_SESSION, detectSessionInUrl: false },
  global: { fetch: avecLimite },
})

/** Servie par le serveur de la maison (compilée avec VITE_MEMOIRE_MAISON=1). */
export const MAISON = Boolean(import.meta.env.VITE_MEMOIRE_MAISON)

/**
 * Où sont les notes : sur Supabase, ou sur le serveur de la maison. Dans ce cas ce serveur sert
 * aussi l'appli, à la même adresse (voir serveur/LISEZMOI.md).
 */
export const donnees = MAISON
  ? createClient(location.origin, 'maison', {
      accessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
      global: { fetch: avecLimite },
    })
  : supabase

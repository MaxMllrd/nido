import { createClient } from '@supabase/supabase-js'

// Projet Supabase partagé par toutes les applis Nido.
// Même clé de session (« diay.auth ») que le portail : une seule connexion pour tout le site.
// Clé publishable : faite pour être dans le navigateur, la sécurité vient des règles RLS.
// Ne mets JAMAIS ici une clé secrète (service_role, clé d'IA…).
export const SUPABASE_URL = 'https://xekskwmyyafnjuumunqc.supabase.co'
export const SUPABASE_CLE = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq'

export const supabase = createClient(SUPABASE_URL, SUPABASE_CLE, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' },
})

import { createClient } from '@supabase/supabase-js'

// Projet Supabase partagé « Mes ateliers » (même compte que dIAy et Auto dIAg).
// Même clé de stockage de session (« diay.auth ») : une seule connexion pour tout le site.
// Clé publishable : sans danger côté navigateur, la sécurité est assurée par les RLS.
export const SUPABASE_URL = 'https://xekskwmyyafnjuumunqc.supabase.co'
const SUPABASE_KEY = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'diay.auth' },
})

// Adresse du portail « Mes ateliers » (connexion, changement d'appli)
export const HUB_URL = '/'

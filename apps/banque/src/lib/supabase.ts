import { createClient } from '@supabase/supabase-js'

// Projet Supabase partagé par toutes les applis Nido.
// Session propre à cette appli : elle vit à sa propre adresse, à l'écart des autres.
// Clé publishable : faite pour être dans le navigateur, la sécurité vient des règles RLS.
// Le retour d'une banque met ?code=… dans l'adresse : ce n'est pas une connexion Supabase (detectSessionInUrl).
// Ne mets JAMAIS ici une clé secrète (service_role, clé d'IA…).
export const supabase = createClient(
  'https://xekskwmyyafnjuumunqc.supabase.co',
  'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq',
  { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'banque.auth', detectSessionInUrl: false } },
)

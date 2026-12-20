/**
 * Projet Supabase par défaut (projet partagé de Max, schéma « diay »).
 * La clé « publishable » est faite pour être embarquée dans une appli :
 * l'accès aux données est protégé par les règles RLS de supabase/migrations/20261220081446_diay_init_schema.sql.
 * Peut être remplacé par VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY ou depuis l'appli.
 */
export const DEFAULT_SUPABASE_URL = 'https://xekskwmyyafnjuumunqc.supabase.co';
export const DEFAULT_SUPABASE_KEY = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq';

/** Adresse du site (iPhone et navigateur) : les liens des e-mails de connexion y renvoient depuis le logiciel. */
export const SITE_URL = 'https://diay-ten.vercel.app';

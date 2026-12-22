-- Socle Supabase simulé pour les tests : ce que les migrations de Nido supposent déjà présent
-- dans un projet Supabase (rôles, droits par défaut, auth, vault, storage, realtime).
-- Tout est minimal : seules les colonnes et fonctions dont nos migrations se servent.
\ir ../sauvegarde/verifier-socle.sql

-- auth.uid() comme Supabase : identifiant tiré du jeton.
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
                         current_setting('request.jwt.claims', true)::jsonb ->> 'sub'), '')::uuid $$;

create table auth.users (
  id uuid primary key, email text, encrypted_password text,
  created_at timestamptz not null default now(), last_sign_in_at timestamptz,
  email_confirmed_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb not null default '{}');
create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade, provider text);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade);

create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text, name text unique, description text);
create view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(s text, n text default null, d text default null) returns uuid language sql as $$
  insert into vault.secrets (secret, name, description) values (s, n, d) returning id $$;
create function vault.update_secret(i uuid, s text, n text default null, d text default null) returns void language sql as $$
  update vault.secrets set secret = s, name = coalesce(n, name), description = coalesce(d, description) where id = i $$;
revoke all on schema vault from public;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;

-- Temps réel : la table sur laquelle Supabase évalue les droits des canaux privés.
create schema if not exists realtime;
drop table if exists realtime.messages;
create table realtime.messages (id uuid primary key default gen_random_uuid(), topic text, extension text, payload jsonb, inserted_at timestamptz default now());
alter table realtime.messages enable row level security;
create or replace function realtime.topic() returns text language sql stable as $$ select nullif(current_setting('realtime.topic', true), '') $$;
grant usage on schema realtime to anon, authenticated;
grant select, insert on realtime.messages to authenticated;

-- Droits par défaut de Supabase : l'API (anon, authenticated) a tous les droits sur les tables
-- du schéma public, et c'est RLS qui protège. Les tests vérifient donc les policies, pas les GRANT.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema auth, storage to anon, authenticated, service_role;
grant select, insert, delete on storage.objects to authenticated;

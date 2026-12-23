-- Ce que la migration de Nido Mémoire attend de Supabase, en minimal : les rôles, et de quoi savoir qui appelle.
-- Personne ne se connecte ici : c'est le compte Nido (Supabase) qui signe les jetons, PostgREST vérifie leur signature.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit; end if;
end $$;
grant anon, authenticated to authenticator;

create schema if not exists auth;
-- Les personnes autorisées sur ce serveur : sans une ligne ici, un compte Nido valable ne peut rien y créer.
create table if not exists auth.users (id uuid primary key);
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
revoke create on schema public from public;

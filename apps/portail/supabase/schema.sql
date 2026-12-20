-- dIAy : tables de synchronisation, dans un schéma « diay » à part.
-- Un même projet Supabase peut ainsi servir à plusieurs applis : chacune a son schéma.
-- À coller une fois dans Supabase > SQL Editor > New query > Run.
-- Ensuite : Project Settings > Data API > Exposed schemas, ajouter « diay », puis Save.

create schema if not exists diay;
grant usage on schema diay to anon, authenticated, service_role;

create table if not exists diay.projects (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists diay.workshops (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null
);

grant select, insert, update, delete on all tables in schema diay to authenticated, service_role;
alter default privileges in schema diay grant select, insert, update, delete on tables to authenticated, service_role;

-- Chaque utilisateur ne voit et ne modifie que ses propres données.
alter table diay.projects enable row level security;
alter table diay.workshops enable row level security;

drop policy if exists "projets personnels" on diay.projects;
create policy "projets personnels" on diay.projects
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "atelier personnel" on diay.workshops;
create policy "atelier personnel" on diay.workshops
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Mises à jour en direct entre appareils.
do $$
begin
  alter publication supabase_realtime add table diay.projects, diay.workshops;
exception when duplicate_object then null;
end $$;

-- Petite fonction appelée chaque jour par GitHub (.github/workflows/keepalive.yml)
-- pour que le projet Supabase gratuit ne se mette pas en pause.
create or replace function diay.ping() returns text
  language sql stable security definer set search_path = ''
  as $$ select 'ok'::text $$;
revoke all on function diay.ping() from public;
grant execute on function diay.ping() to anon, authenticated;

-- Nido Loisirs : points d'arrêt des balades moto (essence, resto, café, point de vue…) et carnet de lieux commun.
--
-- 1. core_lieux : le carnet de lieux de chaque personne, PARTAGÉ ENTRE LES APPLIS NIDO (Loisirs aujourd'hui,
--    Resto et Sorties demain). Un lieu gardé depuis une balade y est rangé une seule fois (même identifiant
--    OpenStreetMap = même ligne). Privé : propriétaire seul. Pas encore partageable avec un groupe.
-- 2. loisirs_itineraires.arrets : les arrêts prévus d'une balade, recopiés dans la balade (nom, catégorie,
--    position). Une personne à qui la balade est partagée voit donc ses arrêts sans accès au carnet du propriétaire.
--
-- À appliquer après 20261221110000_loisirs_itineraires. Ne redéfinit aucune fonction commune.

create table if not exists public.core_lieux (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom         text not null check (char_length(btrim(nom)) between 1 and 120),
  categorie   text not null default 'autre' check (categorie in
                ('essence', 'resto', 'cafe', 'panorama', 'col', 'visite', 'nature', 'sport', 'baignade', 'culture', 'autre')),
  lon         double precision not null check (lon between -180 and 180),
  lat         double precision not null check (lat between -90 and 90),
  -- Lieu OpenStreetMap d'origine (« node/123 », « way/456 »), pour ne pas le ranger deux fois.
  osm_id      text check (osm_id ~ '^(node|way|relation)/[0-9]{1,15}$'),
  -- Ce qu'OpenStreetMap en dit d'utile : horaires, site, téléphone, cuisine, marque (texte court).
  infos       jsonb not null default '{}' check (jsonb_typeof(infos) = 'object' and pg_column_size(infos) < 4000),
  notes       text not null default '' check (char_length(notes) <= 1000),
  favori      boolean not null default false,
  -- Appli qui l'a rangé (loisirs, resto, sorties…).
  origine     text not null default 'loisirs' check (origine ~ '^[a-z][a-z0-9-]{1,30}$'),
  cree_le     timestamptz not null default now(),
  modifie_le  timestamptz not null default now(),
  constraint core_lieux_osm_unique unique (user_id, osm_id)
);
create index if not exists core_lieux_user on public.core_lieux (user_id, categorie);

alter table public.core_lieux enable row level security;

drop policy if exists "lieux lisibles" on public.core_lieux;
create policy "lieux lisibles" on public.core_lieux for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "lieux ajout" on public.core_lieux;
create policy "lieux ajout" on public.core_lieux for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "lieux modif" on public.core_lieux;
create policy "lieux modif" on public.core_lieux for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "lieux suppression" on public.core_lieux;
create policy "lieux suppression" on public.core_lieux for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.core_lieux from anon;
grant select, insert, update, delete on public.core_lieux to authenticated;

-- Dates tenues par le serveur ; l'identifiant, le propriétaire et la date de création ne changent jamais.
-- 2 000 lieux au plus par personne (largement de quoi faire, et une borne contre un remplissage abusif).
create or replace function public.core_lieux_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.cree_le := now();
    if (select count(*) from public.core_lieux where user_id = new.user_id) >= 2000 then
      raise exception 'Carnet plein : 2 000 lieux au maximum.';
    end if;
  else
    new.id := old.id; new.user_id := old.user_id; new.cree_le := old.cree_le;
  end if;
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists core_lieux_avant on public.core_lieux;
create trigger core_lieux_avant before insert or update on public.core_lieux
  for each row execute function public.core_lieux_avant();

-- Arrêts prévus d'une balade : [{ "nom", "categorie", "lon", "lat", "osm_id"?, "lieu_id"? }, …], 30 au plus.
alter table public.loisirs_itineraires
  add column if not exists arrets jsonb not null default '[]';
do $$ begin
  alter table public.loisirs_itineraires add constraint loisirs_itineraires_arrets
    check (jsonb_typeof(arrets) = 'array' and jsonb_array_length(arrets) <= 30 and pg_column_size(arrets) < 20000);
exception when duplicate_object then null; end $$;

-- Nido Loisirs : balades et itinéraires moto.
-- Données PRIVÉES par défaut (propriétaire seul). Une balade devient lisible par d'autres seulement par un
-- partage explicite : core_partager('loisirs_itineraire', id, groupe) — en lecture seule.
-- À appliquer APRÈS 20261221000000_parley_profils_et_projets et, si elle est fusionnée, APRÈS
-- 20261221100000_homy_budget (Homy) : cette migration redéfinit core_proprietaire_ressource en reprenant
-- les branches diay_projet, document et homy_foyer. La branche homy_foyer ne sert à rien tant que Homy
-- n'est pas installée (plpgsql ne résout la table qu'à l'exécution).

create table if not exists public.loisirs_itineraires (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom         text not null check (char_length(btrim(nom)) between 1 and 120),
  notes       text not null default '' check (char_length(notes) <= 2000),
  genre       text not null default 'boucle' check (genre in ('boucle', 'trajet', 'import')),
  -- Points de passage choisis ou générés : [[lon, lat], …]
  points      jsonb not null default '[]' check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) <= 60),
  -- Tracé simplifié : [[lon, lat, altitude?], …]
  trace       jsonb not null check (jsonb_typeof(trace) = 'array' and jsonb_array_length(trace) between 2 and 20000),
  distance_m  integer not null default 0 check (distance_m between 0 and 5000000),
  duree_s     integer not null default 0 check (duree_s between 0 and 1000000),
  denivele_m  integer not null default 0 check (denivele_m between 0 and 100000),
  sinuosite   real not null default 0 check (sinuosite between 0 and 100000),
  -- Réglages utilisés (éviter autoroutes, péages…), et service de routage (brouter, osrm, gpx).
  options     jsonb not null default '{}' check (jsonb_typeof(options) = 'object'),
  source      text not null default 'brouter' check (source in ('brouter', 'osrm', 'gpx')),
  cree_le     timestamptz not null default now(),
  modifie_le  timestamptz not null default now(),
  supprime_le timestamptz,
  constraint loisirs_itineraires_taille check (pg_column_size(trace) + pg_column_size(points) < 1500000)
);
create index if not exists loisirs_itineraires_user on public.loisirs_itineraires (user_id, cree_le desc);

alter table public.loisirs_itineraires enable row level security;

-- Lecture : le propriétaire, ou une personne à qui la balade est partagée (pas si elle est à la corbeille).
drop policy if exists "itineraires lisibles" on public.loisirs_itineraires;
create policy "itineraires lisibles" on public.loisirs_itineraires for select to authenticated
  using (user_id = (select auth.uid())
         or (supprime_le is null and (select public.core_peut('loisirs_itineraire', id::text, user_id))));
-- Écriture : le propriétaire seulement (une balade partagée est en lecture seule).
drop policy if exists "itineraires ajout" on public.loisirs_itineraires;
create policy "itineraires ajout" on public.loisirs_itineraires for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "itineraires modif" on public.loisirs_itineraires;
create policy "itineraires modif" on public.loisirs_itineraires for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "itineraires suppression" on public.loisirs_itineraires;
create policy "itineraires suppression" on public.loisirs_itineraires for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.loisirs_itineraires from anon;
grant select, insert, update, delete on public.loisirs_itineraires to authenticated;

-- Dates tenues par le serveur ; l'identifiant, le propriétaire et la date de création ne changent jamais.
create or replace function public.loisirs_itineraires_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.cree_le := now();
  else
    new.id := old.id; new.user_id := old.user_id; new.cree_le := old.cree_le;
  end if;
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists loisirs_itineraires_avant on public.loisirs_itineraires;
create trigger loisirs_itineraires_avant before insert or update on public.loisirs_itineraires
  for each row execute function public.loisirs_itineraires_avant();

-- Une balade effacée ou mise à la corbeille n'est plus partagée.
create or replace function public.loisirs_itineraires_partages() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.supprime_le is null then return null; end if;
  end if;
  delete from public.core_partages where ressource_type = 'loisirs_itineraire' and ressource_id = old.id::text;
  return null;
end $$;
revoke all on function public.loisirs_itineraires_partages() from public, anon, authenticated;
drop trigger if exists loisirs_itineraires_partages on public.loisirs_itineraires;
create trigger loisirs_itineraires_partages after delete or update of supprime_le on public.loisirs_itineraires
  for each row execute function public.loisirs_itineraires_partages();

-- Partage : les balades rejoignent la liste des ressources partageables.
create or replace function public.core_proprietaire_ressource(p_type text, p_id text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  case p_type
    when 'diay_projet' then
      return (select user_id from diay.projects where id = p_id and user_id = (select auth.uid()) and not deleted);
    when 'document' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select proprietaire from public.core_documents where id = p_id::uuid and supprime_le is null);
    when 'homy_foyer' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select user_id from public.homy_foyers where id = p_id::uuid);
    when 'loisirs_itineraire' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select user_id from public.loisirs_itineraires where id = p_id::uuid and supprime_le is null);
    else return null;
  end case;
end $$;
revoke all on function public.core_proprietaire_ressource(text, text) from public, anon, authenticated;

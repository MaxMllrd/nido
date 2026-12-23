-- Nido Courses : ce que l'appli retient à côté de la liste.
--
-- La LISTE elle-même n'est pas ici : c'est celle de Nido Recettes (recettes_courses et recettes_courses_groupe),
-- lue et écrite par les deux applis. Cette table garde, pour chaque liste (une personne OU un groupe) :
--   habituels      ce qu'on achète souvent, pour le rajouter d'une touche ;
--   magasins       les magasins favoris, l'ordre de leurs rayons, et où on a trouvé chaque produit ;
--   magasin_actif  celui où on fait ses courses en ce moment.
-- « version » permet d'écrire sans écraser la modification que l'autre membre du foyer vient de faire.

create table if not exists public.courses_memoire (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique references auth.users (id) on delete cascade,
  groupe_id     uuid unique references public.core_groupes (id) on delete cascade,
  -- [{ "cle": "tomate", "nom": "Tomates", "emoji": "🍅", "rayon": "fruits-legumes", "fois": 4, "vu": 1798000000000 }, …]
  habituels     jsonb not null default '[]' check (jsonb_typeof(habituels) = 'array' and jsonb_array_length(habituels) <= 200),
  -- [{ "id": "osm-way-1", "nom": "…", "adresse": "…", "enseigne": "carrefour", "rayons": ["…"], "places": { "tomate": "allée 2" } }, …]
  magasins      jsonb not null default '[]' check (jsonb_typeof(magasins) = 'array' and jsonb_array_length(magasins) <= 10),
  magasin_actif text check (char_length(magasin_actif) <= 80),
  version       integer not null default 1,
  modifie_le    timestamptz not null default now(),
  constraint courses_memoire_a_qui check (num_nonnulls(user_id, groupe_id) = 1),
  constraint courses_memoire_taille check (pg_column_size(habituels) + pg_column_size(magasins) < 300000)
);

alter table public.courses_memoire enable row level security;

drop policy if exists "memoire lisible" on public.courses_memoire;
create policy "memoire lisible" on public.courses_memoire for select to authenticated
  using (user_id = (select auth.uid()) or (groupe_id is not null and (select public.core_est_membre(groupe_id))));
drop policy if exists "memoire ajout" on public.courses_memoire;
create policy "memoire ajout" on public.courses_memoire for insert to authenticated
  with check (user_id = (select auth.uid()) or (groupe_id is not null and coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur'));
drop policy if exists "memoire modif" on public.courses_memoire;
create policy "memoire modif" on public.courses_memoire for update to authenticated
  using (user_id = (select auth.uid()) or (groupe_id is not null and coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur'))
  with check (user_id = (select auth.uid()) or (groupe_id is not null and coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur'));
drop policy if exists "memoire suppression" on public.courses_memoire;
create policy "memoire suppression" on public.courses_memoire for delete to authenticated
  using (user_id = (select auth.uid()) or (groupe_id is not null and (select public.core_gere_groupe(groupe_id))));

revoke all on public.courses_memoire from anon;
grant select, insert, update, delete on public.courses_memoire to authenticated;

-- Tenu par le serveur : à qui est la ligne ne change jamais, version + 1 et date à chaque modification.
create or replace function public.courses_memoire_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id; new.user_id := old.user_id; new.groupe_id := old.groupe_id;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists courses_memoire_avant on public.courses_memoire;
create trigger courses_memoire_avant before insert or update on public.courses_memoire
  for each row execute function public.courses_memoire_avant();

-- Mise à jour en direct chez l'autre membre du foyer.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.courses_memoire;
  end if;
exception when duplicate_object then null;
end $$;

-- L'appli dans le catalogue du portail, à côté de Recettes (vignette « Cuisine »). Cachée tant que son site n'est pas
-- en ligne : l'activer ensuite dans Admin › Applis.
insert into public.portail_apps (id, nom, atelier, description, adresse, icone, couleur, couleur_claire, miniature, categorie, ordre, actif) values
 ('courses', 'Nido Courses', 'Cuisine', 'La liste de courses du foyer : écris ce qu’il te faut, elle corrige, range par rayon et suit ton magasin.',
  '/courses/', '🛒', '#1f7a4d', '#e3f4ea', '/miniatures/courses.svg', 'maison', 61, false)
on conflict (id) do nothing;

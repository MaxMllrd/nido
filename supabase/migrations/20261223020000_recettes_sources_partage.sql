-- Nido Recettes : d'autres sources que TikTok, et la liste de courses partagée avec un groupe (le foyer).
--
-- 1. Les fiches acceptent les liens YouTube, Instagram et des sites de recettes (toujours en https).
-- 2. recettes_courses_groupe : UNE liste de courses par groupe Nido (core_groupes), que tous ses membres lisent
--    et modifient (un « lecteur » de groupe lit seulement). Les fiches restant privées, chaque recette ajoutée
--    garde une copie de ses ingrédients : chacun voit la liste complète sans voir les recettes des autres.
--    « version » permet à l'appli d'écrire sans écraser la modification que l'autre vient de faire.

alter table public.recettes_fiches drop constraint if exists recettes_fiches_lien_check;
alter table public.recettes_fiches add constraint recettes_fiches_lien_check
  check (lien ~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)+(/|\?|$)' and char_length(lien) <= 500);

create table if not exists public.recettes_courses_groupe (
  groupe_id   uuid primary key references public.core_groupes (id) on delete cascade,
  -- [{ "fiche": "<id>", "personnes": 4, "titre": "…", "base": 2, "ingredients": [{ "nom": "…", "quantite": "…" }], "par": "Max" }, …]
  selection   jsonb not null default '[]' check (jsonb_typeof(selection) = 'array' and jsonb_array_length(selection) <= 60),
  coches      jsonb not null default '[]' check (jsonb_typeof(coches) = 'array' and jsonb_array_length(coches) <= 1000),
  ajouts      jsonb not null default '[]' check (jsonb_typeof(ajouts) = 'array' and jsonb_array_length(ajouts) <= 200),
  version     integer not null default 1,
  modifie_par uuid default auth.uid() references auth.users (id) on delete set null,
  modifie_le  timestamptz not null default now(),
  constraint recettes_courses_groupe_taille check (pg_column_size(selection) + pg_column_size(coches) + pg_column_size(ajouts) < 400000)
);

alter table public.recettes_courses_groupe enable row level security;

drop policy if exists "courses du groupe lisibles" on public.recettes_courses_groupe;
create policy "courses du groupe lisibles" on public.recettes_courses_groupe for select to authenticated
  using ((select public.core_est_membre(groupe_id)));
drop policy if exists "courses du groupe ajout" on public.recettes_courses_groupe;
create policy "courses du groupe ajout" on public.recettes_courses_groupe for insert to authenticated
  with check (coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur');
drop policy if exists "courses du groupe modif" on public.recettes_courses_groupe;
create policy "courses du groupe modif" on public.recettes_courses_groupe for update to authenticated
  using (coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur')
  with check (coalesce((select public.core_role(groupe_id)), 'lecteur') <> 'lecteur');
drop policy if exists "courses du groupe suppression" on public.recettes_courses_groupe;
create policy "courses du groupe suppression" on public.recettes_courses_groupe for delete to authenticated
  using ((select public.core_gere_groupe(groupe_id)));

revoke all on public.recettes_courses_groupe from anon;
grant select, insert, update, delete on public.recettes_courses_groupe to authenticated;

-- Tenu par le serveur : le groupe ne change jamais, auteur et date de la dernière modification, version + 1.
create or replace function public.recettes_courses_groupe_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.groupe_id := old.groupe_id;
    new.version := old.version + 1;
  else
    new.version := 1;
  end if;
  new.modifie_par := (select auth.uid());
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists recettes_courses_groupe_avant on public.recettes_courses_groupe;
create trigger recettes_courses_groupe_avant before insert or update on public.recettes_courses_groupe
  for each row execute function public.recettes_courses_groupe_avant();

-- Mise à jour en direct chez l'autre membre du foyer.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.recettes_courses_groupe;
  end if;
exception when duplicate_object then null;
end $$;

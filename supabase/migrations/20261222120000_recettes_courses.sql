-- Nido Recettes : la liste de courses de chaque personne (une ligne par personne, privée).
-- La liste elle-même (ingrédients regroupés et additionnés) est recalculée dans l'appli à partir des recettes
-- choisies ; on garde ici seulement les choix : quelles recettes, pour combien de personnes, ce qui est coché,
-- et les articles ajoutés à la main.

create table if not exists public.recettes_courses (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- [{ "fiche": "<uuid recettes_fiches>", "personnes": 4 }, …]
  selection  jsonb not null default '[]' check (jsonb_typeof(selection) = 'array' and jsonb_array_length(selection) <= 60),
  -- Clés des ingrédients cochés (« déjà pris »).
  coches     jsonb not null default '[]' check (jsonb_typeof(coches) = 'array' and jsonb_array_length(coches) <= 1000),
  -- Articles ajoutés à la main : [{ "id": "…", "texte": "papier toilette", "coche": false }, …]
  ajouts     jsonb not null default '[]' check (jsonb_typeof(ajouts) = 'array' and jsonb_array_length(ajouts) <= 200),
  modifie_le timestamptz not null default now(),
  constraint recettes_courses_taille check (pg_column_size(selection) + pg_column_size(coches) + pg_column_size(ajouts) < 200000)
);

alter table public.recettes_courses enable row level security;

drop policy if exists "courses lisibles" on public.recettes_courses;
create policy "courses lisibles" on public.recettes_courses for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "courses ajout" on public.recettes_courses;
create policy "courses ajout" on public.recettes_courses for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "courses modif" on public.recettes_courses;
create policy "courses modif" on public.recettes_courses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "courses suppression" on public.recettes_courses;
create policy "courses suppression" on public.recettes_courses for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.recettes_courses from anon;
grant select, insert, update, delete on public.recettes_courses to authenticated;

-- Date tenue par le serveur ; le propriétaire ne change jamais.
create or replace function public.recettes_courses_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
  new.modifie_le := now();
  return new;
end $$;
drop trigger if exists recettes_courses_avant on public.recettes_courses;
create trigger recettes_courses_avant before insert or update on public.recettes_courses
  for each row execute function public.recettes_courses_avant();

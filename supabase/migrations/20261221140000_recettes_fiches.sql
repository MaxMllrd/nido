-- Nido Recettes : les recettes (et résumés) tirés de vidéos TikTok par l'IA de l'utilisateur.
-- Données PRIVÉES (propriétaire seul). Le PDF, s'il est rangé, vit dans le service Documents commun
-- (core_documents, module « perso », dossier « Recettes ») ; la fiche garde seulement son identifiant.
-- Une vidéo = une fiche par personne : relancer l'analyse remplace la fiche (unique proprietaire + lien).

create table if not exists public.recettes_fiches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lien        text not null check (lien ~ '^https://([a-z]+\.)?tiktok\.com/' and char_length(lien) <= 500),
  genre       text not null default 'recette' check (genre in ('recette', 'autre')),
  titre       text not null check (char_length(btrim(titre)) between 1 and 200),
  auteur      text not null default '' check (char_length(auteur) <= 100),
  -- Recette structurée : ingrédients, étapes, temps, portions, astuces… (voir apps/recettes/src/lib/recette.ts)
  contenu     jsonb not null check (jsonb_typeof(contenu) = 'object' and pg_column_size(contenu) < 200000),
  -- Ce que l'IA a lu (description et sous-titres) : permet de relancer l'analyse sans TikTok.
  source      jsonb not null default '{}' check (jsonb_typeof(source) = 'object' and pg_column_size(source) < 200000),
  -- Photo du plat tirée de la vidéo (JPEG carré, ~100 Ko) : petite, donc gardée ici plutôt que dans le stockage.
  photo       text check (photo is null or (photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(photo) <= 300000)),
  document_id uuid references public.core_documents (id) on delete set null,
  cree_le     timestamptz not null default now(),
  modifie_le  timestamptz not null default now(),
  unique (user_id, lien)
);
create index if not exists recettes_fiches_user on public.recettes_fiches (user_id, cree_le desc);

alter table public.recettes_fiches enable row level security;

drop policy if exists "fiches lisibles" on public.recettes_fiches;
create policy "fiches lisibles" on public.recettes_fiches for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "fiches ajout" on public.recettes_fiches;
create policy "fiches ajout" on public.recettes_fiches for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "fiches modif" on public.recettes_fiches;
create policy "fiches modif" on public.recettes_fiches for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "fiches suppression" on public.recettes_fiches;
create policy "fiches suppression" on public.recettes_fiches for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.recettes_fiches from anon;
grant select, insert, update, delete on public.recettes_fiches to authenticated;

-- Dates tenues par le serveur ; l'identifiant, le propriétaire et la date de création ne changent jamais.
-- Le document rattaché doit appartenir à la même personne.
create or replace function public.recettes_fiches_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.cree_le := now();
  else
    new.id := old.id; new.user_id := old.user_id; new.cree_le := old.cree_le;
  end if;
  new.modifie_le := now();
  if new.document_id is not null and new.document_id is distinct from (case when tg_op = 'UPDATE' then old.document_id end)
     and not exists (select 1 from public.core_documents d where d.id = new.document_id and d.proprietaire = new.user_id) then
    raise exception 'document introuvable ou pas à toi';
  end if;
  return new;
end $$;
drop trigger if exists recettes_fiches_avant on public.recettes_fiches;
create trigger recettes_fiches_avant before insert or update on public.recettes_fiches
  for each row execute function public.recettes_fiches_avant();

-- Auto dIAg : synchronisation entre le logiciel du PC et la version en ligne.
-- Même projet Supabase que dIAy (même compte), table à part dans le schéma public.
-- Déjà appliqué sur le projet auto-dIAg ; à recoller dans SQL Editor si besoin.

create table if not exists public.autodiag_docs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) <= 64),
  data jsonb not null,
  updated_at timestamptz not null,
  primary key (user_id, name)
);

alter table public.autodiag_docs enable row level security;

revoke all on public.autodiag_docs from anon;
grant select, insert, update, delete on public.autodiag_docs to authenticated, service_role;

-- Chaque utilisateur ne voit et ne modifie que ses propres données.
drop policy if exists "documents personnels" on public.autodiag_docs;
create policy "documents personnels" on public.autodiag_docs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Logiciels PC à jour (bucket privé « logiciels »), lisibles une fois connecté au site.
-- Déposés par la fonction publier-logiciel (supabase/functions), appelée par GitHub Actions.
insert into storage.buckets (id, name, public, file_size_limit)
values ('logiciels', 'logiciels', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "logiciels lisibles une fois connecte" on storage.objects;
create policy "logiciels lisibles une fois connecte" on storage.objects
  for select to authenticated
  using (bucket_id = 'logiciels');

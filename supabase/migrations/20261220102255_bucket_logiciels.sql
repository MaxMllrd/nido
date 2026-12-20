-- Logiciels PC à jour (bucket privé « logiciels »), lisibles une fois connecté au site.
-- Déposés par la fonction publier-logiciel (supabase/functions), appelée par GitHub Actions.
insert into storage.buckets (id, name, public, file_size_limit)
values ('logiciels', 'logiciels', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "logiciels lisibles une fois connecte" on storage.objects;
create policy "logiciels lisibles une fois connecte" on storage.objects
  for select to authenticated
  using (bucket_id = 'logiciels');

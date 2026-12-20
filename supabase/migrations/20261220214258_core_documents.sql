-- Nido Core, étape 3b : service documentaire commun.
-- Un seul endroit pour les fichiers de toutes les applis (notices, factures, photos, GPX…).
-- * Fichiers dans le bucket privé « documents », rangés par propriétaire : <user_id>/<nom aléatoire>.
-- * Fiches dans core_documents (+ une ligne par version) ; ce sont elles qui portent les droits :
--   un fichier n'est lisible que si sa fiche l'est (propriétaire, ou partage via core_partages).
-- * Corbeille de 30 jours ; la suppression définitive passe par la corbeille.
-- * Quota de 150 Mo par personne (le stockage gratuit de Supabase est de 1 Go pour tout le projet).
-- * Supabase interdit d'effacer un fichier en SQL : les fonctions de suppression renvoient les chemins
--   et l'appli les efface ensuite avec l'API Storage (policy « documents effaçables » ci-dessous).

-- 1. Bucket ---------------------------------------------------------------------------------------
-- Types autorisés : pas de HTML, SVG ni JavaScript (ils pourraient s'exécuter dans le navigateur).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 20971520, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/gif',
  'text/plain', 'text/csv', 'text/markdown',
  'application/gpx+xml', 'application/vnd.google-earth.kml+xml',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
  'application/zip', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 2. Tables ---------------------------------------------------------------------------------------
-- Index de recherche (français) : titre, puis étiquettes et dossier, puis notes et texte extrait.
create or replace function public.core_document_index(p_titre text, p_tags text[], p_dossier text, p_notes text, p_texte text)
  returns tsvector language sql immutable set search_path = '' as $$
  select setweight(to_tsvector('pg_catalog.french', coalesce(p_titre, '')), 'A') ||
         setweight(to_tsvector('pg_catalog.french', coalesce(array_to_string(p_tags, ' '), '') || ' ' || coalesce(p_dossier, '')), 'B') ||
         setweight(to_tsvector('pg_catalog.french', coalesce(p_notes, '') || ' ' || coalesce(p_texte, '')), 'C')
$$;

create table public.core_documents (
  id uuid primary key default gen_random_uuid(),
  proprietaire uuid not null references auth.users on delete cascade,
  titre text not null check (char_length(titre) between 1 and 200),
  module text not null default 'perso'
    check (module in ('perso', 'home', 'energie', 'diay', 'autodiag', 'parley', 'loisirs', 'sorties', 'finance')),
  dossier text check (char_length(dossier) <= 100),
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  notes text check (char_length(notes) <= 5000),
  texte text check (char_length(texte) <= 200000),  -- texte extrait sur l'appareil (OCR local), pour la recherche
  ressource_type text,                               -- rattachement facultatif (ex. diay_projet)
  ressource_id text,
  version int not null default 1,
  chemin text not null,                              -- fichier de la version courante
  mime text not null,
  taille bigint not null,
  recherche tsvector generated always as (public.core_document_index(titre, tags, dossier, notes, texte)) stored,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  supprime_le timestamptz                            -- non nul = dans la corbeille
);
create index core_documents_proprietaire on public.core_documents (proprietaire, supprime_le, modifie_le desc);
create index core_documents_ressource on public.core_documents (ressource_type, ressource_id) where ressource_type is not null;
create index core_documents_recherche on public.core_documents using gin (recherche);

create table public.core_document_versions (
  document_id uuid not null references public.core_documents on delete cascade,
  version int not null,
  chemin text not null unique,
  mime text not null,
  taille bigint not null,
  cree_le timestamptz not null default now(),
  primary key (document_id, version)
);

alter table public.core_documents enable row level security;
alter table public.core_document_versions enable row level security;

-- Lecture : le propriétaire (corbeille comprise), ou ceux à qui la fiche est partagée (hors corbeille).
create policy "documents lisibles" on public.core_documents for select to authenticated
  using (proprietaire = (select auth.uid())
         or (supprime_le is null and (select public.core_peut('document', id::text, proprietaire))));
create policy "versions lisibles" on public.core_document_versions for select to authenticated
  using (exists (select 1 from public.core_documents d where d.id = document_id));  -- RLS de core_documents s'applique

-- Toutes les écritures passent par les fonctions ci-dessous.
revoke insert, update, delete, truncate, references, trigger on public.core_documents, public.core_document_versions from anon, authenticated;
revoke all on public.core_documents, public.core_document_versions from anon;

-- 3. Fichiers : qui peut lire, déposer, effacer -----------------------------------------------------
-- Lire : son propre dossier, ou un fichier rattaché à une fiche qu'on a le droit de lire.
create policy "documents lisibles (fichiers)" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.core_document_versions v
               join public.core_documents d on d.id = v.document_id
               where v.chemin = name and d.supprime_le is null
                 and public.core_peut('document', d.id::text, d.proprietaire))));
-- Déposer : seulement dans son propre dossier. Pas de remplacement (aucune policy update) :
-- une nouvelle version est un nouveau fichier.
create policy "documents deposables" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
-- Effacer : son propre fichier, et seulement s'il n'est plus rattaché à aucune fiche
-- (donc après une suppression définitive, jamais un document vivant ou dans la corbeille).
create policy "documents effacables" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text
         and not exists (select 1 from public.core_document_versions v where v.chemin = name));

-- 4. Le type « document » devient partageable ---------------------------------------------------
create or replace function public.core_proprietaire_ressource(p_type text, p_id text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  case p_type
    when 'diay_projet' then return (select user_id from diay.projects where id = p_id);
    when 'document' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select proprietaire from public.core_documents where id = p_id::uuid and supprime_le is null);
    else return null;
  end case;
end $$;

-- 5. Fonctions --------------------------------------------------------------------------------------
-- Vérifie un fichier que je viens de déposer et renvoie sa taille et son type, lus côté serveur
-- (on ne croit pas ce que l'appli annonce).
create or replace function public.core_document_fichier(p_chemin text, out taille bigint, out mime text)
  language plpgsql stable security definer set search_path = '' as $$
declare moi uuid := auth.uid(); total bigint;
begin
  if moi is null then raise exception 'non connecté'; end if;
  if split_part(p_chemin, '/', 1) <> moi::text then raise exception 'fichier hors de ton dossier'; end if;
  select (o.metadata->>'size')::bigint, coalesce(o.metadata->>'mimetype', 'application/octet-stream')
    into taille, mime
    from storage.objects o where o.bucket_id = 'documents' and o.name = p_chemin;
  if taille is null then raise exception 'fichier introuvable : dépose-le d''abord'; end if;
  if exists (select 1 from public.core_document_versions where chemin = p_chemin) then
    raise exception 'ce fichier est déjà rattaché à un document';
  end if;
  select coalesce(sum(v.taille), 0) into total
    from public.core_document_versions v join public.core_documents d on d.id = v.document_id
    where d.proprietaire = moi;
  if total + taille > 157286400 then raise exception 'quota de 150 Mo atteint : vide la corbeille ou supprime des documents'; end if;
end $$;

create or replace function public.core_document_ajouter(
  p_chemin text, p_titre text, p_module text default 'perso', p_dossier text default null,
  p_tags text[] default '{}', p_notes text default null, p_ressource_type text default null, p_ressource_id text default null)
  returns uuid language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); f record; did uuid;
begin
  select * into f from public.core_document_fichier(p_chemin);
  -- Rattacher à une ressource : seulement à une ressource qu'on possède.
  if p_ressource_type is not null and public.core_proprietaire_ressource(p_ressource_type, p_ressource_id) is distinct from moi then
    raise exception 'ressource introuvable ou pas à toi';
  end if;
  insert into public.core_documents (proprietaire, titre, module, dossier, tags, notes, ressource_type, ressource_id, chemin, mime, taille)
  values (moi, trim(p_titre), coalesce(p_module, 'perso'), nullif(trim(p_dossier), ''), coalesce(p_tags, '{}'), p_notes,
          p_ressource_type, p_ressource_id, p_chemin, f.mime, f.taille)
  returning id into did;
  insert into public.core_document_versions (document_id, version, chemin, mime, taille) values (did, 1, p_chemin, f.mime, f.taille);
  perform public.core_journaliser('document_ajoute', 'document', did::text, jsonb_build_object('module', p_module));
  return did;
end $$;

-- Nouvelle version : réservée au propriétaire (le fichier compte dans son quota et vit dans son dossier).
create or replace function public.core_document_nouvelle_version(p_document uuid, p_chemin text) returns int
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); f record; v int;
begin
  if not exists (select 1 from public.core_documents where id = p_document and proprietaire = moi and supprime_le is null) then
    raise exception 'document introuvable';
  end if;
  select * into f from public.core_document_fichier(p_chemin);
  update public.core_documents set version = version + 1, chemin = p_chemin, mime = f.mime, taille = f.taille, modifie_le = now()
    where id = p_document returning version into v;
  insert into public.core_document_versions (document_id, version, chemin, mime, taille) values (p_document, v, p_chemin, f.mime, f.taille);
  perform public.core_journaliser('document_version', 'document', p_document::text, jsonb_build_object('version', v));
  return v;
end $$;

-- Classer : titre, dossier, étiquettes, notes, texte extrait. Propriétaire ou partage en écriture.
create or replace function public.core_document_modifier(p_document uuid, p_titre text default null, p_dossier text default null,
  p_tags text[] default null, p_notes text default null, p_texte text default null) returns void
  language plpgsql security definer set search_path = '' as $$
declare d public.core_documents;
begin
  select * into d from public.core_documents where id = p_document and supprime_le is null;
  if d.id is null or not public.core_peut('document', d.id::text, d.proprietaire, 'ecriture') then
    raise exception 'document introuvable';
  end if;
  update public.core_documents set
    titre = coalesce(nullif(trim(p_titre), ''), titre),
    dossier = case when p_dossier is null then dossier else nullif(trim(p_dossier), '') end,
    tags = coalesce(p_tags, tags),
    notes = coalesce(p_notes, notes),
    texte = coalesce(p_texte, texte),
    modifie_le = now()
  where id = p_document;
end $$;

create or replace function public.core_document_corbeille(p_document uuid, p_restaurer boolean default false) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  update public.core_documents set supprime_le = case when p_restaurer then null else now() end
    where id = p_document and proprietaire = auth.uid() and (supprime_le is null) <> p_restaurer;
  if not found then raise exception 'document introuvable'; end if;
  -- En corbeille, le document n'est plus visible par ceux à qui il était partagé (voir policies) ;
  -- les partages restent et reviennent s'il est restauré.
  perform public.core_journaliser(case when p_restaurer then 'document_restaure' else 'document_corbeille' end, 'document', p_document::text);
end $$;

-- Suppression définitive (depuis la corbeille seulement). Renvoie les fichiers à effacer côté appli.
create or replace function public.core_document_supprimer(p_document uuid) returns text[]
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); chemins text[];
begin
  select array_agg(v.chemin) into chemins from public.core_document_versions v
    join public.core_documents d on d.id = v.document_id
    where d.id = p_document and d.proprietaire = moi and d.supprime_le is not null;
  if chemins is null then raise exception 'document introuvable (il doit d''abord être dans la corbeille)'; end if;
  delete from public.core_partages where ressource_type = 'document' and ressource_id = p_document::text and proprietaire = moi;
  delete from public.core_documents where id = p_document;
  perform public.core_journaliser('document_supprime', 'document', p_document::text);
  return chemins;
end $$;

-- Vide ce qui est dans la corbeille depuis plus de 30 jours (ou tout, si p_tout). Renvoie les fichiers à effacer.
create or replace function public.core_documents_vider_corbeille(p_tout boolean default false) returns text[]
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); ids uuid[]; chemins text[];
begin
  if moi is null then raise exception 'non connecté'; end if;
  select array_agg(id) into ids from public.core_documents
    where proprietaire = moi and supprime_le is not null and (p_tout or supprime_le < now() - interval '30 days');
  if ids is null then return '{}'; end if;
  select array_agg(chemin) into chemins from public.core_document_versions where document_id = any(ids);
  delete from public.core_partages where ressource_type = 'document' and ressource_id = any(select unnest(ids)::text) and proprietaire = moi;
  delete from public.core_documents where id = any(ids);
  perform public.core_journaliser('corbeille_videe', null, null, jsonb_build_object('documents', cardinality(ids)));
  return coalesce(chemins, '{}');
end $$;

-- Fichiers de mon dossier qui ne sont rattachés à rien (dépôt interrompu, effacement raté) : à effacer.
create or replace function public.core_documents_orphelins() returns setof text
  language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'documents' and split_part(o.name, '/', 1) = (select auth.uid())::text
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.core_document_versions v where v.chemin = o.name)
$$;

-- Recherche plein texte dans les documents que je peux lire (RLS appliquée : security invoker).
create or replace function public.core_documents_chercher(p_texte text, p_module text default null)
  returns setof public.core_documents language sql stable set search_path = '' as $$
  select d.* from public.core_documents d
  where d.supprime_le is null
    and (p_module is null or d.module = p_module)
    and (coalesce(trim(p_texte), '') = '' or d.recherche @@ websearch_to_tsquery('french', p_texte)
         or d.titre ilike '%' || replace(replace(p_texte, '%', ''), '_', '') || '%')
  order by ts_rank(d.recherche, websearch_to_tsquery('french', coalesce(p_texte, ''))) desc, d.modifie_le desc
  limit 200
$$;

-- 6. Le compte ne peut être supprimé qu'une fois ses fichiers effacés (Supabase interdit de les
--    effacer en SQL) : l'appli efface tout puis rappelle la fonction.
create or replace function public.core_supprimer_mon_compte(p_confirmation text) returns void
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid();
begin
  if moi is null then raise exception 'non connecté'; end if;
  if p_confirmation is distinct from 'SUPPRIMER' then raise exception 'écris SUPPRIMER pour confirmer'; end if;
  if exists (select 1 from public.core_membres m where m.user_id = moi and m.role = 'proprietaire'
             and exists (select 1 from public.core_membres o where o.groupe_id = m.groupe_id and o.user_id <> moi)) then
    raise exception 'tu es propriétaire d''un groupe avec d''autres membres : transfère-le d''abord';
  end if;
  if exists (select 1 from public.portail_admins where user_id = moi)
     and (select count(*) from public.portail_admins) = 1 then
    raise exception 'tu es le seul administrateur : nomme quelqu''un d''autre d''abord';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'documents' and split_part(name, '/', 1) = moi::text) then
    raise exception 'il reste des fichiers dans tes documents : efface-les d''abord';
  end if;
  delete from public.core_groupes g where exists (select 1 from public.core_membres m where m.groupe_id = g.id and m.user_id = moi and m.role = 'proprietaire');
  delete from vault.secrets where id in (select secret_id from public.portail_api_keys where user_id = moi);
  delete from auth.users where id = moi;
end $$;

-- Pour effacer tous mes fichiers avant de supprimer mon compte : met tout à la corbeille puis la vide.
create or replace function public.core_documents_tout_effacer(p_confirmation text) returns text[]
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); chemins text[];
begin
  if p_confirmation is distinct from 'SUPPRIMER' then raise exception 'écris SUPPRIMER pour confirmer'; end if;
  update public.core_documents set supprime_le = coalesce(supprime_le, now()) where proprietaire = moi;
  chemins := public.core_documents_vider_corbeille(true);
  -- Plus aucune fiche : tout ce qui reste dans mon dossier est à effacer.
  return chemins || coalesce((select array_agg(o.name) from storage.objects o
    where o.bucket_id = 'documents' and split_part(o.name, '/', 1) = moi::text and not (o.name = any(chemins))), '{}');
end $$;

-- 7. Droits d'exécution ----------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'core_document_ajouter(text, text, text, text, text[], text, text, text)',
    'core_document_nouvelle_version(uuid, text)', 'core_document_modifier(uuid, text, text, text[], text, text)',
    'core_document_corbeille(uuid, boolean)', 'core_document_supprimer(uuid)', 'core_documents_vider_corbeille(boolean)',
    'core_documents_orphelins()', 'core_documents_chercher(text, text)', 'core_documents_tout_effacer(text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.core_document_fichier(text) from public, anon, authenticated;
revoke all on function public.core_proprietaire_ressource(text, text) from public, anon, authenticated;

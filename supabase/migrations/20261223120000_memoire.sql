-- Nido Mémoire : les notes de chacun, chiffrées sur l'appareil. Une base par personne, et une base commune.
-- Le serveur ne reçoit que du chiffré : ni titre, ni texte, ni étiquette. La clé reste sur les appareils
-- (voir apps/memoire/README.md). Tout demande la double authentification (aal2).
--
-- Ce fichier ne dépend que de auth.users, auth.uid(), auth.jwt() et des rôles anon et authenticated : il s'installe tel
-- quel sur Supabase ou sur le serveur de la maison (apps/memoire/serveur). La vignette du portail est dans un fichier à part.

-- 1. Bases personnelles -----------------------------------------------------------------------------
create table if not exists public.memoire_coffres (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sel_prf    text not null check (sel_prf ~ '^[A-Za-z0-9+/]{43}=$'),
  -- La clé du coffre, elle-même chiffrée : une enveloppe par clé d'accès, une pour le code de secours.
  enveloppes jsonb not null check (jsonb_typeof(enveloppes) = 'array' and jsonb_array_length(enveloppes) between 1 and 20
                                   and pg_column_size(enveloppes) < 50000),
  revision   int not null default 1
);

create table if not exists public.memoire_blocs (
  id       uuid primary key,
  -- Effacer le coffre efface ses blocs : sans clé, ils ne serviraient plus à rien.
  user_id  uuid not null default auth.uid() references public.memoire_coffres (user_id) on delete cascade,
  revision int not null default 1,
  donnees  text not null check (char_length(donnees) <= 400000 and donnees ~ '^[A-Za-z0-9+/]+={0,2}$')
);
create index if not exists memoire_blocs_user on public.memoire_blocs (user_id, id);

alter table public.memoire_coffres enable row level security;
alter table public.memoire_blocs enable row level security;

drop policy if exists "coffre a soi" on public.memoire_coffres;
create policy "coffre a soi" on public.memoire_coffres for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2');
drop policy if exists "blocs a soi" on public.memoire_blocs;
create policy "blocs a soi" on public.memoire_blocs for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2');

revoke all on public.memoire_coffres, public.memoire_blocs from anon, authenticated;
grant select, insert, update, delete on public.memoire_coffres to authenticated;
-- Un bloc ne se supprime pas : effacer une note remplace son contenu par du vide. Un bloc qui manque veut donc toujours
-- dire que le serveur l'a perdu (panne, vieille sauvegarde), et les appareils le lui renvoient.
grant select, insert, update on public.memoire_blocs to authenticated;

-- La révision avance d'un cran à chaque écriture : deux appareils ne peuvent pas s'écraser l'un l'autre.
create or replace function public.memoire_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then raise exception 'la première révision est 1'; end if;
  else
    if new.user_id <> old.user_id then raise exception 'le propriétaire ne change pas'; end if;
    if new.revision <> old.revision + 1 then raise exception 'révision périmée'; end if;
  end if;
  return new;
end $$;
revoke all on function public.memoire_avant() from public, anon, authenticated;
drop trigger if exists memoire_coffres_avant on public.memoire_coffres;
create trigger memoire_coffres_avant before insert or update on public.memoire_coffres
  for each row execute function public.memoire_avant();
drop trigger if exists memoire_blocs_avant on public.memoire_blocs;
create trigger memoire_blocs_avant before insert or update on public.memoire_blocs
  for each row execute function public.memoire_avant();

-- Garde-fou de place, pour une base personnelle comme pour une base commune : 5000 notes et 30 Mo.
-- Notes et base sont lues sans RLS (security definer) : le compte est juste, quel que soit l'appelant.
create or replace function public.memoire_verifier_place(p_nombre bigint, p_octets bigint) returns void
  language plpgsql immutable set search_path = '' as $$
begin
  if p_nombre > 5000 then raise exception 'base pleine (5000 notes)'; end if;
  if p_octets > 30000000 then raise exception 'base pleine (30 Mo)'; end if;
end $$;
revoke all on function public.memoire_verifier_place(bigint, bigint) from public, anon, authenticated;

create or replace function public.memoire_blocs_place() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.memoire_verifier_place(count(*), sum(octet_length(donnees))) from public.memoire_blocs where user_id = new.user_id;
  return null;
end $$;
revoke all on function public.memoire_blocs_place() from public, anon, authenticated;
drop trigger if exists memoire_blocs_place on public.memoire_blocs;
create trigger memoire_blocs_place after insert or update on public.memoire_blocs
  for each row execute function public.memoire_blocs_place();

-- 2. Bases communes ---------------------------------------------------------------------------------
-- Leurs notes sont chiffrées par une clé que seuls les membres ont, chacun dans sa propre base. On n'entre qu'avec un
-- code d'invitation donné de la main à la main : le serveur n'en garde qu'une empreinte, et la clé enfermée par ce code.

create table if not exists public.memoire_communs (
  id      uuid primary key,
  cree_le timestamptz not null default now()
);

create table if not exists public.memoire_communs_membres (
  commun_id uuid not null references public.memoire_communs (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  primary key (commun_id, user_id)
);
create index if not exists memoire_communs_membres_user on public.memoire_communs_membres (user_id);

create table if not exists public.memoire_communs_blocs (
  id        uuid primary key,
  commun_id uuid not null references public.memoire_communs (id) on delete cascade,
  revision  int not null default 1,
  donnees   text not null check (char_length(donnees) <= 400000 and donnees ~ '^[A-Za-z0-9+/]+={0,2}$')
);
create index if not exists memoire_communs_blocs_commun on public.memoire_communs_blocs (commun_id, id);

-- Une invitation à la fois, valable 24 heures.
create table if not exists public.memoire_communs_invitations (
  commun_id uuid primary key references public.memoire_communs (id) on delete cascade,
  empreinte text not null unique check (empreinte ~ '^[0-9a-f]{64}$'),
  enveloppe jsonb not null check (jsonb_typeof(enveloppe) = 'object' and pg_column_size(enveloppe) < 2000),
  expire_le timestamptz not null
);

alter table public.memoire_communs enable row level security;
alter table public.memoire_communs_membres enable row level security;
alter table public.memoire_communs_blocs enable row level security;
alter table public.memoire_communs_invitations enable row level security;
revoke all on public.memoire_communs, public.memoire_communs_membres, public.memoire_communs_blocs,
  public.memoire_communs_invitations from public, anon, authenticated;

-- Membre, ET connecté avec la double authentification.
create or replace function public.memoire_commun_membre(p_commun uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.memoire_communs_membres m where m.commun_id = p_commun and m.user_id = auth.uid());
$$;

-- Les membres et les blocs se lisent directement ; communs et invitations, seulement par les fonctions plus bas.
drop policy if exists "membres du commun" on public.memoire_communs_membres;
create policy "membres du commun" on public.memoire_communs_membres for select to authenticated
  using (public.memoire_commun_membre(commun_id));
grant select on public.memoire_communs_membres to authenticated;

drop policy if exists "blocs du commun" on public.memoire_communs_blocs;
create policy "blocs du commun" on public.memoire_communs_blocs for all to authenticated
  using (public.memoire_commun_membre(commun_id)) with check (public.memoire_commun_membre(commun_id));
grant select, insert, update on public.memoire_communs_blocs to authenticated;

-- Mêmes règles que les blocs personnels : révision suivante, propriétaire fixe, même place.
create or replace function public.memoire_communs_blocs_avant() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then raise exception 'la première révision est 1'; end if;
  else
    if new.id <> old.id or new.commun_id <> old.commun_id then raise exception 'un bloc ne change pas de coffre'; end if;
    if new.revision <> old.revision + 1 then raise exception 'révision périmée'; end if;
  end if;
  return new;
end $$;
drop trigger if exists memoire_communs_blocs_avant on public.memoire_communs_blocs;
create trigger memoire_communs_blocs_avant before insert or update on public.memoire_communs_blocs
  for each row execute function public.memoire_communs_blocs_avant();
create or replace function public.memoire_communs_blocs_place() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.memoire_verifier_place(count(*), sum(octet_length(donnees))) from public.memoire_communs_blocs where commun_id = new.commun_id;
  return null;
end $$;
drop trigger if exists memoire_communs_blocs_place on public.memoire_communs_blocs;
create trigger memoire_communs_blocs_place after insert or update on public.memoire_communs_blocs
  for each row execute function public.memoire_communs_blocs_place();

-- Plus aucun membre (départ, compte supprimé) : plus personne n'a la clé, le coffre s'efface.
create or replace function public.memoire_communs_vide() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.memoire_communs c where c.id = old.commun_id
    and not exists (select 1 from public.memoire_communs_membres m where m.commun_id = c.id);
  return null;
end $$;
drop trigger if exists memoire_communs_vide on public.memoire_communs_membres;
create trigger memoire_communs_vide after delete on public.memoire_communs_membres
  for each row execute function public.memoire_communs_vide();

create or replace function public.memoire_commun_creer(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Une création à la fois par personne : sans ce verrou, deux demandes simultanées passeraient le plafond.
  perform pg_advisory_xact_lock(hashtextextended('memoire_commun:' || auth.uid()::text, 0));
  if (select count(*) from public.memoire_communs_membres where user_id = auth.uid()) >= 3 then
    raise exception 'trois bases communes au plus';
  end if;
  insert into public.memoire_communs (id) values (p_commun);
  insert into public.memoire_communs_membres (commun_id, user_id) values (p_commun, auth.uid());
end $$;

-- p_empreinte : SHA-256 de la preuve tirée du code. p_enveloppe : la clé du coffre, enfermée par ce même code.
create or replace function public.memoire_commun_inviter(p_commun uuid, p_empreinte text, p_enveloppe jsonb) returns timestamptz
  language plpgsql security definer set search_path = '' as $$
declare fin timestamptz := now() + interval '24 hours';
begin
  if not public.memoire_commun_membre(p_commun) then raise exception 'base commune introuvable'; end if;
  if (select count(*) from public.memoire_communs_membres where commun_id = p_commun) >= 4 then
    raise exception 'quatre personnes au plus';
  end if;
  insert into public.memoire_communs_invitations (commun_id, empreinte, enveloppe, expire_le)
    values (p_commun, p_empreinte, p_enveloppe, fin)
    on conflict (commun_id) do update set empreinte = excluded.empreinte, enveloppe = excluded.enveloppe, expire_le = excluded.expire_le;
  return fin;
end $$;

create or replace function public.memoire_commun_annuler(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.memoire_commun_membre(p_commun) then raise exception 'base commune introuvable'; end if;
  delete from public.memoire_communs_invitations where commun_id = p_commun;
end $$;

-- Lit l'invitation sans la consommer : l'appli range d'abord la clé dans le coffre de la personne, puis rejoint.
create or replace function public.memoire_commun_invitation(p_preuve text) returns table (commun_id uuid, enveloppe jsonb)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  return query select i.commun_id, i.enveloppe from public.memoire_communs_invitations i
    where i.empreinte = encode(sha256(convert_to(p_preuve, 'UTF8')), 'hex') and i.expire_le > now();
end $$;

create or replace function public.memoire_commun_rejoindre(p_preuve text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Effacer et lire en une fois : le code ne sert qu'à une personne, même si deux l'envoient ensemble.
  delete from public.memoire_communs_invitations i
    where i.empreinte = encode(sha256(convert_to(p_preuve, 'UTF8')), 'hex') and i.expire_le > now()
    returning i.commun_id into c;
  if c is null then raise exception 'invitation inconnue ou expirée'; end if;
  insert into public.memoire_communs_membres (commun_id, user_id) values (c, auth.uid()) on conflict do nothing;
  return c;
end $$;

create or replace function public.memoire_commun_quitter(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Une invitation en cours a pu être créée par la personne qui part : elle ne doit pas lui permettre de revenir.
  if public.memoire_commun_membre(p_commun) then
    delete from public.memoire_communs_invitations where commun_id = p_commun;
  end if;
  delete from public.memoire_communs_membres where commun_id = p_commun and user_id = auth.uid();
end $$;

revoke all on function public.memoire_commun_membre(uuid), public.memoire_communs_blocs_avant(), public.memoire_communs_blocs_place(), public.memoire_communs_vide(),
  public.memoire_commun_creer(uuid), public.memoire_commun_inviter(uuid, text, jsonb), public.memoire_commun_annuler(uuid),
  public.memoire_commun_invitation(text), public.memoire_commun_rejoindre(text), public.memoire_commun_quitter(uuid)
  from public, anon, authenticated;
grant execute on function public.memoire_commun_membre(uuid), public.memoire_commun_creer(uuid),
  public.memoire_commun_inviter(uuid, text, jsonb), public.memoire_commun_annuler(uuid), public.memoire_commun_invitation(text),
  public.memoire_commun_rejoindre(text), public.memoire_commun_quitter(uuid) to authenticated;

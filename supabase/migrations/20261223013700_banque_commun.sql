-- Nido Banque : coffre commun, pour un compte joint. Ses blocs sont chiffrés par une clé que seuls ses membres ont,
-- chacun dans son propre coffre (voir apps/banque/README.md). Le serveur ne voit que du chiffré, comme pour les autres.
-- Tout passe par la double authentification (aal2). On n'entre qu'avec un code d'invitation, donné de la main à la main :
-- le serveur n'en garde qu'une empreinte, et la clé enfermée par ce code.

create table if not exists public.banque_communs (
  id      uuid primary key,
  cree_le timestamptz not null default now()
);

create table if not exists public.banque_communs_membres (
  commun_id uuid not null references public.banque_communs (id) on delete cascade,
  user_id   uuid not null references auth.users (id) on delete cascade,
  primary key (commun_id, user_id)
);
create index if not exists banque_communs_membres_user on public.banque_communs_membres (user_id);

create table if not exists public.banque_communs_blocs (
  id        uuid primary key,
  commun_id uuid not null references public.banque_communs (id) on delete cascade,
  revision  int not null default 1,
  donnees   text not null check (char_length(donnees) <= 4000000 and donnees ~ '^[A-Za-z0-9+/]+={0,2}$')
);
create index if not exists banque_communs_blocs_commun on public.banque_communs_blocs (commun_id, id);

-- Une invitation à la fois, valable 24 heures.
create table if not exists public.banque_communs_invitations (
  commun_id uuid primary key references public.banque_communs (id) on delete cascade,
  empreinte text not null unique check (empreinte ~ '^[0-9a-f]{64}$'),
  enveloppe jsonb not null check (jsonb_typeof(enveloppe) = 'object' and pg_column_size(enveloppe) < 2000),
  expire_le timestamptz not null
);

alter table public.banque_communs enable row level security;
alter table public.banque_communs_membres enable row level security;
alter table public.banque_communs_blocs enable row level security;
alter table public.banque_communs_invitations enable row level security;
revoke all on public.banque_communs, public.banque_communs_membres, public.banque_communs_blocs,
  public.banque_communs_invitations from public, anon, authenticated;

-- Membre, ET connecté avec la double authentification.
create or replace function public.banque_commun_membre(p_commun uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
     and exists (select 1 from public.banque_communs_membres m where m.commun_id = p_commun and m.user_id = auth.uid());
$$;

-- Les membres et les blocs se lisent directement ; communs et invitations, seulement par les fonctions plus bas.
drop policy if exists "membres du commun" on public.banque_communs_membres;
create policy "membres du commun" on public.banque_communs_membres for select to authenticated
  using (public.banque_commun_membre(commun_id));
grant select on public.banque_communs_membres to authenticated;

drop policy if exists "blocs du commun" on public.banque_communs_blocs;
create policy "blocs du commun" on public.banque_communs_blocs for all to authenticated
  using (public.banque_commun_membre(commun_id)) with check (public.banque_commun_membre(commun_id));
grant select, insert, update, delete on public.banque_communs_blocs to authenticated;

-- Mêmes règles que les blocs personnels : révision suivante, propriétaire fixe, 1000 blocs au plus.
create or replace function public.banque_communs_blocs_avant() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then raise exception 'la première révision est 1'; end if;
    if (select count(*) from public.banque_communs_blocs where commun_id = new.commun_id) >= 1000 then
      raise exception 'coffre plein (1000 blocs)';
    end if;
  else
    if new.id <> old.id or new.commun_id <> old.commun_id then raise exception 'un bloc ne change pas de coffre'; end if;
    if new.revision <> old.revision + 1 then raise exception 'révision périmée'; end if;
  end if;
  return new;
end $$;
drop trigger if exists banque_communs_blocs_avant on public.banque_communs_blocs;
create trigger banque_communs_blocs_avant before insert or update on public.banque_communs_blocs
  for each row execute function public.banque_communs_blocs_avant();

-- Plus aucun membre (départ, compte supprimé) : plus personne n'a la clé, le coffre s'efface.
create or replace function public.banque_communs_vide() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.banque_communs c where c.id = old.commun_id
    and not exists (select 1 from public.banque_communs_membres m where m.commun_id = c.id);
  return null;
end $$;
drop trigger if exists banque_communs_vide on public.banque_communs_membres;
create trigger banque_communs_vide after delete on public.banque_communs_membres
  for each row execute function public.banque_communs_vide();

create or replace function public.banque_commun_creer(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Une création à la fois par personne : sans ce verrou, deux demandes simultanées passeraient le plafond.
  perform pg_advisory_xact_lock(hashtextextended('banque_commun:' || auth.uid()::text, 0));
  if (select count(*) from public.banque_communs_membres where user_id = auth.uid()) >= 3 then
    raise exception 'trois coffres communs au plus';
  end if;
  insert into public.banque_communs (id) values (p_commun);
  insert into public.banque_communs_membres (commun_id, user_id) values (p_commun, auth.uid());
end $$;

-- p_empreinte : SHA-256 de la preuve tirée du code. p_enveloppe : la clé du coffre, enfermée par ce même code.
create or replace function public.banque_commun_inviter(p_commun uuid, p_empreinte text, p_enveloppe jsonb) returns timestamptz
  language plpgsql security definer set search_path = '' as $$
declare fin timestamptz := now() + interval '24 hours';
begin
  if not public.banque_commun_membre(p_commun) then raise exception 'coffre commun introuvable'; end if;
  if (select count(*) from public.banque_communs_membres where commun_id = p_commun) >= 4 then
    raise exception 'quatre personnes au plus';
  end if;
  insert into public.banque_communs_invitations (commun_id, empreinte, enveloppe, expire_le)
    values (p_commun, p_empreinte, p_enveloppe, fin)
    on conflict (commun_id) do update set empreinte = excluded.empreinte, enveloppe = excluded.enveloppe, expire_le = excluded.expire_le;
  return fin;
end $$;

create or replace function public.banque_commun_annuler(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.banque_commun_membre(p_commun) then raise exception 'coffre commun introuvable'; end if;
  delete from public.banque_communs_invitations where commun_id = p_commun;
end $$;

-- Lit l'invitation sans la consommer : l'appli range d'abord la clé dans le coffre de la personne, puis rejoint.
create or replace function public.banque_commun_invitation(p_preuve text) returns table (commun_id uuid, enveloppe jsonb)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  return query select i.commun_id, i.enveloppe from public.banque_communs_invitations i
    where i.empreinte = encode(sha256(convert_to(p_preuve, 'UTF8')), 'hex') and i.expire_le > now();
end $$;

create or replace function public.banque_commun_rejoindre(p_preuve text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Effacer et lire en une fois : le code ne sert qu'à une personne, même si deux l'envoient ensemble.
  delete from public.banque_communs_invitations i
    where i.empreinte = encode(sha256(convert_to(p_preuve, 'UTF8')), 'hex') and i.expire_le > now()
    returning i.commun_id into c;
  if c is null then raise exception 'invitation inconnue ou expirée'; end if;
  insert into public.banque_communs_membres (commun_id, user_id) values (c, auth.uid()) on conflict do nothing;
  return c;
end $$;

create or replace function public.banque_commun_quitter(p_commun uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then raise exception 'double authentification nécessaire'; end if;
  -- Une invitation en cours a pu être créée par la personne qui part : elle ne doit pas lui permettre de revenir.
  if public.banque_commun_membre(p_commun) then
    delete from public.banque_communs_invitations where commun_id = p_commun;
  end if;
  delete from public.banque_communs_membres where commun_id = p_commun and user_id = auth.uid();
end $$;

revoke all on function public.banque_commun_membre(uuid), public.banque_communs_blocs_avant(), public.banque_communs_vide(),
  public.banque_commun_creer(uuid), public.banque_commun_inviter(uuid, text, jsonb), public.banque_commun_annuler(uuid),
  public.banque_commun_invitation(text), public.banque_commun_rejoindre(text), public.banque_commun_quitter(uuid)
  from public, anon, authenticated;
grant execute on function public.banque_commun_membre(uuid), public.banque_commun_creer(uuid),
  public.banque_commun_inviter(uuid, text, jsonb), public.banque_commun_annuler(uuid), public.banque_commun_invitation(text),
  public.banque_commun_rejoindre(text), public.banque_commun_quitter(uuid) to authenticated;

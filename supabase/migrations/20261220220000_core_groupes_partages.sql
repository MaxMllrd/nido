-- Nido Core, étape 3 : groupes, invitations, partages, journal de sécurité, export et suppression de compte.
-- Tables préfixées core_ dans public (pas de schéma à exposer dans l'API).
-- Règles :
--   * être dans un groupe ne partage RIEN tout seul : seule une ligne de core_partages le fait ;
--   * tout changement passe par des fonctions qui vérifient les droits et écrivent au journal ;
--   * aucune donnée existante n'est touchée.

-- 1. Groupes et membres -------------------------------------------------------------------------
create table public.core_groupes (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (length(trim(nom)) between 1 and 80),
  type text not null default 'autre' check (type in ('couple', 'famille', 'amis', 'motards', 'projet', 'autre')),
  cree_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now()
);

create table public.core_membres (
  groupe_id uuid not null references public.core_groupes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'membre' check (role in ('proprietaire', 'admin', 'membre', 'lecteur')),
  ajoute_le timestamptz not null default now(),
  primary key (groupe_id, user_id)
);
create index core_membres_user on public.core_membres (user_id);

create table public.core_invitations (
  id uuid primary key default gen_random_uuid(),
  groupe_id uuid not null references public.core_groupes (id) on delete cascade,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+$'),
  role text not null default 'membre' check (role in ('admin', 'membre', 'lecteur')),
  invite_par uuid references auth.users (id) on delete set null,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'acceptee', 'refusee', 'annulee')),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null default now() + interval '14 days',
  repondu_le timestamptz
);
create index core_invitations_email on public.core_invitations (lower(email)) where statut = 'en_attente';
create unique index core_invitations_unique on public.core_invitations (groupe_id, lower(email)) where statut = 'en_attente';

-- 2. Partages : une ressource précise, à un utilisateur OU à un groupe, avec un droit précis ------
create table public.core_partages (
  id uuid primary key default gen_random_uuid(),
  ressource_type text not null check (ressource_type ~ '^[a-z][a-z0-9_]{1,40}$'),  -- ex. diay_projet, sorties_liste
  ressource_id text not null check (length(ressource_id) between 1 and 200),
  proprietaire uuid not null references auth.users (id) on delete cascade,
  groupe_id uuid references public.core_groupes (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  droit text not null default 'lecture' check (droit in ('lecture', 'ecriture')),
  cree_le timestamptz not null default now(),
  expire_le timestamptz,
  check ((groupe_id is null) <> (user_id is null)),
  check (user_id is distinct from proprietaire)
);
create unique index core_partages_unique on public.core_partages
  (ressource_type, ressource_id, coalesce(groupe_id, '00000000-0000-0000-0000-000000000000'), coalesce(user_id, '00000000-0000-0000-0000-000000000000'));
create index core_partages_user on public.core_partages (user_id) where user_id is not null;
create index core_partages_groupe on public.core_partages (groupe_id) where groupe_id is not null;
create index core_partages_proprio on public.core_partages (proprietaire);

-- 3. Journal de sécurité (actions de l'utilisateur sur son compte et ses partages) ---------------
create table public.core_journal (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  action text not null,
  ressource_type text,
  ressource_id text,
  details jsonb not null default '{}'::jsonb,
  cree_le timestamptz not null default now()
);
create index core_journal_user on public.core_journal (user_id, cree_le desc);

alter table public.core_groupes enable row level security;
alter table public.core_membres enable row level security;
alter table public.core_invitations enable row level security;
alter table public.core_partages enable row level security;
alter table public.core_journal enable row level security;

-- Lecture seule par l'API : toute écriture passe par les fonctions ci-dessous.
revoke insert, update, delete, truncate on public.core_groupes, public.core_membres, public.core_invitations,
  public.core_partages, public.core_journal from anon, authenticated;
revoke all on public.core_groupes, public.core_membres, public.core_invitations, public.core_partages, public.core_journal from anon;
grant select on public.core_groupes, public.core_membres, public.core_invitations, public.core_partages, public.core_journal to authenticated;

-- 4. Fonctions de droits (utilisées par les policies de tous les modules) -------------------------
create or replace function public.core_role(p_groupe uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select role from public.core_membres where groupe_id = p_groupe and user_id = (select auth.uid())
$$;

create or replace function public.core_est_membre(p_groupe uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.core_membres where groupe_id = p_groupe and user_id = (select auth.uid()))
$$;

create or replace function public.core_gere_groupe(p_groupe uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select coalesce(public.core_role(p_groupe) in ('proprietaire', 'admin'), false)
$$;

-- L'appelant peut-il lire (ou écrire) cette ressource ? Propriétaire, partage direct,
-- ou partage à un groupe dont il est membre (un « lecteur » de groupe n'écrit jamais).
create or replace function public.core_peut(p_type text, p_id text, p_proprietaire uuid, p_droit text default 'lecture')
  returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    p_proprietaire = (select auth.uid())
    or exists (
      select 1 from public.core_partages s
      left join public.core_membres m on m.groupe_id = s.groupe_id and m.user_id = (select auth.uid())
      where s.ressource_type = p_type and s.ressource_id = p_id and s.proprietaire = p_proprietaire
        and (s.expire_le is null or s.expire_le > now())
        and (s.user_id = (select auth.uid()) or m.user_id is not null)
        and (p_droit = 'lecture' or (s.droit = 'ecriture' and coalesce(m.role, 'membre') <> 'lecteur'))
    ))
$$;

-- Deux personnes sont-elles dans un même groupe ? (pour afficher un prénom, un classement…)
create or replace function public.core_meme_groupe(p_autre uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select p_autre = (select auth.uid()) or exists (
    select 1 from public.core_membres a join public.core_membres b on b.groupe_id = a.groupe_id
    where a.user_id = (select auth.uid()) and b.user_id = p_autre)
$$;

create or replace function public.core_journaliser(p_action text, p_type text default null, p_id text default null, p_details jsonb default '{}')
  returns void language sql security definer set search_path = '' as $$
  insert into public.core_journal (user_id, action, ressource_type, ressource_id, details)
  values ((select auth.uid()), left(p_action, 60), left(p_type, 60), left(p_id, 200), coalesce(p_details, '{}'))
$$;

-- 5. Policies de lecture -------------------------------------------------------------------------
create policy "groupes de mes groupes" on public.core_groupes for select to authenticated
  using ((select public.core_est_membre(id)));
create policy "membres de mes groupes" on public.core_membres for select to authenticated
  using ((select public.core_est_membre(groupe_id)));
create policy "invitations reçues ou gérées" on public.core_invitations for select to authenticated
  using (lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', '')) or (select public.core_gere_groupe(groupe_id)));
create policy "partages faits ou reçus" on public.core_partages for select to authenticated
  using (proprietaire = (select auth.uid()) or user_id = (select auth.uid())
         or (groupe_id is not null and (select public.core_est_membre(groupe_id))));
create policy "mon journal" on public.core_journal for select to authenticated
  using (user_id = (select auth.uid()));

-- 6. Actions sur les groupes ---------------------------------------------------------------------
create or replace function public.core_creer_groupe(p_nom text, p_type text default 'autre') returns uuid
  language plpgsql security definer set search_path = '' as $$
declare gid uuid; moi uuid := auth.uid();
begin
  if moi is null then raise exception 'non connecté'; end if;
  if (select count(*) from public.core_membres where user_id = moi and role = 'proprietaire') >= 20 then
    raise exception 'limite de 20 groupes atteinte';
  end if;
  insert into public.core_groupes (nom, type, cree_par) values (trim(p_nom), coalesce(p_type, 'autre'), moi) returning id into gid;
  insert into public.core_membres (groupe_id, user_id, role) values (gid, moi, 'proprietaire');
  perform public.core_journaliser('groupe_cree', 'groupe', gid::text, jsonb_build_object('nom', p_nom));
  return gid;
end $$;

create or replace function public.core_renommer_groupe(p_groupe uuid, p_nom text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.core_gere_groupe(p_groupe) then raise exception 'réservé aux responsables du groupe'; end if;
  update public.core_groupes set nom = trim(p_nom) where id = p_groupe;
end $$;

create or replace function public.core_inviter(p_groupe uuid, p_email text, p_role text default 'membre') returns uuid
  language plpgsql security definer set search_path = '' as $$
declare iid uuid; mail text := lower(trim(p_email));
begin
  if not public.core_gere_groupe(p_groupe) then raise exception 'réservé aux responsables du groupe'; end if;
  if p_role not in ('admin', 'membre', 'lecteur') then raise exception 'rôle invalide'; end if;
  if p_role = 'admin' and public.core_role(p_groupe) <> 'proprietaire' then raise exception 'seul le propriétaire nomme des admins'; end if;
  if exists (select 1 from public.core_membres m join auth.users u on u.id = m.user_id where m.groupe_id = p_groupe and lower(u.email) = mail) then
    raise exception 'déjà membre du groupe';
  end if;
  if (select count(*) from public.core_invitations where invite_par = auth.uid() and cree_le > now() - interval '1 day') >= 30 then
    raise exception 'trop d''invitations aujourd''hui';
  end if;
  update public.core_invitations set statut = 'annulee', repondu_le = now()
   where groupe_id = p_groupe and lower(email) = mail and statut = 'en_attente';
  insert into public.core_invitations (groupe_id, email, role, invite_par) values (p_groupe, mail, p_role, auth.uid()) returning id into iid;
  perform public.core_journaliser('invitation_envoyee', 'groupe', p_groupe::text, jsonb_build_object('role', p_role));
  return iid;
end $$;

create or replace function public.core_annuler_invitation(p_invitation uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare g uuid;
begin
  select groupe_id into g from public.core_invitations where id = p_invitation and statut = 'en_attente';
  if g is null or not public.core_gere_groupe(g) then raise exception 'invitation introuvable'; end if;
  update public.core_invitations set statut = 'annulee', repondu_le = now() where id = p_invitation;
end $$;

create or replace function public.core_repondre_invitation(p_invitation uuid, p_accepter boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare i public.core_invitations; moi uuid := auth.uid(); mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  select * into i from public.core_invitations where id = p_invitation and statut = 'en_attente' and expire_le > now();
  if i.id is null or lower(i.email) <> mail or mail = '' then raise exception 'invitation introuvable ou expirée'; end if;
  update public.core_invitations set statut = case when p_accepter then 'acceptee' else 'refusee' end, repondu_le = now() where id = i.id;
  if p_accepter then
    insert into public.core_membres (groupe_id, user_id, role) values (i.groupe_id, moi, i.role) on conflict do nothing;
  end if;
  perform public.core_journaliser(case when p_accepter then 'invitation_acceptee' else 'invitation_refusee' end, 'groupe', i.groupe_id::text);
end $$;

create or replace function public.core_changer_role(p_groupe uuid, p_user uuid, p_role text) returns void
  language plpgsql security definer set search_path = '' as $$
declare actuel text;
begin
  if public.core_role(p_groupe) is distinct from 'proprietaire' then raise exception 'réservé au propriétaire du groupe'; end if;
  if p_role not in ('proprietaire', 'admin', 'membre', 'lecteur') then raise exception 'rôle invalide'; end if;
  select role into actuel from public.core_membres where groupe_id = p_groupe and user_id = p_user;
  if actuel is null then raise exception 'pas membre du groupe'; end if;
  if p_role = 'proprietaire' then  -- transfert : l'ancien propriétaire devient admin
    update public.core_membres set role = 'admin' where groupe_id = p_groupe and user_id = auth.uid();
  elsif p_user = auth.uid() then
    raise exception 'transfère d''abord la propriété du groupe';
  end if;
  update public.core_membres set role = p_role where groupe_id = p_groupe and user_id = p_user;
  perform public.core_journaliser('role_change', 'groupe', p_groupe::text, jsonb_build_object('membre', p_user, 'role', p_role));
end $$;

-- Retirer un membre (responsable) ou quitter le groupe (soi-même). Ses partages au groupe tombent.
create or replace function public.core_retirer_membre(p_groupe uuid, p_user uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare r_cible text; r_moi text := public.core_role(p_groupe);
begin
  select role into r_cible from public.core_membres where groupe_id = p_groupe and user_id = p_user;
  if r_cible is null then raise exception 'pas membre du groupe'; end if;
  if p_user <> auth.uid() then
    if r_moi not in ('proprietaire', 'admin') or r_cible = 'proprietaire' or (r_cible = 'admin' and r_moi <> 'proprietaire') then
      raise exception 'droits insuffisants';
    end if;
  elsif r_cible = 'proprietaire' then
    raise exception 'transfère la propriété ou supprime le groupe avant de le quitter';
  end if;
  delete from public.core_membres where groupe_id = p_groupe and user_id = p_user;
  delete from public.core_partages where groupe_id = p_groupe and proprietaire = p_user;
  perform public.core_journaliser(case when p_user = auth.uid() then 'groupe_quitte' else 'membre_retire' end, 'groupe', p_groupe::text,
    jsonb_build_object('membre', p_user));
end $$;

create or replace function public.core_supprimer_groupe(p_groupe uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if public.core_role(p_groupe) is distinct from 'proprietaire' then raise exception 'réservé au propriétaire du groupe'; end if;
  perform public.core_journaliser('groupe_supprime', 'groupe', p_groupe::text);
  delete from public.core_groupes where id = p_groupe;  -- membres, invitations et partages suivent (cascade)
end $$;

-- Prénom, surnom et avatar des membres de mes groupes (rien d'autre : ni e-mail, ni réglages).
create or replace function public.core_membres_du_groupe(p_groupe uuid)
  returns table (user_id uuid, nom text, avatar text, role text, ajoute_le timestamptz)
  language sql stable security definer set search_path = '' as $$
  select m.user_id,
         coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Membre'),
         p.avatar, m.role, m.ajoute_le
  from public.core_membres m left join public.portail_profiles p on p.user_id = m.user_id
  where m.groupe_id = p_groupe and public.core_est_membre(p_groupe)
  order by m.ajoute_le
$$;

-- 7. Partages ------------------------------------------------------------------------------------
-- Le module qui appelle vérifie que la ressource existe ; ici on garantit que seul son
-- propriétaire (l'appelant) peut la partager, et seulement à un groupe dont il est membre.
-- Qui possède une ressource ? Chaque type partageable est déclaré ici (une branche par type,
-- ajoutée par la migration du module). Un type inconnu ne peut pas être partagé.
create or replace function public.core_proprietaire_ressource(p_type text, p_id text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  case p_type
    when 'diay_projet' then return (select user_id from diay.projects where id = p_id);
    else return null;
  end case;
end $$;

create or replace function public.core_partager(p_type text, p_id text, p_groupe uuid default null, p_user uuid default null,
  p_droit text default 'lecture', p_jours int default null) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare sid uuid; moi uuid := auth.uid();
begin
  if moi is null then raise exception 'non connecté'; end if;
  if (p_groupe is null) = (p_user is null) then raise exception 'partager avec un groupe OU une personne'; end if;
  if p_groupe is not null and not public.core_est_membre(p_groupe) then raise exception 'tu n''es pas membre de ce groupe'; end if;
  if p_user is not null and not public.core_meme_groupe(p_user) then raise exception 'cette personne n''est dans aucun de tes groupes'; end if;
  if public.core_proprietaire_ressource(p_type, p_id) is distinct from moi then raise exception 'ressource introuvable ou pas à toi'; end if;
  insert into public.core_partages (ressource_type, ressource_id, proprietaire, groupe_id, user_id, droit, expire_le)
  values (p_type, p_id, moi, p_groupe, p_user, coalesce(p_droit, 'lecture'),
          case when p_jours is null then null else now() + make_interval(days => greatest(1, p_jours)) end)
  on conflict (ressource_type, ressource_id, coalesce(groupe_id, '00000000-0000-0000-0000-000000000000'), coalesce(user_id, '00000000-0000-0000-0000-000000000000'))
  do update set droit = excluded.droit, expire_le = excluded.expire_le
  returning id into sid;
  if (select proprietaire from public.core_partages where id = sid) <> moi then raise exception 'ressource partagée par quelqu''un d''autre'; end if;
  perform public.core_journaliser('partage', p_type, p_id, jsonb_build_object('groupe', p_groupe, 'personne', p_user, 'droit', p_droit));
  return sid;
end $$;

create or replace function public.core_revoquer_partage(p_partage uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare s public.core_partages;
begin
  delete from public.core_partages where id = p_partage and proprietaire = auth.uid() returning * into s;
  if s.id is null then raise exception 'partage introuvable'; end if;
  perform public.core_journaliser('partage_revoque', s.ressource_type, s.ressource_id, jsonb_build_object('groupe', s.groupe_id, 'personne', s.user_id));
end $$;

-- 8. Confidentialité : export de toutes mes données, suppression de mon compte ----------------------
create or replace function public.core_exporter_mes_donnees() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); res jsonb := '{}'::jsonb; t record; lignes jsonb;
begin
  if moi is null then raise exception 'non connecté'; end if;
  res := jsonb_build_object('exporte_le', now(), 'compte',
    (select jsonb_build_object('id', id, 'email', email, 'inscrit', created_at, 'derniere_connexion', last_sign_in_at) from auth.users where id = moi));
  -- Toutes les tables des applis qui ont une colonne propriétaire (user_id, proprietaire pour core_*, id pour parley_profiles).
  for t in
    select c.table_schema, c.table_name, c.column_name
    from information_schema.columns c join information_schema.tables tb using (table_schema, table_name)
    where c.table_schema in ('public', 'diay') and tb.table_type = 'BASE TABLE'
      and ((c.column_name = 'user_id') or (c.table_name = 'parley_profiles' and c.column_name = 'id') or (c.table_name like 'core\_%' and c.column_name = 'proprietaire'))
      and c.table_name not in ('portail_admins', 'portail_bans', 'portail_admin_journal', 'portail_app_blocks')
    order by 1, 2
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''secret_id''), ''[]'') from %I.%I x where %I = $1', t.table_schema, t.table_name, t.column_name)
      into lignes using moi;
    if jsonb_array_length(lignes) > 0 then res := res || jsonb_build_object(t.table_schema || '.' || t.table_name, lignes); end if;
  end loop;
  perform public.core_journaliser('export');
  return res;
end $$;

-- Suppression définitive du compte par son titulaire. Refusée s'il reste propriétaire d'un groupe
-- qui a d'autres membres (il doit transférer la propriété d'abord). Les groupes où il est seul partent avec lui.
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
  delete from public.core_groupes g where exists (select 1 from public.core_membres m where m.groupe_id = g.id and m.user_id = moi and m.role = 'proprietaire');
  -- Les clés API sont dans le coffre : on les efface aussi.
  delete from vault.secrets where id in (select secret_id from public.portail_api_keys where user_id = moi);
  delete from auth.users where id = moi;  -- tout le reste suit (on delete cascade)
end $$;

-- 9. Droits d'exécution -------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'core_role(uuid)', 'core_est_membre(uuid)', 'core_gere_groupe(uuid)', 'core_peut(text, text, uuid, text)', 'core_meme_groupe(uuid)',
    'core_creer_groupe(text, text)', 'core_renommer_groupe(uuid, text)', 'core_inviter(uuid, text, text)', 'core_annuler_invitation(uuid)',
    'core_repondre_invitation(uuid, boolean)', 'core_changer_role(uuid, uuid, text)', 'core_retirer_membre(uuid, uuid)',
    'core_supprimer_groupe(uuid)', 'core_membres_du_groupe(uuid)', 'core_partager(text, text, uuid, uuid, text, int)',
    'core_revoquer_partage(uuid)', 'core_exporter_mes_donnees()', 'core_supprimer_mon_compte(text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.core_journaliser(text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.core_proprietaire_ressource(text, text) from public, anon, authenticated;

-- Direct : invitations et membres à jour sur tous les appareils.
do $$ begin
  alter publication supabase_realtime add table public.core_membres, public.core_invitations, public.core_partages;
exception when duplicate_object then null; end $$;

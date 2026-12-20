-- portail : panel d'administration avancé.
--   * adresse IP des connexions (lue côté serveur, jamais fournie par le client)
--   * bannissements : compte (temporaire ou définitif) et adresse IP
--   * accès aux applis révocable par utilisateur
--   * annonces : fenêtre affichée aux connectés tout de suite, aux autres à la prochaine connexion
--   * journal des actions d'administration
-- Suppose supabase/sql/portail.sql et portail-admin.sql déjà appliqués.

-- 1. Adresse IP de l'appel en cours (en-têtes transmis par l'API Supabase).
create or replace function public.portail_ip_appel() returns text
  language sql stable set search_path = '' as $$
  select nullif(trim(split_part(coalesce(
    current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
    current_setting('request.headers', true)::json ->> 'x-real-ip',
    current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '')
$$;
revoke all on function public.portail_ip_appel() from public, anon, authenticated;

alter table public.portail_sessions add column if not exists ip text;

-- 2. Bannissements.
create table if not exists public.portail_bans (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  ip text,
  motif text,
  cree_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  expire_le timestamptz,             -- null = définitif
  leve_le timestamptz,               -- levée manuelle
  check (user_id is not null or ip is not null)
);
create index if not exists portail_bans_user on public.portail_bans (user_id) where leve_le is null;
create index if not exists portail_bans_ip on public.portail_bans (ip) where leve_le is null;
alter table public.portail_bans enable row level security;
-- Aucune policy : lu et écrit uniquement par les fonctions ci-dessous.

create or replace function public.portail_ban_actif(p_user uuid, p_ip text)
  returns public.portail_bans language sql stable security definer set search_path = '' as $$
  select b.* from public.portail_bans b
  where b.leve_le is null and (b.expire_le is null or b.expire_le > now())
    and ((p_user is not null and b.user_id = p_user) or (p_ip is not null and b.ip = p_ip))
  order by b.expire_le desc nulls first limit 1
$$;
revoke all on function public.portail_ban_actif(uuid, text) from public, anon, authenticated;

-- Statut de l'appelant : appelé à l'ouverture, avant la connexion (anonyme) et à chaque battement.
create or replace function public.portail_statut()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.portail_bans;
begin
  b := public.portail_ban_actif(auth.uid(), public.portail_ip_appel());
  if b.id is null then return jsonb_build_object('banni', false); end if;
  return jsonb_build_object('banni', true, 'motif', b.motif, 'jusqua', b.expire_le, 'par_ip', b.user_id is null);
end $$;
revoke all on function public.portail_statut() from public;
grant execute on function public.portail_statut() to anon, authenticated;

-- 3. Accès aux applis révoqué par l'admin.
create table if not exists public.portail_app_blocks (
  user_id uuid not null references auth.users (id) on delete cascade,
  app_id text not null references public.portail_apps (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (user_id, app_id)
);
alter table public.portail_app_blocks enable row level security;
drop policy if exists "voir ses blocages" on public.portail_app_blocks;
create policy "voir ses blocages" on public.portail_app_blocks for select to authenticated
  using ((select auth.uid()) = user_id or (select public.portail_is_admin()));
grant select on public.portail_app_blocks to authenticated;

drop policy if exists "catalogue lisible" on public.portail_apps;
create policy "catalogue lisible" on public.portail_apps for select to authenticated
  using (actif and not exists (select 1 from public.portail_app_blocks k where k.app_id = portail_apps.id and k.user_id = (select auth.uid())));

-- 4. Annonces.
create table if not exists public.portail_annonces (
  id bigint generated always as identity primary key,
  titre text not null check (length(titre) between 1 and 140),
  message text not null check (length(message) between 1 and 4000),
  niveau text not null default 'info' check (niveau in ('info', 'important', 'urgent')),
  cible uuid[],                      -- null = tout le monde
  cree_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  expire_le timestamptz,
  actif boolean not null default true
);
alter table public.portail_annonces enable row level security;
drop policy if exists "annonces pour moi" on public.portail_annonces;
create policy "annonces pour moi" on public.portail_annonces for select to authenticated
  using ((actif and (expire_le is null or expire_le > now()) and (cible is null or (select auth.uid()) = any (cible)))
         or (select public.portail_is_admin()));
grant select on public.portail_annonces to authenticated;

create table if not exists public.portail_annonces_vues (
  annonce_id bigint not null references public.portail_annonces (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vue_le timestamptz not null default now(),
  primary key (annonce_id, user_id)
);
create index if not exists portail_annonces_vues_user on public.portail_annonces_vues (user_id);
alter table public.portail_annonces_vues enable row level security;
drop policy if exists "mes lectures" on public.portail_annonces_vues;
create policy "mes lectures" on public.portail_annonces_vues for select to authenticated
  using ((select auth.uid()) = user_id or (select public.portail_is_admin()));
drop policy if exists "marquer vue" on public.portail_annonces_vues;
create policy "marquer vue" on public.portail_annonces_vues for insert to authenticated
  with check ((select auth.uid()) = user_id);
grant select, insert on public.portail_annonces_vues to authenticated;

-- 5. Journal des actions d'administration.
create table if not exists public.portail_admin_journal (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null,
  cible_user uuid,
  cible_email text,
  details jsonb not null default '{}'::jsonb,
  cree_le timestamptz not null default now()
);
create index if not exists portail_admin_journal_date on public.portail_admin_journal (cree_le desc);
alter table public.portail_admin_journal enable row level security;
drop policy if exists "journal admin" on public.portail_admin_journal;
create policy "journal admin" on public.portail_admin_journal for select to authenticated
  using ((select public.portail_is_admin()));
grant select on public.portail_admin_journal to authenticated;

create or replace function public.portail_journal(p_action text, p_user uuid, p_details jsonb default '{}')
  returns void language sql security definer set search_path = '' as $$
  insert into public.portail_admin_journal (admin_id, action, cible_user, cible_email, details)
  values (auth.uid(), p_action, p_user, (select email from auth.users where id = p_user), coalesce(p_details, '{}'))
$$;
revoke all on function public.portail_journal(text, uuid, jsonb) from public, anon, authenticated;

-- 6. Battement de présence : note l'IP, refuse les bannis et renvoie le statut.
drop function if exists public.portail_heartbeat(uuid, text, text, text);
create or replace function public.portail_heartbeat(p_session uuid, p_app text default null, p_plateforme text default null, p_appareil text default null)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ip text := public.portail_ip_appel();
  uid_session uuid;
  usage_id bigint;
  b public.portail_bans;
begin
  if uid is null or p_session is null then return jsonb_build_object('banni', false); end if;
  b := public.portail_ban_actif(uid, ip);
  if b.id is not null then
    return jsonb_build_object('banni', true, 'motif', b.motif, 'jusqua', b.expire_le, 'par_ip', b.user_id is null);
  end if;
  insert into public.portail_sessions as s (id, user_id, plateforme, appareil, app_courante, ip)
  values (p_session, uid, left(p_plateforme, 40), left(p_appareil, 120), left(p_app, 40), ip)
  on conflict (id) do update
    set last_seen_at = now(), ended_at = null, app_courante = excluded.app_courante,
        plateforme = coalesce(excluded.plateforme, s.plateforme), appareil = coalesce(excluded.appareil, s.appareil),
        ip = coalesce(excluded.ip, s.ip)
    where s.user_id = uid
  returning user_id into uid_session;
  if uid_session is not null and p_app is not null then
    select id into usage_id from public.portail_app_usage
     where session_id = p_session and app_id = p_app and fin > now() - interval '3 minutes'
     order by fin desc limit 1;
    if usage_id is null then
      insert into public.portail_app_usage (session_id, user_id, app_id) values (p_session, uid, left(p_app, 40));
    else
      update public.portail_app_usage set fin = now() where id = usage_id;
    end if;
  end if;
  return jsonb_build_object('banni', false);
end $$;
revoke all on function public.portail_heartbeat(uuid, text, text, text) from public, anon;
grant execute on function public.portail_heartbeat(uuid, text, text, text) to authenticated;

-- 7. Liste des utilisateurs pour l'admin.
create or replace function public.portail_admin_users()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return (select coalesce(jsonb_agg(x order by (x->>'inscrit') desc), '[]') from (
    select jsonb_build_object(
      'id', au.id, 'email', au.email,
      'nom', coalesce(nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), nullif(p.surnom, ''), split_part(au.email, '@', 1)),
      'surnom', p.surnom, 'avatar', p.avatar,
      'inscrit', au.created_at, 'derniere_connexion', au.last_sign_in_at, 'confirme', au.email_confirmed_at is not null,
      'admin', exists (select 1 from public.portail_admins a where a.user_id = au.id),
      'ban', (select to_jsonb(b) - 'user_id' from public.portail_bans b
              where b.user_id = au.id and b.leve_le is null and (b.expire_le is null or b.expire_le > now())
              order by b.expire_le desc nulls first limit 1),
      'en_ligne', exists (select 1 from public.portail_sessions s where s.user_id = au.id and s.ended_at is null and s.last_seen_at > now() - interval '150 seconds'),
      'dernier_signe', (select max(last_seen_at) from public.portail_sessions s where s.user_id = au.id),
      'derniere_ip', (select s.ip from public.portail_sessions s where s.user_id = au.id and s.ip is not null order by s.last_seen_at desc limit 1),
      'connexions', (select count(*) from public.portail_sessions s where s.user_id = au.id),
      'secondes', (select coalesce(sum(extract(epoch from (coalesce(s.ended_at, s.last_seen_at) - s.started_at))), 0)::int from public.portail_sessions s where s.user_id = au.id),
      'messages', (select count(*) from public.portail_suggestions m where m.user_id = au.id),
      'applis_bloquees', (select coalesce(jsonb_agg(k.app_id), '[]') from public.portail_app_blocks k where k.user_id = au.id),
      'applis_masquees', (select coalesce(jsonb_agg(ap.app_id), '[]') from public.portail_app_prefs ap where ap.user_id = au.id and ap.masquee)
    ) as x
    from auth.users au left join public.portail_profiles p on p.user_id = au.id) t);
end $$;
revoke all on function public.portail_admin_users() from public, anon;
grant execute on function public.portail_admin_users() to authenticated;

-- Détail d'un utilisateur : dernières connexions (avec IP), temps par appli.
create or replace function public.portail_admin_user(p_user uuid)
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return jsonb_build_object(
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'debut', s.started_at, 'dernier', s.last_seen_at, 'fin', s.ended_at,
                   'ip', s.ip, 'plateforme', s.plateforme, 'appareil', s.appareil,
                   'en_ligne', s.ended_at is null and s.last_seen_at > now() - interval '150 seconds',
                   'secondes', extract(epoch from (coalesce(s.ended_at, s.last_seen_at) - s.started_at))::int) order by s.last_seen_at desc), '[]')
                 from (select * from public.portail_sessions where user_id = p_user order by last_seen_at desc limit 50) s),
    'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec, 'ouvertures', n) order by sec desc), '[]') from (
                 select app_id, sum(greatest(60, extract(epoch from (fin - debut))))::int sec, count(*) n
                 from public.portail_app_usage where user_id = p_user group by app_id) t),
    'ips', (select coalesce(jsonb_agg(distinct s.ip), '[]') from public.portail_sessions s where s.user_id = p_user and s.ip is not null),
    'bans', (select coalesce(jsonb_agg(to_jsonb(b) order by b.cree_le desc), '[]') from public.portail_bans b where b.user_id = p_user)
  );
end $$;
revoke all on function public.portail_admin_user(uuid) from public, anon;
grant execute on function public.portail_admin_user(uuid) to authenticated;

-- 8. Actions sur un utilisateur.
--   suspendre {jours, motif} · bannir {motif} · reactiver · deconnecter · promouvoir · retrograder
--   bloquer_app {app_id} · debloquer_app {app_id} · supprimer
create or replace function public.portail_admin_action(p_user uuid, p_action text, p_param jsonb default '{}')
  returns void language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  jours int;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if p_user = moi and p_action in ('suspendre', 'bannir', 'retrograder', 'supprimer', 'deconnecter') then
    raise exception 'impossible sur ton propre compte';
  end if;
  case p_action
    when 'suspendre', 'bannir' then
      jours := case when p_action = 'suspendre' then greatest(1, least(coalesce((p_param->>'jours')::int, 7), 3650)) end;
      insert into public.portail_bans (user_id, motif, cree_par, expire_le)
      values (p_user, nullif(p_param->>'motif', ''), moi, case when jours is null then null else now() + make_interval(days => jours) end);
      -- Bloque aussi la connexion côté Supabase et ferme les sessions en cours.
      update auth.users set banned_until = case when jours is null then 'infinity'::timestamptz else now() + make_interval(days => jours) end where id = p_user;
      delete from auth.sessions where user_id = p_user;
      update public.portail_sessions set ended_at = now() where user_id = p_user and ended_at is null;
    when 'reactiver' then
      update public.portail_bans set leve_le = now() where user_id = p_user and leve_le is null;
      update auth.users set banned_until = null where id = p_user;
    when 'deconnecter' then
      delete from auth.sessions where user_id = p_user;
      update public.portail_sessions set ended_at = now() where user_id = p_user and ended_at is null;
    when 'promouvoir' then
      insert into public.portail_admins (user_id) values (p_user) on conflict do nothing;
    when 'retrograder' then
      delete from public.portail_admins where user_id = p_user;
    when 'bloquer_app' then
      insert into public.portail_app_blocks (user_id, app_id) values (p_user, p_param->>'app_id') on conflict do nothing;
    when 'debloquer_app' then
      delete from public.portail_app_blocks where user_id = p_user and app_id = p_param->>'app_id';
    when 'supprimer' then
      perform public.portail_journal(p_action, p_user, p_param);
      delete from auth.users where id = p_user;
      return;
    else
      raise exception 'action inconnue : %', p_action;
  end case;
  perform public.portail_journal(p_action, p_user, p_param);
end $$;
revoke all on function public.portail_admin_action(uuid, text, jsonb) from public, anon;
grant execute on function public.portail_admin_action(uuid, text, jsonb) to authenticated;

-- 9. Bannissements par IP.
create or replace function public.portail_admin_ban_ip(p_ip text, p_motif text default null, p_jours int default null)
  returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if coalesce(trim(p_ip), '') = '' then raise exception 'adresse IP vide'; end if;
  if trim(p_ip) = public.portail_ip_appel() then raise exception 'c''est ta propre adresse IP'; end if;
  insert into public.portail_bans (ip, motif, cree_par, expire_le)
  values (trim(p_ip), nullif(p_motif, ''), auth.uid(), case when p_jours is null then null else now() + make_interval(days => greatest(1, p_jours)) end);
  -- Ferme les connexions ouvertes depuis cette adresse.
  update public.portail_sessions set ended_at = now() where ip = trim(p_ip) and ended_at is null;
  perform public.portail_journal('bannir_ip', null, jsonb_build_object('ip', trim(p_ip), 'motif', p_motif, 'jours', p_jours));
end $$;

create or replace function public.portail_admin_unban(p_ban bigint)
  returns void language plpgsql security definer set search_path = '' as $$
declare b public.portail_bans;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  update public.portail_bans set leve_le = now() where id = p_ban and leve_le is null returning * into b;
  if b.user_id is not null and public.portail_ban_actif(b.user_id, null) is null then
    update auth.users set banned_until = null where id = b.user_id;
  end if;
  perform public.portail_journal('lever_ban', b.user_id, jsonb_build_object('ban', p_ban, 'ip', b.ip));
end $$;

create or replace function public.portail_admin_bans()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('email', au.email,
            'actif', b.leve_le is null and (b.expire_le is null or b.expire_le > now())) order by b.cree_le desc), '[]')
          from public.portail_bans b left join auth.users au on au.id = b.user_id);
end $$;

revoke all on function public.portail_admin_ban_ip(text, text, int) from public, anon;
revoke all on function public.portail_admin_unban(bigint) from public, anon;
revoke all on function public.portail_admin_bans() from public, anon;
grant execute on function public.portail_admin_ban_ip(text, text, int) to authenticated;
grant execute on function public.portail_admin_unban(bigint) to authenticated;
grant execute on function public.portail_admin_bans() to authenticated;

-- 10. Annonces : publier, retirer, statistiques de lecture.
create or replace function public.portail_admin_annonce(p_titre text, p_message text, p_niveau text default 'info', p_cible uuid[] default null, p_jours int default null)
  returns bigint language plpgsql security definer set search_path = '' as $$
declare nid bigint;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  insert into public.portail_annonces (titre, message, niveau, cible, cree_par, expire_le)
  values (p_titre, p_message, coalesce(p_niveau, 'info'), nullif(p_cible, '{}'), auth.uid(),
          case when p_jours is null then null else now() + make_interval(days => greatest(1, p_jours)) end)
  returning id into nid;
  perform public.portail_journal('annonce', null, jsonb_build_object('id', nid, 'titre', p_titre, 'cible', p_cible));
  return nid;
end $$;

create or replace function public.portail_admin_annonce_retirer(p_id bigint)
  returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  update public.portail_annonces set actif = false where id = p_id;
  perform public.portail_journal('annonce_retiree', null, jsonb_build_object('id', p_id));
end $$;

create or replace function public.portail_admin_annonces()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object(
            'vues', (select count(*) from public.portail_annonces_vues v where v.annonce_id = a.id),
            'destinataires', coalesce(cardinality(a.cible), (select count(*) from auth.users))) order by a.cree_le desc), '[]')
          from public.portail_annonces a);
end $$;

revoke all on function public.portail_admin_annonce(text, text, text, uuid[], int) from public, anon;
revoke all on function public.portail_admin_annonce_retirer(bigint) from public, anon;
revoke all on function public.portail_admin_annonces() from public, anon;
grant execute on function public.portail_admin_annonce(text, text, text, uuid[], int) to authenticated;
grant execute on function public.portail_admin_annonce_retirer(bigint) to authenticated;
grant execute on function public.portail_admin_annonces() to authenticated;

-- 11. Direct : les annonces arrivent tout de suite chez les connectés.
do $$ begin
  alter publication supabase_realtime add table public.portail_annonces;
exception when duplicate_object then null; end $$;

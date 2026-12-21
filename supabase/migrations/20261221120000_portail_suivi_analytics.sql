-- Portail : suivi fiable du temps en ligne, console admin enrichie, page Analytics.
--
-- 1. Temps en ligne exact : une connexion va de l'ouverture à la déconnexion, à la fermeture de
--    l'onglet, à la mise en arrière-plan ou à l'inactivité. Le serveur découpe lui-même : un onglet
--    qui n'a plus donné signe de vie depuis plus de 90 s est clos à son dernier signe (jamais après).
--    Les périodes où l'onglet était caché ou l'utilisateur absent ne sont plus comptées.
--    Le temps par appli n'est plus arrondi à une minute minimum.
-- 2. Console admin : notes privées, renommer, confirmer l'adresse, masquer une appli pour quelqu'un,
--    réinitialiser la double authentification, clore une connexion, export des données (RGPD),
--    gestion du catalogue d'applis.
-- 3. Analytics : une seule fonction qui calcule tout côté serveur (le serveur est la source de vérité).
--
-- Vie privée : aucune nouvelle donnée personnelle collectée (seulement la raison de fin de connexion).
-- Les durées de conservation de core_conservation s'appliquent telles quelles : l'analytics ne voit
-- que ce qui est encore gardé. Les notes admin sont effacées avec le compte.

-- ---------------------------------------------------------------------------------------------
-- 1. Suivi
-- ---------------------------------------------------------------------------------------------

-- Au-delà de ce délai sans battement, la connexion est considérée close à son dernier battement.
-- Le client bat toutes les 30 s quand l'onglet est visible et l'utilisateur actif.
create or replace function public.portail_delai_inactivite() returns interval
  language sql immutable set search_path = '' as $$ select interval '90 seconds' $$;

-- onglet : identifiant tiré par l'onglet (sessionStorage). Une connexion = une période continue
-- d'activité dans un onglet. Avant cette migration, id = onglet.
alter table public.portail_sessions add column if not exists onglet uuid;
alter table public.portail_sessions add column if not exists fin_raison text;
update public.portail_sessions set onglet = id where onglet is null;
alter table public.portail_sessions alter column onglet set default gen_random_uuid();
alter table public.portail_sessions alter column onglet set not null;
alter table public.portail_sessions alter column id set default gen_random_uuid();
do $$ begin
  alter table public.portail_sessions add constraint portail_sessions_fin_raison
    check (fin_raison in ('deconnexion', 'fermeture', 'cache', 'inactivite', 'admin', 'inconnue'));
exception when duplicate_object then null; end $$;

-- Connexions restées « ouvertes » sans battement : closes à leur dernier signe de vie.
update public.portail_sessions set ended_at = last_seen_at, fin_raison = 'inactivite'
 where ended_at is null and last_seen_at < now() - public.portail_delai_inactivite();
update public.portail_sessions set fin_raison = 'inconnue' where ended_at is not null and fin_raison is null;

create unique index if not exists portail_sessions_onglet_ouvert on public.portail_sessions (onglet) where ended_at is null;
create index if not exists portail_sessions_onglet on public.portail_sessions (onglet, ended_at desc);
create index if not exists portail_sessions_debut on public.portail_sessions (started_at desc);

-- Usage d'une appli : cloture = l'utilisateur est passé à autre chose (autre appli, accueil, pause).
alter table public.portail_app_usage add column if not exists cloture boolean not null default false;
update public.portail_app_usage set cloture = true where fin < now() - public.portail_delai_inactivite();
create index if not exists portail_app_usage_debut on public.portail_app_usage (debut desc);

-- Vues de calcul (droits de l'appelant : chacun ne voit que ses lignes, l'admin voit tout).
-- en_ligne : battement récent ; fin_calc : fin réelle (dernier signe si la connexion s'est éteinte).
create or replace view public.portail_sessions_calc with (security_invoker = true) as
  select s.*,
         (s.ended_at is null and s.last_seen_at >= now() - public.portail_delai_inactivite()) as en_ligne,
         case when s.ended_at is not null then s.ended_at
              when s.last_seen_at >= now() - public.portail_delai_inactivite() then now()
              else s.last_seen_at end as fin_calc,
         greatest(0, extract(epoch from (
           case when s.ended_at is not null then s.ended_at
                when s.last_seen_at >= now() - public.portail_delai_inactivite() then now()
                else s.last_seen_at end - s.started_at)))::int as secondes,
         coalesce(s.fin_raison, case when s.ended_at is null and s.last_seen_at < now() - public.portail_delai_inactivite()
                                     then 'inactivite' end) as raison
  from public.portail_sessions s;
revoke all on public.portail_sessions_calc from public, anon;
grant select on public.portail_sessions_calc to authenticated;

create or replace view public.portail_usage_calc with (security_invoker = true) as
  select u.*, greatest(0, extract(epoch from (u.fin - u.debut)))::int as secondes
  from public.portail_app_usage u;
revoke all on public.portail_usage_calc from public, anon;
grant select on public.portail_usage_calc to authenticated;

-- Battement : même signature qu'avant (les onglets déjà ouverts avec l'ancien script continuent).
create or replace function public.portail_heartbeat(p_session uuid, p_app text default null, p_plateforme text default null, p_appareil text default null)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_ip text := public.portail_ip_appel();
  delai interval := public.portail_delai_inactivite();
  app text := left(nullif(p_app, ''), 40);
  s public.portail_sessions;
  u public.portail_app_usage;
  b public.portail_bans;
begin
  if uid is null or p_session is null then return jsonb_build_object('banni', false); end if;
  b := public.portail_ban_actif(uid, v_ip);
  if b.id is not null then
    return jsonb_build_object('banni', true, 'motif', b.motif, 'jusqua', b.expire_le, 'par_ip', b.user_id is null);
  end if;

  -- Connexion ouverte de cet onglet.
  select * into s from public.portail_sessions where onglet = p_session and ended_at is null for update;
  if s.id is not null and (s.user_id <> uid or s.last_seen_at < now() - delai) then
    -- Éteinte (plus de signe depuis le délai) ou autre compte dans le même onglet : close au dernier signe.
    update public.portail_sessions set ended_at = s.last_seen_at, app_courante = null,
           fin_raison = case when s.user_id <> uid then 'deconnexion' else 'inactivite' end
     where id = s.id;
    update public.portail_app_usage set cloture = true where session_id = s.id and not cloture;
    s := null;
  end if;

  if s.id is null then
    -- Changement de page dans le même onglet (passage d'une appli à l'autre) : la connexion a été
    -- close à la sortie de page il y a quelques secondes, on la reprend au lieu d'en compter une nouvelle.
    select * into s from public.portail_sessions
     where onglet = p_session and user_id = uid and fin_raison = 'fermeture' and ended_at > now() - interval '20 seconds'
     order by ended_at desc limit 1 for update;
    if s.id is not null then
      update public.portail_sessions set ended_at = null, fin_raison = null, last_seen_at = now(), app_courante = app,
             ip = coalesce(v_ip, s.ip)
       where id = s.id returning * into s;
    else
      insert into public.portail_sessions as x (onglet, user_id, plateforme, appareil, app_courante, ip)
      values (p_session, uid, left(p_plateforme, 40), left(p_appareil, 120), app, v_ip)
      on conflict (onglet) where ended_at is null do update set last_seen_at = now(), app_courante = excluded.app_courante
      returning * into s;
    end if;
  else
    update public.portail_sessions
       set last_seen_at = now(), app_courante = app,
           plateforme = coalesce(left(p_plateforme, 40), plateforme), appareil = coalesce(left(p_appareil, 120), appareil),
           ip = coalesce(v_ip, s.ip)
     where id = s.id returning * into s;
  end if;
  if s.user_id <> uid then return jsonb_build_object('banni', false); end if;

  -- Temps par appli : on prolonge l'usage en cours, ou on le clôt au moment du changement.
  select * into u from public.portail_app_usage
   where session_id = s.id and not cloture order by debut desc, id desc limit 1 for update;
  if u.id is not null then
    if u.fin < now() - delai then
      update public.portail_app_usage set cloture = true where id = u.id;   -- éteint : on garde sa fin
    elsif app is not null and u.app_id = app then
      update public.portail_app_usage set fin = now() where id = u.id;
      return jsonb_build_object('banni', false, 'connexion', s.id);
    else
      update public.portail_app_usage set fin = now(), cloture = true where id = u.id;
    end if;
  end if;
  if app is not null then
    insert into public.portail_app_usage (session_id, user_id, app_id, debut, fin) values (s.id, uid, app, now(), now());
  end if;
  return jsonb_build_object('banni', false, 'connexion', s.id);
end $$;
revoke all on function public.portail_heartbeat(uuid, text, text, text) from public, anon;
grant execute on function public.portail_heartbeat(uuid, text, text, text) to authenticated;

-- Pause : onglet caché, page quittée, ou utilisateur inactif.
-- p_inactif_s : secondes écoulées depuis la dernière action de l'utilisateur (inactivité) ;
-- la connexion est alors close à cette dernière action, pas au moment où l'on s'en aperçoit.
create or replace function public.portail_presence_pause(p_session uuid, p_raison text default 'cache', p_inactif_s int default 0)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  raison text := case when p_raison in ('cache', 'fermeture', 'inactivite') then p_raison else 'cache' end;
  s public.portail_sessions;
  v_fin timestamptz;
begin
  select * into s from public.portail_sessions
   where onglet = p_session and user_id = (select auth.uid()) and ended_at is null for update;
  if s.id is null then return; end if;
  v_fin := greatest(s.started_at, now() - make_interval(secs => greatest(0, least(coalesce(p_inactif_s, 0), 1800))));
  -- Déjà éteinte : sa vraie fin est le dernier battement.
  if s.last_seen_at < now() - public.portail_delai_inactivite() then v_fin := least(v_fin, s.last_seen_at); raison := 'inactivite'; end if;
  update public.portail_sessions set ended_at = v_fin, last_seen_at = greatest(last_seen_at, v_fin), fin_raison = raison, app_courante = null
   where id = s.id;
  if raison <> 'fermeture' then
    update public.portail_app_usage set fin = greatest(debut, least(fin, v_fin)), cloture = true
     where session_id = s.id and not cloture;
  end if;
end $$;
revoke all on function public.portail_presence_pause(uuid, text, int) from public, anon;
grant execute on function public.portail_presence_pause(uuid, text, int) to authenticated;

-- Déconnexion explicite.
create or replace function public.portail_end_session(p_session uuid)
  returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  update public.portail_sessions set ended_at = now(), last_seen_at = now(), app_courante = null, fin_raison = 'deconnexion'
   where (onglet = p_session or id = p_session) and user_id = (select auth.uid()) and ended_at is null
  returning id into sid;
  if sid is not null then
    update public.portail_app_usage set fin = now(), cloture = true where session_id = sid and not cloture;
  end if;
end $$;
revoke all on function public.portail_end_session(uuid) from public, anon;
grant execute on function public.portail_end_session(uuid) to authenticated;

-- Ménage : clôt en base les connexions éteintes (les lectures les voient déjà closes via la vue).
create or replace function public.portail_fermer_inactives() returns int
  language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.portail_sessions set ended_at = last_seen_at, fin_raison = 'inactivite', app_courante = null
   where ended_at is null and last_seen_at < now() - public.portail_delai_inactivite();
  get diagnostics n = row_count;
  update public.portail_app_usage set cloture = true where not cloture and fin < now() - public.portail_delai_inactivite();
  return n;
end $$;
revoke all on function public.portail_fermer_inactives() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('nido-sessions-inactives', '*/5 * * * *', 'select public.portail_fermer_inactives()');
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2. Console admin
-- ---------------------------------------------------------------------------------------------

-- Notes privées de l'admin sur un compte (jamais visibles par l'utilisateur).
create table if not exists public.portail_admin_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null check (length(note) <= 4000),
  modifie_par uuid references auth.users (id) on delete set null,
  modifie_le timestamptz not null default now()
);
alter table public.portail_admin_notes enable row level security;
-- Aucune policy : lue et écrite par les fonctions admin uniquement.

create or replace function public.portail_admin_note(p_user uuid, p_note text)
  returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if coalesce(trim(p_note), '') = '' then
    delete from public.portail_admin_notes where user_id = p_user;
  else
    insert into public.portail_admin_notes (user_id, note, modifie_par) values (p_user, left(p_note, 4000), auth.uid())
    on conflict (user_id) do update set note = excluded.note, modifie_par = excluded.modifie_par, modifie_le = now();
  end if;
end $$;
revoke all on function public.portail_admin_note(uuid, text) from public, anon;
grant execute on function public.portail_admin_note(uuid, text) to authenticated;

-- Actions sur un utilisateur (reprend la version du panel avancé et en ajoute) :
--   suspendre {jours, motif} · bannir {motif} · reactiver · deconnecter · promouvoir · retrograder
--   bloquer_app {app_id} · debloquer_app {app_id} · supprimer
--   nouveau : renommer {prenom, nom, surnom} · confirmer_email · masquer_app {app_id} · afficher_app {app_id}
--             reinitialiser_double_auth · fermer_connexions (portail seulement, sans révoquer le jeton)
create or replace function public.portail_admin_action(p_user uuid, p_action text, p_param jsonb default '{}')
  returns void language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  jours int;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if p_user = moi and p_action in ('suspendre', 'bannir', 'retrograder', 'supprimer', 'deconnecter', 'reinitialiser_double_auth') then
    raise exception 'impossible sur ton propre compte';
  end if;
  case p_action
    when 'suspendre', 'bannir' then
      jours := case when p_action = 'suspendre' then greatest(1, least(coalesce((p_param->>'jours')::int, 7), 3650)) end;
      insert into public.portail_bans (user_id, motif, cree_par, expire_le)
      values (p_user, nullif(p_param->>'motif', ''), moi, case when jours is null then null else now() + make_interval(days => jours) end);
      update auth.users set banned_until = case when jours is null then 'infinity'::timestamptz else now() + make_interval(days => jours) end where id = p_user;
      delete from auth.sessions where user_id = p_user;
      update public.portail_sessions set ended_at = least(now(), last_seen_at + public.portail_delai_inactivite()), fin_raison = 'admin', app_courante = null
       where user_id = p_user and ended_at is null;
    when 'reactiver' then
      update public.portail_bans set leve_le = now() where user_id = p_user and leve_le is null;
      update auth.users set banned_until = null where id = p_user;
    when 'deconnecter' then
      delete from auth.sessions where user_id = p_user;
      update public.portail_sessions set ended_at = least(now(), last_seen_at + public.portail_delai_inactivite()), fin_raison = 'admin', app_courante = null
       where user_id = p_user and ended_at is null;
    when 'fermer_connexions' then
      update public.portail_sessions set ended_at = least(now(), last_seen_at + public.portail_delai_inactivite()), fin_raison = 'admin', app_courante = null
       where user_id = p_user and ended_at is null;
    when 'promouvoir' then
      insert into public.portail_admins (user_id) values (p_user) on conflict do nothing;
    when 'retrograder' then
      delete from public.portail_admins where user_id = p_user;
    when 'bloquer_app' then
      insert into public.portail_app_blocks (user_id, app_id) values (p_user, p_param->>'app_id') on conflict do nothing;
    when 'debloquer_app' then
      delete from public.portail_app_blocks where user_id = p_user and app_id = p_param->>'app_id';
    when 'masquer_app', 'afficher_app' then
      insert into public.portail_app_prefs (user_id, app_id, masquee) values (p_user, p_param->>'app_id', p_action = 'masquer_app')
      on conflict (user_id, app_id) do update set masquee = excluded.masquee, updated_at = now();
    when 'renommer' then
      insert into public.portail_profiles (user_id, prenom, nom, surnom)
      values (p_user, nullif(trim(left(p_param->>'prenom', 60)), ''), nullif(trim(left(p_param->>'nom', 60)), ''), nullif(trim(left(p_param->>'surnom', 40)), ''))
      on conflict (user_id) do update set prenom = excluded.prenom, nom = excluded.nom, surnom = excluded.surnom, updated_at = now();
    when 'confirmer_email' then
      update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user;
    when 'reinitialiser_double_auth' then
      -- Téléphone perdu : retire les facteurs de double authentification, l'utilisateur en recrée un.
      if to_regclass('auth.mfa_factors') is not null then
        execute 'delete from auth.mfa_factors where user_id = $1' using p_user;
      end if;
      delete from auth.sessions where user_id = p_user;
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

-- Clore une connexion précise.
create or replace function public.portail_admin_fermer_session(p_session uuid)
  returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  update public.portail_sessions set ended_at = least(now(), last_seen_at + public.portail_delai_inactivite()), fin_raison = 'admin', app_courante = null
   where id = p_session and ended_at is null returning user_id into uid;
  update public.portail_app_usage set cloture = true where session_id = p_session and not cloture;
  if uid is not null then perform public.portail_journal('fermer_connexion', uid, jsonb_build_object('connexion', p_session)); end if;
end $$;
revoke all on function public.portail_admin_fermer_session(uuid) from public, anon;
grant execute on function public.portail_admin_fermer_session(uuid) to authenticated;

-- Vue d'ensemble : mêmes clés qu'avant, durées exactes.
create or replace function public.portail_admin_overview(p_jours int default 30)
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  depuis timestamptz := now() - make_interval(days => greatest(1, least(p_jours, 365)));
  res jsonb;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  with u as (
    select au.id, au.email, au.created_at, au.last_sign_in_at,
           coalesce(nullif(p.surnom, ''), nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), split_part(au.email, '@', 1)) as nom,
           p.avatar
    from auth.users au left join public.portail_profiles p on p.user_id = au.id
  ),
  s as (select * from public.portail_sessions_calc where fin_calc >= depuis),
  a as (
    select session_id, app_id, sum(secondes)::int as secondes
    from public.portail_usage_calc where fin >= depuis group by session_id, app_id
  )
  select jsonb_build_object(
    'utilisateurs', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'nom', nom, 'avatar', avatar,
                       'inscrit', created_at, 'derniere_connexion', last_sign_in_at) order by last_sign_in_at desc nulls last), '[]') from u),
    'sessions', (select coalesce(jsonb_agg(x order by (x->>'dernier')::timestamptz desc), '[]') from (
        select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nom', u.nom, 'email', u.email, 'avatar', u.avatar,
          'debut', s.started_at, 'dernier', s.last_seen_at, 'fin', case when s.en_ligne then null else s.fin_calc end,
          'en_ligne', s.en_ligne, 'secondes', s.secondes, 'raison', s.raison,
          'plateforme', s.plateforme, 'appareil', s.appareil, 'app_courante', case when s.en_ligne then s.app_courante end, 'ip', s.ip,
          'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', a.app_id, 'secondes', a.secondes) order by a.secondes desc), '[]') from a where a.session_id = s.id)) as x
        from s join u on u.id = s.user_id order by s.last_seen_at desc limit 300) t),
    'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec, 'ouvertures', n, 'utilisateurs', nu) order by sec desc), '[]') from (
        select app_id, sum(secondes)::int as sec, count(*) as n, count(distinct user_id) as nu
        from public.portail_usage_calc where fin >= depuis group by app_id) t)
  ) into res;
  return res;
end $$;
revoke all on function public.portail_admin_overview(int) from public, anon;
grant execute on function public.portail_admin_overview(int) to authenticated;

-- Liste des utilisateurs : ajoute temps des 7 derniers jours, jours actifs, appli favorite, note, double auth.
create or replace function public.portail_admin_users()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mfa jsonb := '{}';
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if to_regclass('auth.mfa_factors') is not null then
    execute 'select coalesce(jsonb_object_agg(user_id, n), ''{}'') from (select user_id, count(*) n from auth.mfa_factors where status::text = ''verified'' group by user_id) t' into mfa;
  end if;
  return (select coalesce(jsonb_agg(x order by (x->>'inscrit') desc), '[]') from (
    select jsonb_build_object(
      'id', au.id, 'email', au.email,
      'nom', coalesce(nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), nullif(p.surnom, ''), split_part(au.email, '@', 1)),
      'prenom', p.prenom, 'nom_famille', p.nom, 'surnom', p.surnom, 'avatar', p.avatar,
      'inscrit', au.created_at, 'derniere_connexion', au.last_sign_in_at, 'confirme', au.email_confirmed_at is not null,
      'admin', exists (select 1 from public.portail_admins a where a.user_id = au.id),
      'double_auth', coalesce((mfa ->> au.id::text)::int, 0) > 0,
      'ban', (select to_jsonb(b) - 'user_id' from public.portail_bans b
              where b.user_id = au.id and b.leve_le is null and (b.expire_le is null or b.expire_le > now())
              order by b.expire_le desc nulls first limit 1),
      'en_ligne', exists (select 1 from public.portail_sessions_calc s where s.user_id = au.id and s.en_ligne),
      'dernier_signe', (select max(fin_calc) from public.portail_sessions_calc s where s.user_id = au.id),
      'derniere_ip', (select s.ip from public.portail_sessions s where s.user_id = au.id and s.ip is not null order by s.last_seen_at desc limit 1),
      'connexions', (select count(*) from public.portail_sessions s where s.user_id = au.id),
      'secondes', (select coalesce(sum(secondes), 0)::int from public.portail_sessions_calc s where s.user_id = au.id),
      'secondes_7j', (select coalesce(sum(secondes), 0)::int from public.portail_sessions_calc s where s.user_id = au.id and s.started_at > now() - interval '7 days'),
      'jours_actifs_30j', (select count(distinct (s.started_at at time zone 'Europe/Paris')::date) from public.portail_sessions s
                            where s.user_id = au.id and s.started_at > now() - interval '30 days'),
      'appli_favorite', (select app_id from public.portail_usage_calc g where g.user_id = au.id group by app_id order by sum(secondes) desc limit 1),
      'messages', (select count(*) from public.portail_suggestions m where m.user_id = au.id),
      'note', (select n.note from public.portail_admin_notes n where n.user_id = au.id),
      'applis_bloquees', (select coalesce(jsonb_agg(k.app_id), '[]') from public.portail_app_blocks k where k.user_id = au.id),
      'applis_masquees', (select coalesce(jsonb_agg(ap.app_id), '[]') from public.portail_app_prefs ap where ap.user_id = au.id and ap.masquee)
    ) as x
    from auth.users au left join public.portail_profiles p on p.user_id = au.id) t);
end $$;
revoke all on function public.portail_admin_users() from public, anon;
grant execute on function public.portail_admin_users() to authenticated;

-- Fiche d'un utilisateur : connexions avec raison de fin et applis, temps par appli, IP, note.
create or replace function public.portail_admin_user(p_user uuid)
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return jsonb_build_object(
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'debut', s.started_at, 'dernier', s.last_seen_at,
                   'fin', case when s.en_ligne then null else s.fin_calc end, 'raison', s.raison,
                   'ip', s.ip, 'plateforme', s.plateforme, 'appareil', s.appareil, 'en_ligne', s.en_ligne, 'secondes', s.secondes,
                   'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec) order by sec desc), '[]')
                              from (select app_id, sum(secondes)::int sec from public.portail_usage_calc g where g.session_id = s.id group by app_id) t))
                   order by s.started_at desc), '[]')
                 from (select * from public.portail_sessions_calc where user_id = p_user order by started_at desc limit 100) s),
    'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec, 'ouvertures', n, 'derniere', der) order by sec desc), '[]') from (
                 select app_id, sum(secondes)::int sec, count(*) n, max(fin) der
                 from public.portail_usage_calc where user_id = p_user group by app_id) t),
    'ips', (select coalesce(jsonb_agg(distinct s.ip), '[]') from public.portail_sessions s where s.user_id = p_user and s.ip is not null),
    'bans', (select coalesce(jsonb_agg(to_jsonb(b) order by b.cree_le desc), '[]') from public.portail_bans b where b.user_id = p_user),
    'note', (select to_jsonb(n) - 'user_id' from public.portail_admin_notes n where n.user_id = p_user),
    'journal', (select coalesce(jsonb_agg(jsonb_build_object('action', j.action, 'details', j.details, 'cree_le', j.cree_le) order by j.cree_le desc), '[]')
                from (select * from public.portail_admin_journal where cible_user = p_user order by cree_le desc limit 30) j)
  );
end $$;
revoke all on function public.portail_admin_user(uuid) from public, anon;
grant execute on function public.portail_admin_user(uuid) to authenticated;

-- Export des données d'un compte (droit d'accès RGPD), tracé dans le journal.
create or replace function public.portail_admin_export(p_user uuid)
  returns jsonb language plpgsql security definer set search_path = '' as $$
declare res jsonb;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  select jsonb_build_object(
    'exporte_le', now(),
    'compte', (select jsonb_build_object('id', id, 'email', email, 'inscrit', created_at, 'derniere_connexion', last_sign_in_at,
                 'confirme_le', email_confirmed_at) from auth.users where id = p_user),
    'profil', (select to_jsonb(p) from public.portail_profiles p where p.user_id = p_user),
    'applis_reglages', (select coalesce(jsonb_agg(to_jsonb(ap)), '[]') from public.portail_app_prefs ap where ap.user_id = p_user),
    'connexions', (select coalesce(jsonb_agg(jsonb_build_object('debut', started_at, 'fin', fin_calc, 'secondes', secondes, 'raison', raison,
                     'plateforme', plateforme, 'appareil', appareil, 'ip', ip) order by started_at), '[]')
                   from public.portail_sessions_calc where user_id = p_user),
    'usage_applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'debut', debut, 'fin', fin, 'secondes', secondes) order by debut), '[]')
                     from public.portail_usage_calc where user_id = p_user),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('categorie', categorie, 'message', message, 'envoye_le', created_at) order by created_at), '[]')
                 from public.portail_suggestions where user_id = p_user),
    'sanctions', (select coalesce(jsonb_agg(to_jsonb(b) - 'cree_par' order by b.cree_le), '[]') from public.portail_bans b where b.user_id = p_user)
  ) into res;
  perform public.portail_journal('export', p_user, '{}');
  return res;
end $$;
revoke all on function public.portail_admin_export(uuid) from public, anon;
grant execute on function public.portail_admin_export(uuid) to authenticated;

-- Catalogue des applis (y compris désactivées) avec leur usage, et modification.
create or replace function public.portail_admin_apps()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object(
            'secondes_30j', (select coalesce(sum(secondes), 0)::int from public.portail_usage_calc g where g.app_id = a.id and g.debut > now() - interval '30 days'),
            'utilisateurs_30j', (select count(distinct user_id) from public.portail_app_usage g where g.app_id = a.id and g.debut > now() - interval '30 days'),
            'derniere_utilisation', (select max(fin) from public.portail_app_usage g where g.app_id = a.id),
            'masquee_par', (select count(*) from public.portail_app_prefs p where p.app_id = a.id and p.masquee),
            'bloquee_pour', (select count(*) from public.portail_app_blocks k where k.app_id = a.id)) order by a.ordre, a.nom), '[]')
          from public.portail_apps a);
end $$;
revoke all on function public.portail_admin_apps() from public, anon;
grant execute on function public.portail_admin_apps() to authenticated;

-- p_patch : clés acceptées nom, description, note, icone, categorie, ordre, actif.
create or replace function public.portail_admin_app_modifier(p_id text, p_patch jsonb)
  returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  update public.portail_apps set
    nom = coalesce(nullif(trim(left(p_patch->>'nom', 60)), ''), nom),
    description = case when p_patch ? 'description' then left(coalesce(p_patch->>'description', ''), 300) else description end,
    note = case when p_patch ? 'note' then nullif(left(p_patch->>'note', 200), '') else note end,
    icone = coalesce(nullif(left(p_patch->>'icone', 8), ''), icone),
    categorie = coalesce(nullif(left(p_patch->>'categorie', 30), ''), categorie),
    ordre = coalesce((p_patch->>'ordre')::int, ordre),
    actif = coalesce((p_patch->>'actif')::boolean, actif),
    updated_at = now()
  where id = p_id;
  if not found then raise exception 'appli inconnue : %', p_id; end if;
  perform public.portail_journal('appli_modifiee', null, jsonb_build_object('app_id', p_id) || p_patch);
end $$;
revoke all on function public.portail_admin_app_modifier(text, jsonb) from public, anon;
grant execute on function public.portail_admin_app_modifier(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Analytics
-- ---------------------------------------------------------------------------------------------
-- Tout est calculé ici, en heure de Paris, sur la période demandée (et la période précédente pour
-- les évolutions). p_user : limiter à un utilisateur.
create or replace function public.portail_admin_analytics(p_jours int default 30, p_user uuid default null)
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  j int := greatest(1, least(coalesce(p_jours, 30), 365));
  v_fin timestamptz := now();
  v_debut timestamptz := now() - make_interval(days => j);
  v_avant timestamptz := now() - make_interval(days => 2 * j);
  tz text := 'Europe/Paris';
  contenus jsonb := '[]';
  r record;
  n_total bigint;
  n_periode bigint;
  has_date boolean;
  res jsonb;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;

  -- Contenus créés dans les applis (compte des lignes, jamais leur contenu).
  if p_user is null then
    for r in
      select c.relname, exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'created_at' and not a.attisdropped) as cree,
             exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'cree_le' and not a.attisdropped) as cree_le
      from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
      where ns.nspname = 'public' and c.relkind = 'r'
        and c.relname ~ '^(core|parley|homy|loisirs|autodiag|diay)_'
        and c.relname !~ '(journal|conservation|vues|log)'
      order by c.relname
    loop
      execute format('select count(*) from public.%I', r.relname) into n_total;
      has_date := r.cree or r.cree_le;
      n_periode := null;
      if has_date then
        execute format('select count(*) from public.%I where %I >= $1', r.relname, case when r.cree then 'created_at' else 'cree_le' end)
          into n_periode using v_debut;
      end if;
      contenus := contenus || jsonb_build_array(jsonb_build_object('table', r.relname, 'total', n_total, 'periode', n_periode));
    end loop;
  end if;

  with
  s_all as (select * from public.portail_sessions_calc where (p_user is null or user_id = p_user) and fin_calc >= v_avant),
  s as (select * from s_all where fin_calc >= v_debut),
  s_prev as (select * from s_all where fin_calc < v_debut),
  g as (select * from public.portail_usage_calc where (p_user is null or user_id = p_user) and fin >= v_debut),
  jours as (select generate_series((v_debut at time zone tz)::date, (v_fin at time zone tz)::date, interval '1 day')::date as d),
  noms as (
    select au.id, coalesce(nullif(p.surnom, ''), nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), split_part(au.email, '@', 1)) as nom,
           p.avatar, au.created_at
    from auth.users au left join public.portail_profiles p on p.user_id = au.id
  )
  select jsonb_build_object(
    'periode', jsonb_build_object('jours', j, 'debut', v_debut, 'fin', v_fin, 'fuseau', tz),
    'kpi', jsonb_build_object(
      'connexions', (select count(*) from s),
      'connexions_avant', (select count(*) from s_prev),
      'secondes', (select coalesce(sum(secondes), 0) from s),
      'secondes_avant', (select coalesce(sum(secondes), 0) from s_prev),
      'utilisateurs_actifs', (select count(distinct user_id) from s),
      'utilisateurs_actifs_avant', (select count(distinct user_id) from s_prev),
      'duree_moyenne', (select coalesce(round(avg(secondes)), 0) from s),
      'duree_mediane', (select coalesce(round(percentile_cont(0.5) within group (order by secondes)), 0) from s),
      'duree_max', (select coalesce(max(secondes), 0) from s),
      'en_ligne', (select count(*) from s where en_ligne),
      'actifs_24h', (select count(distinct user_id) from s_all where fin_calc >= now() - interval '1 day'),
      'actifs_7j', (select count(distinct user_id) from s_all where fin_calc >= now() - interval '7 days'),
      'actifs_30j', (select count(distinct user_id) from public.portail_sessions_calc where (p_user is null or user_id = p_user) and fin_calc >= now() - interval '30 days'),
      'utilisateurs_total', (select count(*) from auth.users where p_user is null or id = p_user),
      'inscrits_periode', (select count(*) from auth.users where created_at >= v_debut and (p_user is null or id = p_user)),
      'ouvertures_applis', (select count(*) from g),
      'secondes_applis', (select coalesce(sum(secondes), 0) from g),
      'messages', (select count(*) from public.portail_suggestions where created_at >= v_debut and (p_user is null or user_id = p_user)),
      'premiere_donnee', (select min(started_at) from public.portail_sessions where p_user is null or user_id = p_user)
    ),
    'par_jour', (select coalesce(jsonb_agg(jsonb_build_object('jour', jours.d,
        'connexions', (select count(*) from s where (s.started_at at time zone tz)::date = jours.d),
        'utilisateurs', (select count(distinct user_id) from s where (s.started_at at time zone tz)::date = jours.d),
        'secondes', (select coalesce(sum(secondes), 0) from s where (s.started_at at time zone tz)::date = jours.d),
        'inscrits', (select count(*) from auth.users au where (au.created_at at time zone tz)::date = jours.d and (p_user is null or au.id = p_user))
      ) order by jours.d), '[]') from jours),
    -- Jour de la semaine (1 = lundi) × heure, en secondes passées (chaque connexion comptée à son heure de début).
    'heures', (select coalesce(jsonb_agg(jsonb_build_object('jour', dow, 'heure', h, 'secondes', sec, 'connexions', n)), '[]') from (
        select extract(isodow from started_at at time zone tz)::int dow, extract(hour from started_at at time zone tz)::int h,
               sum(secondes)::int sec, count(*) n
        from s group by 1, 2) t),
    'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec, 'ouvertures', n, 'utilisateurs', nu,
                 'moyenne', moy, 'jours_actifs', jd, 'derniere', der) order by sec desc), '[]') from (
        select app_id, sum(secondes)::int sec, count(*) n, count(distinct user_id) nu, round(avg(secondes))::int moy,
               count(distinct (debut at time zone tz)::date) jd, max(fin) der
        from g group by app_id) t),
    'applis_par_jour', (select coalesce(jsonb_agg(jsonb_build_object('jour', d, 'app_id', app_id, 'secondes', sec) order by d), '[]') from (
        select (debut at time zone tz)::date d, app_id, sum(secondes)::int sec from g group by 1, 2) t),
    'plateformes', (select coalesce(jsonb_agg(jsonb_build_object('cle', plateforme, 'connexions', n, 'secondes', sec) order by sec desc), '[]') from (
        select coalesce(plateforme, 'web') plateforme, count(*) n, sum(secondes)::int sec from s group by 1) t),
    'systemes', (select coalesce(jsonb_agg(jsonb_build_object('cle', k, 'connexions', n, 'secondes', sec) order by sec desc), '[]') from (
        select coalesce(nullif(split_part(appareil, ' · ', 1), ''), 'Inconnu') k, count(*) n, sum(secondes)::int sec from s group by 1) t),
    'navigateurs', (select coalesce(jsonb_agg(jsonb_build_object('cle', k, 'connexions', n, 'secondes', sec) order by sec desc), '[]') from (
        select coalesce(nullif(split_part(appareil, ' · ', 2), ''), 'Inconnu') k, count(*) n, sum(secondes)::int sec from s group by 1) t),
    'fins', (select coalesce(jsonb_agg(jsonb_build_object('cle', coalesce(raison, 'en_cours'), 'connexions', n) order by n desc), '[]') from (
        select case when en_ligne then 'en_cours' else raison end raison, count(*) n from s group by 1) t),
    'durees', (select coalesce(jsonb_agg(jsonb_build_object('tranche', tranche, 'connexions', n) order by ordre), '[]') from (
        select case when secondes < 60 then 1 when secondes < 300 then 2 when secondes < 900 then 3 when secondes < 1800 then 4
                    when secondes < 3600 then 5 else 6 end ordre,
               case when secondes < 60 then '< 1 min' when secondes < 300 then '1–5 min' when secondes < 900 then '5–15 min'
                    when secondes < 1800 then '15–30 min' when secondes < 3600 then '30–60 min' else '> 1 h' end tranche,
               count(*) n
        from s group by 1, 2) t),
    'utilisateurs', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'nom', n.nom, 'avatar', n.avatar,
          'secondes', x.sec, 'connexions', x.nb, 'jours_actifs', x.jd, 'moyenne', x.moy, 'dernier', x.der,
          'appli_favorite', (select app_id from g where g.user_id = n.id group by app_id order by sum(secondes) desc limit 1),
          'secondes_avant', (select coalesce(sum(secondes), 0) from s_prev where s_prev.user_id = n.id)
        ) order by x.sec desc), '[]')
        from (select user_id, sum(secondes)::int sec, count(*) nb, count(distinct (started_at at time zone tz)::date) jd,
                     round(avg(secondes))::int moy, max(fin_calc) der from s group by user_id) x
        join noms n on n.id = x.user_id),
    -- Retour des utilisateurs : actifs sur la période précédente et revenus sur celle-ci.
    'retention', jsonb_build_object(
      'avant', (select count(distinct user_id) from s_prev),
      'revenus', (select count(distinct p.user_id) from s_prev p where exists (select 1 from s where s.user_id = p.user_id)),
      'nouveaux', (select count(distinct user_id) from s where not exists (select 1 from s_prev where s_prev.user_id = s.user_id))
    ),
    'annonces', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'titre', a.titre, 'cree_le', a.cree_le,
          'vues', (select count(*) from public.portail_annonces_vues v where v.annonce_id = a.id),
          'destinataires', coalesce(cardinality(a.cible), (select count(*) from auth.users))) order by a.cree_le desc), '[]')
        from public.portail_annonces a where a.cree_le >= v_debut and p_user is null),
    'contenus', contenus,
    'conservation', (select coalesce(jsonb_object_agg(cible, jours), '{}') from public.core_conservation)
  ) into res;
  return res;
end $$;
revoke all on function public.portail_admin_analytics(int, uuid) from public, anon;
grant execute on function public.portail_admin_analytics(int, uuid) to authenticated;

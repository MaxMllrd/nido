-- Portail : administration (connexions, usage des applis) et messages internes.
-- À appliquer après supabase/sql/portail.sql (migration « portail_admin »).

-- 1. Administrateurs.
create table if not exists public.portail_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.portail_admins enable row level security;
-- Aucune policy : la table n'est lue qu'au travers de portail_is_admin().

-- L'administrateur : remplace l'adresse ci-dessous par celle du compte admin avant d'exécuter ce script.
insert into public.portail_admins (user_id)
select id from auth.users where email = 'ADRESSE_EMAIL_DE_L_ADMIN'
on conflict do nothing;

create or replace function public.portail_is_admin() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.portail_admins where user_id = (select auth.uid()))
$$;
revoke all on function public.portail_is_admin() from public, anon;
grant execute on function public.portail_is_admin() to authenticated;

-- 2. Connexions (une par onglet / fenêtre d'appli) et temps passé dans chaque appli.
create table if not exists public.portail_sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  plateforme text,          -- web, appli-mere, iphone, android, windows, mac…
  appareil text,            -- résumé lisible du navigateur / système
  app_courante text
);
create index if not exists portail_sessions_user on public.portail_sessions (user_id, last_seen_at desc);
create index if not exists portail_sessions_seen on public.portail_sessions (last_seen_at desc);
alter table public.portail_sessions enable row level security;
drop policy if exists "sessions perso ou admin" on public.portail_sessions;
create policy "sessions perso ou admin" on public.portail_sessions for select to authenticated
  using ((select auth.uid()) = user_id or (select public.portail_is_admin()));
grant select on public.portail_sessions to authenticated;

create table if not exists public.portail_app_usage (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.portail_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  app_id text not null,
  debut timestamptz not null default now(),
  fin timestamptz not null default now()
);
create index if not exists portail_app_usage_session on public.portail_app_usage (session_id, app_id, fin desc);
create index if not exists portail_app_usage_user on public.portail_app_usage (user_id, debut desc);
alter table public.portail_app_usage enable row level security;
drop policy if exists "usage perso ou admin" on public.portail_app_usage;
create policy "usage perso ou admin" on public.portail_app_usage for select to authenticated
  using ((select auth.uid()) = user_id or (select public.portail_is_admin()));
grant select on public.portail_app_usage to authenticated;

-- Battement de présence, appelé chaque minute par le portail et les sous-applis.
-- p_app : id de l'appli ouverte (null = page d'accueil du portail).
create or replace function public.portail_heartbeat(p_session uuid, p_app text default null, p_plateforme text default null, p_appareil text default null)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  uid_session uuid;
  usage_id bigint;
begin
  if uid is null or p_session is null then return; end if;
  insert into public.portail_sessions as s (id, user_id, plateforme, appareil, app_courante)
  values (p_session, uid, left(p_plateforme, 40), left(p_appareil, 120), left(p_app, 40))
  on conflict (id) do update
    set last_seen_at = now(), ended_at = null, app_courante = excluded.app_courante,
        plateforme = coalesce(excluded.plateforme, s.plateforme), appareil = coalesce(excluded.appareil, s.appareil)
    where s.user_id = uid
  returning user_id into uid_session;
  if uid_session is null or p_app is null then return; end if;
  select id into usage_id from public.portail_app_usage
   where session_id = p_session and app_id = p_app and fin > now() - interval '3 minutes'
   order by fin desc limit 1;
  if usage_id is null then
    insert into public.portail_app_usage (session_id, user_id, app_id) values (p_session, uid, left(p_app, 40));
  else
    update public.portail_app_usage set fin = now() where id = usage_id;
  end if;
end $$;

create or replace function public.portail_end_session(p_session uuid)
  returns void language sql security definer set search_path = '' as $$
  update public.portail_sessions set ended_at = now(), last_seen_at = now(), app_courante = null
  where id = p_session and user_id = (select auth.uid())
$$;

revoke all on function public.portail_heartbeat(uuid, text, text, text) from public, anon;
revoke all on function public.portail_end_session(uuid) from public, anon;
grant execute on function public.portail_heartbeat(uuid, text, text, text) to authenticated;
grant execute on function public.portail_end_session(uuid) to authenticated;

-- Vue d'ensemble pour l'onglet Admin (refusée aux non-admins).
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
  s as (
    select s.*, (s.ended_at is null and s.last_seen_at > now() - interval '150 seconds') as en_ligne,
           extract(epoch from (coalesce(s.ended_at, s.last_seen_at) - s.started_at))::int as secondes
    from public.portail_sessions s where s.last_seen_at >= depuis
  ),
  a as (
    select session_id, app_id, sum(greatest(60, extract(epoch from (fin - debut))))::int as secondes
    from public.portail_app_usage where fin >= depuis group by session_id, app_id
  )
  select jsonb_build_object(
    'utilisateurs', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'nom', nom, 'avatar', avatar,
                       'inscrit', created_at, 'derniere_connexion', last_sign_in_at) order by last_sign_in_at desc nulls last), '[]') from u),
    'sessions', (select coalesce(jsonb_agg(x order by (x->>'dernier')::timestamptz desc), '[]') from (
        select jsonb_build_object('id', s.id, 'user_id', s.user_id, 'nom', u.nom, 'email', u.email, 'avatar', u.avatar,
          'debut', s.started_at, 'dernier', s.last_seen_at, 'fin', s.ended_at, 'en_ligne', s.en_ligne, 'secondes', s.secondes,
          'plateforme', s.plateforme, 'appareil', s.appareil, 'app_courante', s.app_courante,
          'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', a.app_id, 'secondes', a.secondes) order by a.secondes desc), '[]') from a where a.session_id = s.id)) as x
        from s join u on u.id = s.user_id order by s.last_seen_at desc limit 300) t),
    'applis', (select coalesce(jsonb_agg(jsonb_build_object('app_id', app_id, 'secondes', sec, 'ouvertures', n, 'utilisateurs', nu) order by sec desc), '[]') from (
        select app_id, sum(greatest(60, extract(epoch from (fin - debut))))::int as sec, count(*) as n, count(distinct user_id) as nu
        from public.portail_app_usage where fin >= depuis group by app_id) t)
  ) into res;
  return res;
end $$;
revoke all on function public.portail_admin_overview(int) from public, anon;
grant execute on function public.portail_admin_overview(int) to authenticated;

-- 3. Suggestions = messages internes à l'administrateur.
alter table public.portail_suggestions add column if not exists auteur_nom text;
alter table public.portail_suggestions add column if not exists auteur_email text;
alter table public.portail_suggestions add column if not exists contexte jsonb not null default '{}'::jsonb;
alter table public.portail_suggestions add column if not exists lu_at timestamptz;

-- Nom et e-mail de l'auteur remplis côté serveur (impossible à usurper).
create or replace function public.portail_suggestion_auteur() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := auth.uid();
  new.lu_at := null;
  select au.email,
         coalesce(nullif(trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), ''), nullif(p.surnom, ''), split_part(au.email, '@', 1))
    into new.auteur_email, new.auteur_nom
  from auth.users au left join public.portail_profiles p on p.user_id = au.id
  where au.id = new.user_id;
  return new;
end $$;
drop trigger if exists auteur on public.portail_suggestions;
create trigger auteur before insert on public.portail_suggestions for each row execute function public.portail_suggestion_auteur();

drop policy if exists "suggestions personnelles" on public.portail_suggestions;
create policy "suggestions personnelles" on public.portail_suggestions for select to authenticated
  using ((select auth.uid()) = user_id or (select public.portail_is_admin()));
drop policy if exists "admin marque lu" on public.portail_suggestions;
create policy "admin marque lu" on public.portail_suggestions for update to authenticated
  using ((select public.portail_is_admin())) with check ((select public.portail_is_admin()));
drop policy if exists "admin supprime" on public.portail_suggestions;
create policy "admin supprime" on public.portail_suggestions for delete to authenticated
  using ((select public.portail_is_admin()));
grant update (lu_at), delete on public.portail_suggestions to authenticated;

-- Boîte de réception en direct pour l'admin, présence en direct pour l'onglet Admin.
do $$ begin
  alter publication supabase_realtime add table public.portail_suggestions, public.portail_sessions;
exception when duplicate_object then null; end $$;

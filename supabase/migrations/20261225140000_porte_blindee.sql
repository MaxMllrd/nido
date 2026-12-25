-- Porte blindée : une seule entrée très solide, vérifiée par le serveur, puis des portes normales.
--
-- Entrer dans Nido demande deux choses :
--   1. le compte (e-mail + mot de passe, Supabase Auth) ;
--   2. la clé de l'appareil, gardée par Face ID / Windows Hello (WebAuthn, vérifiée par la
--      fonction « porte »), ou à défaut un code de double authentification tout frais.
-- Un nouvel appareil reste « en attente » tant qu'il n'est pas approuvé depuis un appareil déjà
-- approuvé, avec le code de double auth, ou par l'admin (premier appareil d'un compte sans code).
--
-- La porte est ouverte pour UNE session Supabase (claim session_id du jeton) et se referme seule
-- après quelques minutes sans activité (5 par défaut, réglable) : fermer l'appli suffit.
--
-- Côté serveur, trois verrous :
--   - nido_porte_garde() : vérifiée par l'API avant CHAQUE requête d'un utilisateur connecté
--     (tables et fonctions) ; seules la porte elle-même et quelques fonctions d'écran passent ;
--   - une règle restrictive « nido_porte » sur les tables (temps réel compris) ;
--   - une règle sur les fichiers du stockage « documents ».
-- Hors périmètre : Homy (homy_*, travail de Léa, à décider avec elle) et Banque (banque_*,
-- adresse à part, exige déjà la double authentification et son coffre Face ID).

-- 1. Appareils -------------------------------------------------------------------------------
create table if not exists public.nido_appareils (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nom text not null check (char_length(nom) between 1 and 60),
  credential_id text not null unique,
  cle_publique text not null,               -- clé publique COSE, base64url
  compteur bigint not null default 0,
  transports text[] not null default '{}',
  etat text not null default 'en_attente' check (etat in ('en_attente', 'approuve')),
  cree_le timestamptz not null default now(),
  approuve_le timestamptz,
  approuve_par uuid references auth.users (id) on delete set null,
  vu_le timestamptz
);
create index if not exists nido_appareils_user on public.nido_appareils (user_id);
alter table public.nido_appareils enable row level security;
drop policy if exists "mes appareils" on public.nido_appareils;
create policy "mes appareils" on public.nido_appareils for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.nido_appareils from anon, authenticated;
grant select (id, user_id, nom, credential_id, transports, etat, cree_le, approuve_le, vu_le)
  on public.nido_appareils to authenticated;

-- Défis WebAuthn en cours (un par personne, 5 minutes), écrits par la fonction « porte ».
create table if not exists public.nido_porte_defis (
  user_id uuid primary key references auth.users (id) on delete cascade,
  defi text not null,
  but text not null check (but in ('inscrire', 'ouvrir')),
  cree_le timestamptz not null default now()
);
alter table public.nido_porte_defis enable row level security;
revoke all on public.nido_porte_defis from anon, authenticated;

-- 2. Porte ouverte, par session --------------------------------------------------------------
create table if not exists public.nido_porte (
  session_id uuid primary key,              -- claim session_id du jeton (pas de clé étrangère : auth.sessions n'est pas sauvegardée)
  user_id uuid not null references auth.users (id) on delete cascade,
  appareil_id uuid references public.nido_appareils (id) on delete cascade,
  methode text not null check (methode in ('cle', 'code')),
  ouverte_le timestamptz not null default now(),
  ouverte_jusqua timestamptz not null
);
create index if not exists nido_porte_user on public.nido_porte (user_id);
alter table public.nido_porte enable row level security;
revoke all on public.nido_porte from anon, authenticated;

create table if not exists public.nido_porte_reglages (
  user_id uuid primary key references auth.users (id) on delete cascade,
  delai_minutes int not null default 5 check (delai_minutes between 1 and 60)
);
alter table public.nido_porte_reglages enable row level security;
revoke all on public.nido_porte_reglages from anon, authenticated;

-- 3. Fonctions de la porte -------------------------------------------------------------------
create or replace function public.nido_session_id() returns uuid
language sql stable set search_path = '' as $$
  select case when (select auth.jwt()) ->> 'session_id' ~ '^[0-9a-fA-F-]{36}$'
              then ((select auth.jwt()) ->> 'session_id')::uuid end
$$;

create or replace function public.nido_porte_delai() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select delai_minutes from public.nido_porte_reglages where user_id = (select auth.uid())), 5)
$$;

-- LA fonction qui dit si la porte est passée (utilisée par toutes les applis, Drive compris).
create or replace function public.nido_porte_passee() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.nido_porte p
    left join public.nido_appareils a on a.id = p.appareil_id
    where p.session_id = public.nido_session_id()
      and p.user_id = (select auth.uid())
      and p.ouverte_jusqua > now()
      and (p.methode = 'code' or a.etat = 'approuve'))
$$;

-- Admin = compte admin ET porte passée (remplace l'ancienne exigence « session aal2 »).
create or replace function public.portail_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.portail_admins where user_id = (select auth.uid()))
     and public.nido_porte_passee()
$$;

-- État pour l'écran de la porte.
create or replace function public.nido_porte_etat() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ouverte', public.nido_porte_passee(),
    'jusqua', (select ouverte_jusqua from public.nido_porte
                where session_id = public.nido_session_id() and user_id = (select auth.uid())),
    'delai', public.nido_porte_delai(),
    'approuves', (select count(*) from public.nido_appareils where user_id = (select auth.uid()) and etat = 'approuve'),
    'en_attente', (select count(*) from public.nido_appareils where user_id = (select auth.uid()) and etat = 'en_attente'))
$$;

-- Activité : repousse la fermeture, seulement si la porte est encore ouverte.
create or replace function public.nido_porte_prolonger() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare v timestamptz;
begin
  update public.nido_porte p set ouverte_jusqua = now() + make_interval(mins => public.nido_porte_delai())
   where p.session_id = public.nido_session_id() and p.user_id = (select auth.uid()) and p.ouverte_jusqua > now()
     and (p.methode = 'code' or exists (select 1 from public.nido_appareils a where a.id = p.appareil_id and a.etat = 'approuve'))
  returning ouverte_jusqua into v;
  return v;
end $$;

create or replace function public.nido_porte_fermer() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.nido_porte where session_id = public.nido_session_id() and user_id = (select auth.uid())
$$;

-- Secours : ouvrir avec un code de double authentification saisi il y a moins de 5 minutes.
create or replace function public.nido_porte_ouvrir_par_code() returns timestamptz
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_session uuid := public.nido_session_id();
  v_code timestamptz;
  v timestamptz;
begin
  if (select auth.uid()) is null or v_session is null then raise exception 'connexion requise'; end if;
  if coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then raise exception 'code de double authentification requis'; end if;
  select max(to_timestamp((m ->> 'timestamp')::double precision)) into v_code
    from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) m
   where m ->> 'method' = 'totp';
  if v_code is null or v_code < now() - interval '5 minutes' then
    raise exception 'code trop ancien : saisis un nouveau code';
  end if;
  insert into public.nido_porte (session_id, user_id, appareil_id, methode, ouverte_jusqua)
  values (v_session, (select auth.uid()), null, 'code', now() + make_interval(mins => public.nido_porte_delai()))
  on conflict (session_id) do update set appareil_id = null, methode = 'code', ouverte_le = now(),
    ouverte_jusqua = excluded.ouverte_jusqua
  where public.nido_porte.user_id = excluded.user_id
  returning ouverte_jusqua into v;
  if v is null then raise exception 'session invalide'; end if;
  return v;
end $$;

create or replace function public.nido_porte_regler(p_minutes int) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.nido_porte_passee() then raise exception 'porte fermée'; end if;
  if p_minutes is null or p_minutes not between 1 and 60 then raise exception 'délai entre 1 et 60 minutes'; end if;
  insert into public.nido_porte_reglages (user_id, delai_minutes) values ((select auth.uid()), p_minutes)
  on conflict (user_id) do update set delai_minutes = excluded.delai_minutes;
end $$;

-- Approuver un appareil en attente : le sien (porte passée) ou, pour l'admin, celui de n'importe qui.
create or replace function public.nido_appareil_approuver(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid; v_admin boolean;
begin
  select user_id into v_user from public.nido_appareils where id = p_id and etat = 'en_attente';
  if v_user is null then raise exception 'appareil introuvable ou déjà approuvé'; end if;
  if not public.nido_porte_passee() then raise exception 'porte fermée'; end if;
  v_admin := v_user <> (select auth.uid());
  if v_admin and not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  update public.nido_appareils set etat = 'approuve', approuve_le = now(), approuve_par = (select auth.uid()) where id = p_id;
  if v_admin then
    insert into public.portail_admin_journal (admin_id, action, cible_user, details)
    values ((select auth.uid()), 'approuver_appareil', v_user, jsonb_build_object('appareil', p_id));
  end if;
end $$;

-- Retirer un appareil (perdu, vendu…) : le sien, ou n'importe lequel pour l'admin. Ses portes se ferment.
create or replace function public.nido_appareil_retirer(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid;
begin
  select user_id into v_user from public.nido_appareils where id = p_id;
  if v_user is null then raise exception 'appareil introuvable'; end if;
  if not public.nido_porte_passee() then raise exception 'porte fermée'; end if;
  if v_user <> (select auth.uid()) then
    if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
    insert into public.portail_admin_journal (admin_id, action, cible_user, details)
    values ((select auth.uid()), 'retirer_appareil', v_user, jsonb_build_object('appareil', p_id));
  end if;
  delete from public.nido_appareils where id = p_id;
end $$;

create or replace function public.nido_appareil_renommer(p_id uuid, p_nom text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.nido_porte_passee() then raise exception 'porte fermée'; end if;
  update public.nido_appareils set nom = left(btrim(p_nom), 60)
   where id = p_id and user_id = (select auth.uid()) and btrim(p_nom) <> '';
end $$;

-- Admin : appareils en attente de tous les comptes.
create or replace function public.portail_admin_appareils() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id, 'user_id', a.user_id, 'nom', a.nom, 'cree_le', a.cree_le,
      'email', u.email,
      'nom_affiche', coalesce(nullif(btrim(concat_ws(' ', p.prenom, p.nom)), ''), p.surnom),
      'premier', not exists (select 1 from public.nido_appareils b where b.user_id = a.user_id and b.etat = 'approuve'))
      order by a.cree_le)
    from public.nido_appareils a
    join auth.users u on u.id = a.user_id
    left join public.portail_profiles p on p.user_id = a.user_id
    where a.etat = 'en_attente'), '[]'::jsonb);
end $$;

-- Ménage : défis périmés et portes refermées depuis plus d'un jour.
create or replace function public.nido_porte_menage() returns void
language sql volatile security definer set search_path = '' as $$
  delete from public.nido_porte_defis where cree_le < now() - interval '10 minutes';
  delete from public.nido_porte where ouverte_jusqua < now() - interval '1 day';
$$;

-- 4. Le verrou de l'API : vérifié avant chaque requête d'un utilisateur connecté ----------------
-- Chemins qui restent accessibles porte fermée : l'écran de la porte, et ce qui est hors périmètre.
create or replace function public.nido_porte_libre(p_chemin text) returns boolean
language sql immutable set search_path = '' as $$
  select p_chemin in (
           '/rpc/nido_porte_etat', '/rpc/nido_porte_prolonger', '/rpc/nido_porte_fermer',
           '/rpc/nido_porte_ouvrir_par_code', '/rpc/nido_porte_passee', '/rpc/nido_porte_delai',
           '/nido_appareils', '/rpc/portail_statut', '/rpc/portail_inscription_mode')
      or p_chemin like '/homy\_%'      or p_chemin like '/rpc/homy\_%'     -- Homy : travail de Léa
      or p_chemin like '/banque\_%'    or p_chemin like '/rpc/banque\_%'   -- Banque : déjà en aal2
$$;

create or replace function public.nido_porte_garde() returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role';
  v_chemin text := coalesce(current_setting('request.path', true), '');
begin
  if v_role is distinct from 'authenticated' then return; end if;
  if public.nido_porte_libre(v_chemin) then return; end if;
  if not public.nido_porte_passee() then
    raise sqlstate 'PT403' using message = 'nido_porte_fermee',
      hint = 'Déverrouille Nido avec Face ID, Windows Hello ou ton code.';
  end if;
end $$;

-- 5. Droits des fonctions --------------------------------------------------------------------
revoke all on function public.nido_session_id(), public.nido_porte_delai(), public.nido_porte_passee(),
  public.nido_porte_etat(), public.nido_porte_prolonger(), public.nido_porte_fermer(),
  public.nido_porte_ouvrir_par_code(), public.nido_porte_regler(int), public.nido_appareil_approuver(uuid),
  public.nido_appareil_retirer(uuid), public.nido_appareil_renommer(uuid, text), public.portail_admin_appareils(),
  public.nido_porte_menage(), public.nido_porte_libre(text), public.nido_porte_garde() from public, anon;
grant execute on function public.nido_session_id(), public.nido_porte_delai(), public.nido_porte_passee(),
  public.nido_porte_etat(), public.nido_porte_prolonger(), public.nido_porte_fermer(),
  public.nido_porte_ouvrir_par_code(), public.nido_porte_regler(int), public.nido_appareil_approuver(uuid),
  public.nido_appareil_retirer(uuid), public.nido_appareil_renommer(uuid, text), public.portail_admin_appareils(),
  public.nido_porte_libre(text), public.nido_porte_garde() to authenticated;
-- La garde est aussi appelée pour les visiteurs anonymes (elle les laisse passer sans rien lire).
grant execute on function public.nido_porte_garde(), public.nido_porte_libre(text) to anon;

-- 6. Règle restrictive sur les tables (ceinture et bretelles, et le temps réel) ----------------
do $$
declare t record;
begin
  for t in
    select n.nspname as s, c.relname as r
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and c.relrowsecurity and n.nspname in ('public', 'diay')
       and c.relname not like 'homy\_%' and c.relname not like 'banque\_%'
       and c.relname not like 'nido\_porte%' and c.relname <> 'nido_appareils'
  loop
    execute format('drop policy if exists nido_porte on %I.%I', t.s, t.r);
    execute format('create policy nido_porte on %I.%I as restrictive for all to authenticated '
                   'using ((select public.nido_porte_passee())) with check ((select public.nido_porte_passee()))', t.s, t.r);
  end loop;
end $$;

-- Fichiers de Documents (et des recettes en PDF) : porte passée.
drop policy if exists nido_porte_documents on storage.objects;
create policy nido_porte_documents on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'documents' or (select public.nido_porte_passee()))
  with check (bucket_id <> 'documents' or (select public.nido_porte_passee()));

-- 7. Brancher la garde sur l'API (PostgREST) -------------------------------------------------
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_pre_request = ''public.nido_porte_garde''';
    notify pgrst, 'reload config';
  end if;
end $$;

-- 8. Ménage chaque nuit -------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'nido_porte_menage';
    perform cron.schedule('nido_porte_menage', '17 4 * * *', 'select public.nido_porte_menage()');
  end if;
end $$;

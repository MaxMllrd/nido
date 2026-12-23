-- Inscriptions : trois modes choisis par l'admin, appliqués par la base à la création de chaque compte.
--   ouvert     : tout le monde peut créer un compte (comportement d'avant) ;
--   validation : le compte est créé mais bloqué (auth.users.banned_until) jusqu'à ce que l'admin le valide ;
--   ferme      : la création de compte est refusée.
-- Une adresse ajoutée par l'admin à la liste « autorisées » passe dans tous les modes, sans validation.
-- Les comptes existants ne sont pas touchés : le contrôle ne joue qu'à l'insertion dans auth.users.

-- 1. Réglage (une seule ligne).
create table if not exists public.portail_inscription_reglage (
  id boolean primary key default true check (id),
  mode text not null default 'ouvert' check (mode in ('ouvert', 'validation', 'ferme')),
  modifie_le timestamptz not null default now(),
  modifie_par uuid references auth.users (id) on delete set null
);
insert into public.portail_inscription_reglage (id) values (true) on conflict do nothing;
alter table public.portail_inscription_reglage enable row level security;
-- Aucune policy : lu par portail_inscription_mode(), écrit par la fonction admin.

-- 2. Adresses autorisées par l'admin (en minuscules).
create table if not exists public.portail_inscription_autorisees (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  ajoute_le timestamptz not null default now(),
  ajoute_par uuid references auth.users (id) on delete set null
);
alter table public.portail_inscription_autorisees enable row level security;

-- 3. Demandes d'inscription (une par compte créé depuis cette migration).
create table if not exists public.portail_inscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  mode text not null,
  statut text not null check (statut in ('en_attente', 'validee', 'refusee', 'directe')),
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  traite_par uuid references auth.users (id) on delete set null
);
create index if not exists portail_inscriptions_attente on public.portail_inscriptions (cree_le desc) where statut = 'en_attente';
alter table public.portail_inscriptions enable row level security;

-- 4. Mode actuel : public (l'écran de connexion adapte le bouton « Créer un compte »).
create or replace function public.portail_inscription_mode() returns text
  language sql stable security definer set search_path = '' as $$
  select coalesce((select mode from public.portail_inscription_reglage where id), 'ouvert')
$$;
revoke all on function public.portail_inscription_mode() from public;
grant execute on function public.portail_inscription_mode() to anon, authenticated;

-- 5. Contrôle à la création du compte (avant l'insertion dans auth.users).
create or replace function public.portail_inscription_controle() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  m text := public.portail_inscription_mode();
  autorisee boolean := exists (select 1 from public.portail_inscription_autorisees where email = lower(coalesce(new.email, '')));
begin
  if autorisee or m = 'ouvert' then
    return new;
  end if;
  if m = 'ferme' then
    raise exception 'inscriptions fermées' using errcode = 'P0001', hint = 'nido_inscriptions_fermees';
  end if;
  -- Validation : compte bloqué jusqu'à la décision de l'admin.
  new.banned_until := 'infinity'::timestamptz;
  return new;
end $$;
revoke all on function public.portail_inscription_controle() from public, anon, authenticated;

-- Après l'insertion : on note la demande (la ligne auth.users existe, la clé étrangère passe).
create or replace function public.portail_inscription_noter() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  m text := public.portail_inscription_mode();
  autorisee boolean := exists (select 1 from public.portail_inscription_autorisees where email = lower(coalesce(new.email, '')));
begin
  insert into public.portail_inscriptions (user_id, email, mode, statut)
  values (new.id, new.email, m, case when m = 'validation' and not autorisee then 'en_attente' else 'directe' end)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.portail_inscription_noter() from public, anon, authenticated;

drop trigger if exists nido_inscription_controle on auth.users;
create trigger nido_inscription_controle before insert on auth.users
  for each row execute function public.portail_inscription_controle();
drop trigger if exists nido_inscription_noter on auth.users;
create trigger nido_inscription_noter after insert on auth.users
  for each row execute function public.portail_inscription_noter();

-- 6. Statut de l'appelant : on ajoute « inscription » (en_attente ou refusee) (un compte pas encore validé est renvoyé à l'écran d'attente).
create or replace function public.portail_statut()
  returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.portail_bans;
  insc text := (select i.statut from public.portail_inscriptions i where i.user_id = auth.uid() and i.statut in ('en_attente', 'refusee'));
begin
  if insc is not null then
    return jsonb_build_object('banni', false, 'inscription', insc);
  end if;
  b := public.portail_ban_actif(auth.uid(), public.portail_ip_appel());
  if b.id is null then return jsonb_build_object('banni', false); end if;
  return jsonb_build_object('banni', true, 'motif', b.motif, 'jusqua', b.expire_le, 'par_ip', b.user_id is null);
end $$;
revoke all on function public.portail_statut() from public;
grant execute on function public.portail_statut() to anon, authenticated;

-- 7. Console admin.
create or replace function public.portail_admin_inscriptions() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  return jsonb_build_object(
    'mode', public.portail_inscription_mode(),
    'modifie_le', (select modifie_le from public.portail_inscription_reglage where id),
    'demandes', (select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', i.user_id, 'email', coalesce(au.email, i.email), 'statut', i.statut, 'mode', i.mode,
        'cree_le', i.cree_le, 'traite_le', i.traite_le,
        'prenom', nullif(coalesce(p.prenom, au.raw_user_meta_data ->> 'prenom'), ''),
        'confirme', au.email_confirmed_at is not null) order by (i.statut = 'en_attente') desc, i.cree_le desc), '[]')
      from (select * from public.portail_inscriptions order by (statut = 'en_attente') desc, cree_le desc limit 100) i
      join auth.users au on au.id = i.user_id
      left join public.portail_profiles p on p.user_id = i.user_id),
    'autorisees', (select coalesce(jsonb_agg(jsonb_build_object('email', a.email, 'ajoute_le', a.ajoute_le) order by a.ajoute_le desc), '[]')
      from public.portail_inscription_autorisees a)
  );
end $$;

create or replace function public.portail_admin_inscription_mode(p_mode text) returns void
  language plpgsql security definer set search_path = '' as $$
declare avant text := public.portail_inscription_mode();
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if p_mode not in ('ouvert', 'validation', 'ferme') then raise exception 'mode inconnu : %', p_mode; end if;
  update public.portail_inscription_reglage set mode = p_mode, modifie_le = now(), modifie_par = auth.uid() where id;
  perform public.portail_journal('inscriptions_mode', null, jsonb_build_object('avant', avant, 'apres', p_mode));
end $$;

-- Valider débloque le compte ; refuser le laisse bloqué (le supprimer reste l'action « Supprimer le compte »).
create or replace function public.portail_admin_inscription_traiter(p_user uuid, p_decision text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if p_decision not in ('valider', 'refuser') then raise exception 'décision inconnue : %', p_decision; end if;
  update public.portail_inscriptions
     set statut = case p_decision when 'valider' then 'validee' else 'refusee' end, traite_le = now(), traite_par = auth.uid()
   where user_id = p_user and statut in ('en_attente', 'refusee', 'validee');
  if not found then raise exception 'aucune demande pour ce compte'; end if;
  if p_decision = 'valider' then
    -- Ne lève pas un bannissement posé par ailleurs (portail_bans).
    update auth.users set banned_until = null
     where id = p_user and not exists (select 1 from public.portail_bans b where b.user_id = p_user and b.leve_le is null
                                         and (b.expire_le is null or b.expire_le > now()));
  else
    update auth.users set banned_until = 'infinity'::timestamptz where id = p_user;
    delete from auth.sessions where user_id = p_user;
  end if;
  perform public.portail_journal(case p_decision when 'valider' then 'inscription_validee' else 'inscription_refusee' end, p_user, '{}');
end $$;

create or replace function public.portail_admin_inscription_autoriser(p_email text, p_oui boolean default true) returns void
  language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(coalesce(p_email, '')));
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'adresse e-mail invalide'; end if;
  if p_oui then
    insert into public.portail_inscription_autorisees (email, ajoute_par) values (e, auth.uid()) on conflict do nothing;
  else
    delete from public.portail_inscription_autorisees where email = e;
  end if;
  perform public.portail_journal(case when p_oui then 'inscription_autorisee' else 'inscription_autorisation_retiree' end, null, jsonb_build_object('email', e));
end $$;

revoke all on function public.portail_admin_inscriptions() from public, anon;
revoke all on function public.portail_admin_inscription_mode(text) from public, anon;
revoke all on function public.portail_admin_inscription_traiter(uuid, text) from public, anon;
revoke all on function public.portail_admin_inscription_autoriser(text, boolean) from public, anon;
grant execute on function public.portail_admin_inscriptions() to authenticated;
grant execute on function public.portail_admin_inscription_mode(text) to authenticated;
grant execute on function public.portail_admin_inscription_traiter(uuid, text) to authenticated;
grant execute on function public.portail_admin_inscription_autoriser(text, boolean) to authenticated;

-- Le nombre de demandes en attente arrive en direct dans la console admin.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'portail_inscriptions') then
    alter publication supabase_realtime add table public.portail_inscriptions;
  end if;
end $$;
drop policy if exists "inscriptions admin" on public.portail_inscriptions;
create policy "inscriptions admin" on public.portail_inscriptions for select to authenticated using ((select public.portail_is_admin()));
grant select on public.portail_inscriptions to authenticated;

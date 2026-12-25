-- Nido Drive : ouvrir le Drive de la tour (Nextcloud) avec la session Nido, sans deuxième mot de passe.
--
--   Nido demande un billet (drive_billet : session avec double authentification)
--     → le navigateur le porte à la tour → la tour l'échange ici (drive_echanger) → elle ouvre la session du Drive.
--
-- Un billet sert une fois, pendant une minute. La tour ne voit jamais la session Nido ; son jeton « drive » ne sert
-- qu'à échanger un billet, et ce n'est pas celui de l'onglet Serveur : ce jeton-ci vit dans un site visible d'Internet.
-- Aucune table n'est lisible directement. L'adresse de la tour reste ici : jamais dans le dépôt, qui est public.

create table public.drive_tour (
  id boolean primary key default true check (id),   -- une seule tour
  adresse text not null check (adresse ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net$'),
  jeton_hash text not null,
  declaree_le timestamptz not null default now()
);
create table public.drive_comptes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  compte text not null unique check (compte ~ '^[a-z0-9][a-z0-9_-]{0,30}$'),   -- nom du compte dans Nextcloud
  donne_le timestamptz not null default now()
);
create table public.drive_billets (
  code_hash text primary key,
  user_id uuid not null references public.drive_comptes (user_id) on delete cascade,
  cree_le timestamptz not null default now()
);
create index drive_billets_user on public.drive_billets (user_id);
alter table public.drive_tour enable row level security;
alter table public.drive_comptes enable row level security;
alter table public.drive_billets enable row level security;
revoke all on public.drive_tour, public.drive_comptes, public.drive_billets from anon, authenticated;

-- La porte d’entrée de Nido est-elle passée ? Commune à toutes les applis : si la règle change, seul ce corps change.
-- Créée seulement si elle manque : la porte blindée (migration porte_blindee) a sa propre règle, plus stricte, à garder.
do $si_absente$
begin
  if to_regprocedure('public.nido_porte_passee()') is null then
    create function public.nido_porte_passee() returns boolean
      language sql stable security definer set search_path = '' as $$
      select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    $$;
    revoke all on function public.nido_porte_passee() from public, anon, authenticated, service_role;
  end if;
end $si_absente$;

-- Ce que l'écran affiche. L'adresse n'est donnée qu'aux personnes qui ont un compte.
create function public.drive_vue() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'installe', exists (select 1 from public.drive_tour),
    'porte', public.nido_porte_passee(),
    'compte', c.compte,
    'adresse', case when c.compte is not null then (select adresse from public.drive_tour) end,
    'tour', case when c.compte is not null then public.serveur_situation() end)
  from (select 1) x left join public.drive_comptes c on c.user_id = (select auth.uid())
$$;

create function public.drive_billet() returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.nido_porte_passee() then raise exception 'double authentification nécessaire'; end if;
  if not exists (select 1 from public.drive_comptes where user_id = moi)
     or exists (select 1 from public.portail_app_blocks where user_id = moi and app_id = 'drive') then
    raise exception 'pas de compte Drive';
  end if;
  delete from public.drive_billets where cree_le < now() - interval '1 minute';
  if (select count(*) from public.drive_billets where user_id = moi) >= 20 then raise exception 'trop de demandes, réessaie dans une minute'; end if;
  insert into public.drive_billets (code_hash, user_id) values (public.serveur_hash(code), moi);
  return code;
end $$;

-- La tour s'annonce (avec son jeton de l'onglet Serveur) et reçoit son jeton « drive ». Le compte créé à
-- l'installation est celui de l'administrateur. La vignette apparaît.
create function public.drive_declarer(p_jeton text, p_adresse text, p_compte text) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  jeton text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.serveur_tour where jeton_hash = public.serveur_hash(p_jeton)) then
    raise exception 'tour inconnue' using errcode = '28000';
  end if;
  insert into public.drive_tour (adresse, jeton_hash) values (lower(p_adresse), public.serveur_hash(jeton))
    on conflict (id) do update set adresse = excluded.adresse, jeton_hash = excluded.jeton_hash, declaree_le = now();
  insert into public.drive_comptes (user_id, compte)
    select user_id, p_compte from public.portail_admins order by created_at limit 1
    on conflict do nothing;
  update public.portail_apps set actif = true where id = 'drive';
  return jeton;
end $$;

create function public.drive_echanger(p_jeton text, p_billet text) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare c text;
begin
  if not exists (select 1 from public.drive_tour where jeton_hash = public.serveur_hash(p_jeton)) then
    raise exception 'tour inconnue' using errcode = '28000';
  end if;
  with b as (delete from public.drive_billets where code_hash = public.serveur_hash(p_billet) returning user_id, cree_le)
  select k.compte into c from b join public.drive_comptes k using (user_id) where b.cree_le > now() - interval '1 minute';
  return c;  -- null : billet inconnu, déjà utilisé ou trop vieux
end $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'drive\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname in ('drive_declarer', 'drive_echanger') then execute format('grant execute on function %s to anon', f.sig);
    else execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

-- Cachée tant que la tour ne s'est pas annoncée.
insert into public.portail_apps (id, nom, atelier, description, adresse, icone, couleur, couleur_claire, miniature, categorie, ordre, actif) values
 ('drive', 'Nido Drive', 'Mes fichiers', 'Tes fichiers et tes photos, rangés sur la tour : envoyer, retrouver, partager.',
  '/#drive', '☁️', '#2f7d6b', '#e2f2ed', '/miniatures/drive.svg', 'maison', 65, false)
on conflict (id) do nothing;

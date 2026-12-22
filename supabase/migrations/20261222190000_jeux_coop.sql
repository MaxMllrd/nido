-- Nido Jeux : dix mini-jeux coop à deux, entre amis du Social ou membres d'un même groupe.
--   * un salon par paire de personnes ; celui qui l'a créé est « l'hôte » (son appareil applique les règles) ;
--   * le jeu passe par un canal temps réel PRIVÉ « jeux:<salon> », ouvert aux deux personnes seulement ;
--   * l'état de la partie est rangé ici de temps en temps, pour reprendre après une coupure ;
--   * résultats et trophées sont écrits par des fonctions security definer ; l'API ne fait que lire.
-- Limite connue (comme Parley, S8) : le résultat d'une manche est annoncé par le navigateur de l'hôte.
-- À appliquer APRÈS 20261221130000_social.

-- 1. Tables ------------------------------------------------------------------------------------------------
-- user_id = l'hôte.
create table public.jeux_salons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  invite uuid not null references auth.users (id) on delete cascade,
  -- Dernière invitation : qui l'a envoyée, quand, pour quel jeu. invite_le null = pas d'invitation en attente.
  invite_par uuid references auth.users (id) on delete set null,
  invite_le timestamptz,
  jeu text check (jeu is null or jeu ~ '^[a-z]{2,20}$'),
  version bigint not null default 0,
  etat jsonb check (etat is null or (jsonb_typeof(etat) = 'object' and pg_column_size(etat) < 100000)),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  check (user_id <> invite)
);
create unique index jeux_salons_paire on public.jeux_salons (least(user_id, invite), greatest(user_id, invite));
create index jeux_salons_invite on public.jeux_salons (invite);

-- Une ligne par manche finie, commune aux deux personnes. user_id = l'hôte, qui l'a enregistrée.
create table public.jeux_resultats (
  id uuid primary key,
  salon uuid not null references public.jeux_salons (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  jeu text not null check (jeu ~ '^[a-z]{2,20}$'),
  niveau smallint not null check (niveau between 0 and 50),
  gagne boolean not null,
  etoiles smallint not null check (etoiles between 0 and 3),
  score int not null check (score between -100000 and 100000),
  duree_s int not null check (duree_s between 0 and 86400),
  cree_le timestamptz not null default now()
);
create index jeux_resultats_salon on public.jeux_resultats (salon, jeu, niveau);
create index jeux_resultats_user on public.jeux_resultats (user_id);

alter table public.jeux_salons enable row level security;
alter table public.jeux_resultats enable row level security;
revoke all on public.jeux_salons, public.jeux_resultats from anon, authenticated;
grant select on public.jeux_salons, public.jeux_resultats to authenticated;

-- 2. Droits --------------------------------------------------------------------------------------------------
-- Jouer ensemble : amis ou dans un même groupe, et aucun blocage.
create or replace function public.jeux_peut_jouer(p_autre uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and p_autre <> (select auth.uid())
     and not public.social_bloque_entre((select auth.uid()), p_autre)
     and (public.social_sont_amis(p_autre) or public.core_meme_groupe(p_autre))
$$;

create or replace function public.jeux_acces(p_salon uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jeux_salons s
                 where s.id = p_salon and (select auth.uid()) in (s.user_id, s.invite)
                   and public.jeux_peut_jouer(case when s.user_id = (select auth.uid()) then s.invite else s.user_id end))
$$;

-- Nom de canal → droit. Un nom mal formé donne false (pas d'erreur de conversion).
create or replace function public.jeux_acces_canal(p_canal text) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if p_canal is null or p_canal !~ '^jeux:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.jeux_acces(substr(p_canal, 6)::uuid);
end $$;

create policy "mes salons de jeu" on public.jeux_salons for select to authenticated
  using ((select auth.uid()) in (user_id, invite)
         and not exists (select 1 from public.social_blocages b
                         where b.user_id = (select auth.uid()) and b.bloque in (jeux_salons.user_id, jeux_salons.invite)));
create policy "mes résultats de jeu" on public.jeux_resultats for select to authenticated
  using ((select public.jeux_acces(salon)));

-- Canal temps réel privé : écouter et émettre (messages et présence) seulement dans ses salons.
create policy "jeux : écouter son salon" on realtime.messages for select to authenticated
  using (extension in ('broadcast', 'presence') and (select public.jeux_acces_canal((select realtime.topic()))));
create policy "jeux : émettre dans son salon" on realtime.messages for insert to authenticated
  with check (extension in ('broadcast', 'presence') and (select public.jeux_acces_canal((select realtime.topic()))));

-- 3. Salons ----------------------------------------------------------------------------------------------------
-- Une invitation compte pendant une heure.
create or replace function public.jeux_partenaires()
  returns table (user_id uuid, nom text, avatar text, ami boolean, salon uuid, invitation boolean, jeu text, manches int, dernier timestamptz)
  language sql stable security definer set search_path = '' as $$
  with moi as (select auth.uid() as id),
  gens as (
    select case when a.user_id = moi.id then a.destinataire else a.user_id end as id, true as ami
    from public.social_amities a, moi where a.statut = 'acceptee' and moi.id in (a.user_id, a.destinataire)
    union all
    select b.user_id, false from moi join public.core_membres a on a.user_id = moi.id
    join public.core_membres b on b.groupe_id = a.groupe_id and b.user_id <> moi.id
  ),
  g as (select gens.id, bool_or(gens.ami) as ami from gens group by gens.id)
  select g.id, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), p.avatar, g.ami, s.id,
         coalesce(s.invite_par = g.id and s.invite_le > now() - interval '1 hour', false), s.jeu,
         (select count(*)::int from public.jeux_resultats r where r.salon = s.id), s.maj_le
  from g cross join moi
  left join public.portail_profiles p on p.user_id = g.id
  left join public.jeux_salons s on least(s.user_id, s.invite) = least(g.id, moi.id) and greatest(s.user_id, s.invite) = greatest(g.id, moi.id)
  where not public.social_bloque_entre(moi.id, g.id)
  order by 6 desc, s.maj_le desc nulls last, g.ami desc, 2
$$;

-- Ouvre le salon à deux (le crée au besoin) et prévient l'autre, sauf si c'est lui qui vient d'inviter.
create or replace function public.jeux_ouvrir(p_autre uuid, p_jeu text default null) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); s public.jeux_salons;
begin
  if moi is null then raise exception 'non connecté'; end if;
  if p_autre is null or not public.jeux_peut_jouer(p_autre) then raise exception 'tu ne peux jouer qu''avec un ami ou un membre de tes groupes'; end if;
  insert into public.jeux_salons (user_id, invite) values (moi, p_autre)
  on conflict (least(user_id, invite), greatest(user_id, invite)) do nothing;
  select * into s from public.jeux_salons
   where least(user_id, invite) = least(moi, p_autre) and greatest(user_id, invite) = greatest(moi, p_autre) for update;
  if s.invite_par = p_autre and s.invite_le > now() - interval '1 hour' then
    update public.jeux_salons set invite_le = null where id = s.id;  -- je réponds à son invitation
  else
    update public.jeux_salons set invite_par = moi, invite_le = now(), jeu = coalesce(p_jeu, s.jeu) where id = s.id;
  end if;
  return s.id;
end $$;

-- L'autre est arrivé, ou je décline : plus d'invitation affichée.
create or replace function public.jeux_invitation_vue(p_salon uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  update public.jeux_salons set invite_le = null where id = p_salon and invite_le is not null;
end $$;

create or replace function public.jeux_salon(p_salon uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare moi uuid := auth.uid(); s public.jeux_salons; lui uuid; p public.portail_profiles;
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  select * into s from public.jeux_salons where id = p_salon;
  lui := case when s.user_id = moi then s.invite else s.user_id end;
  select * into p from public.portail_profiles where user_id = lui;
  return jsonb_build_object('id', s.id, 'hote', s.user_id = moi, 'autre', lui, 'jeu', s.jeu, 'etat', s.etat,
    'nom', coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), 'avatar', p.avatar);
end $$;

-- L'hôte range la partie. Une version plus ancienne ne remplace jamais une plus récente.
create or replace function public.jeux_sauver(p_salon uuid, p_version bigint, p_jeu text, p_etat jsonb) returns boolean
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  update public.jeux_salons set version = p_version, etat = p_etat, jeu = coalesce(p_jeu, jeu), maj_le = now()
   where id = p_salon and user_id = auth.uid() and p_version > version;
  return found;
end $$;

-- 4. Résultats et trophées -----------------------------------------------------------------------------------------
insert into public.social_trophees (code, appli, titre, description, emoji, ordre) values
  ('jeux_premiere',   'jeux', 'Joueur deux',        'Finir une première partie à deux.',                  '🎮', 40),
  ('jeux_dix',        'jeux', 'Duo de choc',        'Gagner 10 parties à deux.',                          '⚡', 41),
  ('jeux_bombe',      'jeux', 'Sang-froid',         'Désamorcer une bombe avec trois étoiles.',           '💣', 42),
  ('jeux_ames',       'jeux', 'Âmes sœurs',         'Tomber d''accord au moins 8 fois sur 10 au quiz.',   '💞', 43),
  ('jeux_portails',   'jeux', 'De l''autre côté',   'Finir tous les niveaux de Portails.',                '🌀', 44),
  ('jeux_fil',        'jeux', 'Fil rouge',          'Finir tous les niveaux de Fil Rouge.',               '🧶', 45),
  ('jeux_tous',       'jeux', 'Touche-à-tout',      'Gagner au moins une fois à chacun des 10 jeux.',     '🎪', 46)
on conflict (code) do nothing;

create or replace function public.jeux_terminer(p_salon uuid, p_manche uuid, p_jeu text, p_niveau int, p_gagne boolean,
  p_etoiles int, p_score int, p_duree int) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); s public.jeux_salons; qui uuid; codes text[] := array['jeux_premiere']; c text; n int;
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  select * into s from public.jeux_salons where id = p_salon;
  if s.user_id <> moi then raise exception 'seul l''hôte enregistre le résultat'; end if;
  if p_jeu not in ('desamorceur', 'moities', 'fil', 'portails', 'interrupteurs', 'cuisine', 'miroir', 'guide', 'construis', 'quiz') then
    raise exception 'jeu inconnu';
  end if;
  if (select count(*) from public.jeux_resultats where salon = p_salon and cree_le > now() - interval '1 day') >= 500 then
    raise exception 'trop de parties aujourd''hui';
  end if;
  -- La même manche envoyée deux fois (coupure réseau) ne compte qu'une fois.
  insert into public.jeux_resultats (id, salon, user_id, jeu, niveau, gagne, etoiles, score, duree_s)
  values (p_manche, p_salon, moi, p_jeu, p_niveau, p_gagne, case when p_gagne then p_etoiles else 0 end, p_score, p_duree)
  on conflict (id) do nothing;
  if not found then return false; end if;

  select count(*) into n from public.jeux_resultats where salon = p_salon and gagne;
  if n >= 10 then codes := codes || 'jeux_dix'::text; end if;
  -- Trois étoiles au Désamorceur = aucune erreur et du temps d'avance ; au quiz = au moins 8 accords.
  if p_gagne and p_etoiles = 3 and p_jeu = 'desamorceur' then codes := codes || 'jeux_bombe'::text; end if;
  if p_gagne and p_etoiles = 3 and p_jeu = 'quiz' then codes := codes || 'jeux_ames'::text; end if;
  if p_gagne and p_jeu in ('portails', 'fil')
     and (select count(distinct niveau) from public.jeux_resultats where salon = p_salon and jeu = p_jeu and gagne) >= 6 then
    codes := codes || ('jeux_' || p_jeu);
  end if;
  if (select count(distinct jeu) from public.jeux_resultats where salon = p_salon and gagne) >= 10 then codes := codes || 'jeux_tous'::text; end if;
  foreach qui in array array[s.user_id, s.invite] loop
    foreach c in array codes loop
      perform public.social_attribuer(qui, c, jsonb_build_object('salon', p_salon));
    end loop;
  end loop;
  return true;
end $$;

-- Meilleurs résultats du duo, par jeu et niveau.
create or replace function public.jeux_bilan(p_salon uuid)
  returns table (jeu text, niveau int, parties int, victoires int, etoiles int, score int, duree_s int)
  language sql stable security definer set search_path = '' as $$
  select r.jeu, r.niveau::int, count(*)::int, (count(*) filter (where r.gagne))::int, max(r.etoiles)::int, max(r.score), min(r.duree_s) filter (where r.gagne)
  from public.jeux_resultats r
  where r.salon = p_salon and public.jeux_acces(p_salon)
  group by r.jeu, r.niveau
$$;

-- 5. Droits d'exécution ------------------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'jeux_peut_jouer(uuid)', 'jeux_acces(uuid)', 'jeux_acces_canal(text)', 'jeux_partenaires()', 'jeux_ouvrir(uuid, text)',
    'jeux_invitation_vue(uuid)', 'jeux_salon(uuid)', 'jeux_sauver(uuid, bigint, text, jsonb)',
    'jeux_terminer(uuid, uuid, text, int, boolean, int, int, int)', 'jeux_bilan(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6. Direct : l'invitation s'affiche tout de suite. L'état de la partie passe par le canal privé, pas par ici :
-- on ne publie que les colonnes de l'invitation (moins de trafic).
do $$ begin
  alter publication supabase_realtime add table public.jeux_salons (id, user_id, invite, invite_par, invite_le, jeu);
exception when duplicate_object then null; end $$;

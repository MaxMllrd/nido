-- Nido Social : amis, discussions privées en direct, blocage, signalement, trophées.
-- Règles (comme Nido Core) :
--   * pas d'annuaire : on ne trouve quelqu'un que par son code ami (qu'il donne lui-même)
--     ou parce qu'on partage déjà un groupe avec lui ;
--   * on ne parle qu'à ses amis ; un blocage coupe tout, dans les deux sens, sans prévenir l'autre ;
--   * toutes les écritures passent par des fonctions security definer ; l'API ne fait que lire ;
--   * la colonne user_id désigne toujours la personne qui agit (l'export RGPD la reprend tout seul).

-- 1. Tables ------------------------------------------------------------------------------------------
create table public.social_profils (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z2-9]{4}-[A-Z2-9]{4}$'),
  demandes_ouvertes boolean not null default true,
  maj_le timestamptz not null default now()
);

-- Une ligne par paire de personnes. user_id = qui a demandé.
create table public.social_amities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  destinataire uuid not null references auth.users (id) on delete cascade,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'acceptee', 'refusee')),
  masquee_demandeur boolean not null default false,
  cree_le timestamptz not null default now(),
  repondu_le timestamptz,
  check (user_id <> destinataire)
);
create unique index social_amities_paire on public.social_amities (least(user_id, destinataire), greatest(user_id, destinataire));
create index social_amities_dest on public.social_amities (destinataire);

create table public.social_blocages (
  user_id uuid not null references auth.users (id) on delete cascade,
  bloque uuid not null references auth.users (id) on delete cascade,
  cree_le timestamptz not null default now(),
  primary key (user_id, bloque),
  check (user_id <> bloque)
);
create index social_blocages_bloque on public.social_blocages (bloque);

-- user_id = l'expéditeur.
create table public.social_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  destinataire uuid not null references auth.users (id) on delete cascade,
  texte text not null check (length(texte) between 1 and 2000),
  cree_le timestamptz not null default now(),
  lu_le timestamptz,
  check (user_id <> destinataire)
);
create index social_messages_conv on public.social_messages (least(user_id, destinataire), greatest(user_id, destinataire), id desc);
create index social_messages_non_lus on public.social_messages (destinataire) where lu_le is null;

-- user_id = l'auteur du signalement. Le texte du message signalé est copié : l'admin voit la preuve
-- sans pouvoir lire les discussions.
create table public.social_signalements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  cible uuid references auth.users (id) on delete set null,
  message_id bigint,
  texte_message text,
  motif text not null check (motif in ('harcelement', 'spam', 'contenu_choquant', 'usurpation', 'autre')),
  details text check (length(details) <= 1000),
  statut text not null default 'ouvert' check (statut in ('ouvert', 'traite')),
  cree_le timestamptz not null default now(),
  traite_le timestamptz,
  traite_par uuid references auth.users (id) on delete set null
);

create table public.social_trophees (
  code text primary key,
  appli text not null,
  titre text not null,
  description text not null,
  emoji text not null,
  ordre int not null default 0
);

create table public.social_trophees_obtenus (
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null references public.social_trophees (code) on delete cascade,
  obtenu_le timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb,
  primary key (user_id, code)
);

insert into public.social_trophees (code, appli, titre, description, emoji, ordre) values
  ('premier_ami',             'social', 'Premier ami',          'Avoir un premier ami sur Nido.',                                   '🤝', 10),
  ('entoure',                 'social', 'Bien entouré',         'Avoir 5 amis.',                                                    '🫶', 11),
  ('premier_message',         'social', 'Premier mot',          'Envoyer un premier message.',                                      '💬', 12),
  ('parley_premiere_enquete', 'parley', 'Première enquête',     'Terminer un premier interrogatoire dans Parley.',                  '🕵️', 20),
  ('parley_coupable',         'parley', 'Coupable démasqué',    'Accuser le bon suspect dans Parley.',                              '⚖️', 21),
  ('parley_moins_10',         'parley', 'Fin limier',           'Trouver le coupable en moins de 10 questions.',                    '🔎', 22),
  ('parley_moins_5',          'parley', 'Sherlock',             'Trouver le coupable en 5 questions ou moins.',                     '🎩', 23),
  ('parley_detective',        'parley', 'Détective confirmé',   'Trouver le coupable dans 10 enquêtes.',                            '🏅', 24),
  ('parley_serie_7',          'parley', 'Une semaine d''anglais', 'Jouer à Parley 7 jours de suite.',                              '🔥', 25);

alter table public.social_profils enable row level security;
alter table public.social_amities enable row level security;
alter table public.social_blocages enable row level security;
alter table public.social_messages enable row level security;
alter table public.social_signalements enable row level security;
alter table public.social_trophees enable row level security;
alter table public.social_trophees_obtenus enable row level security;

revoke all on public.social_profils, public.social_amities, public.social_blocages, public.social_messages,
  public.social_signalements, public.social_trophees, public.social_trophees_obtenus from anon, authenticated;
grant select on public.social_profils, public.social_amities, public.social_blocages, public.social_messages,
  public.social_trophees, public.social_trophees_obtenus to authenticated;
-- social_signalements : aucune lecture directe (l'auteur et l'admin passent par des fonctions).

-- 2. Fonctions de droits ---------------------------------------------------------------------------
create or replace function public.social_bloque_entre(p_a uuid, p_b uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_blocages
                 where (user_id = p_a and bloque = p_b) or (user_id = p_b and bloque = p_a))
$$;

create or replace function public.social_sont_amis(p_autre uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.social_amities
                 where statut = 'acceptee'
                   and ((user_id = (select auth.uid()) and destinataire = p_autre)
                     or (destinataire = (select auth.uid()) and user_id = p_autre)))
$$;

-- 3. Policies de lecture -----------------------------------------------------------------------------
create policy "mon profil social" on public.social_profils for select to authenticated
  using (user_id = (select auth.uid()));
-- Une demande refusée reste invisible pour qui l'a reçue ; celui qui l'a envoyée lit la ligne
-- mais l'écran la montre « en attente » (refus silencieux, voir social_mes_relations).
create policy "mes amitiés" on public.social_amities for select to authenticated
  using (user_id = (select auth.uid()) or (destinataire = (select auth.uid()) and statut <> 'refusee'));
create policy "mes blocages" on public.social_blocages for select to authenticated
  using (user_id = (select auth.uid()));
-- Mes messages, sauf ceux d'une personne que j'ai bloquée.
create policy "mes discussions" on public.social_messages for select to authenticated
  using ((user_id = (select auth.uid()) or destinataire = (select auth.uid()))
         and not exists (select 1 from public.social_blocages b where b.user_id = (select auth.uid())
                         and b.bloque in (social_messages.user_id, social_messages.destinataire)));
create policy "catalogue des trophées" on public.social_trophees for select to authenticated using (true);
create policy "mes trophées et ceux de mes amis" on public.social_trophees_obtenus for select to authenticated
  using (user_id = (select auth.uid()) or (select public.social_sont_amis(user_id)));

-- 4. Trophées : attribution réservée au serveur ------------------------------------------------------
create or replace function public.social_attribuer(p_user uuid, p_code text, p_details jsonb default '{}') returns void
  language sql security definer set search_path = '' as $$
  insert into public.social_trophees_obtenus (user_id, code, details) values (p_user, p_code, coalesce(p_details, '{}'))
  on conflict do nothing
$$;

-- 5. Code ami ----------------------------------------------------------------------------------------
create or replace function public.social_generer_code() returns text
  language plpgsql volatile set search_path = '' as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text := ''; i int;
begin
  for i in 1..8 loop
    c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    if i = 4 then c := c || '-'; end if;
  end loop;
  return c;
end $$;

-- Mon code et mes réglages (créés au premier appel).
create or replace function public.social_mon_profil() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); p public.social_profils; essai int := 0;
begin
  if moi is null then raise exception 'non connecté'; end if;
  select * into p from public.social_profils where user_id = moi;
  while p.user_id is null loop
    essai := essai + 1;
    begin
      insert into public.social_profils (user_id, code) values (moi, public.social_generer_code()) returning * into p;
    exception when unique_violation then
      select * into p from public.social_profils where user_id = moi;
      if essai > 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('code', p.code, 'demandes_ouvertes', p.demandes_ouvertes);
end $$;

create or replace function public.social_nouveau_code() returns text
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); c text; essai int := 0;
begin
  perform public.social_mon_profil();
  loop
    essai := essai + 1;
    begin
      update public.social_profils set code = public.social_generer_code(), maj_le = now() where user_id = moi returning code into c;
      exit;
    exception when unique_violation then
      if essai > 5 then raise; end if;
    end;
  end loop;
  perform public.core_journaliser('social_code_change');
  return c;
end $$;

create or replace function public.social_regler(p_demandes_ouvertes boolean) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.social_mon_profil();
  update public.social_profils set demandes_ouvertes = coalesce(p_demandes_ouvertes, true), maj_le = now() where user_id = auth.uid();
end $$;

-- 6. Demandes d'ami ----------------------------------------------------------------------------------
create or replace function public.social_demander_a(p_cible uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); existante public.social_amities;
begin
  if moi is null then raise exception 'non connecté'; end if;
  if p_cible is null or p_cible = moi then raise exception 'demande impossible'; end if;
  -- Bloqué dans un sens ou dans l'autre : on ne dit pas pourquoi.
  if public.social_bloque_entre(moi, p_cible) then raise exception 'demande impossible'; end if;
  select * into existante from public.social_amities
   where least(user_id, destinataire) = least(moi, p_cible) and greatest(user_id, destinataire) = greatest(moi, p_cible);
  if existante.id is not null then
    -- Il m'avait déjà demandé : on accepte directement.
    if existante.statut = 'en_attente' and existante.destinataire = moi then
      perform public.social_repondre(existante.id, true);
      return;
    end if;
    if existante.statut = 'acceptee' then raise exception 'vous êtes déjà amis'; end if;
    if existante.user_id = moi then
      update public.social_amities set masquee_demandeur = false where id = existante.id;
      return;  -- déjà envoyée (ou refusée en silence) : rien de plus
    end if;
    -- Je lui avais refusé une demande qu'il attend encore : il est d'accord, on devient amis.
    if not existante.masquee_demandeur then
      update public.social_amities set statut = 'en_attente' where id = existante.id;
      perform public.social_repondre(existante.id, true);
      return;
    end if;
    -- Il avait retiré sa demande : la mienne la remplace.
    delete from public.social_amities where id = existante.id;
  end if;
  if (select count(*) from public.social_amities where user_id = moi and cree_le > now() - interval '1 day') >= 20 then
    raise exception 'trop de demandes aujourd''hui, réessaie demain';
  end if;
  insert into public.social_amities (user_id, destinataire) values (moi, p_cible);
  perform public.core_journaliser('social_demande');
end $$;

-- Par code ami. Un code inconnu, ou une personne qui n'accepte pas de demandes, donnent la même réponse.
-- Les essais ratés sont comptés (pas plus de 10 par heure) pour empêcher de deviner des codes :
-- un code introuvable renvoie false au lieu d'une erreur, sinon l'erreur annulerait aussi le comptage.
create or replace function public.social_demander_par_code(p_code text) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); cible uuid; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if moi is null then raise exception 'non connecté'; end if;
  if (select count(*) from public.core_journal where user_id = moi and action = 'social_code_inconnu'
      and cree_le > now() - interval '1 hour') >= 10 then
    raise exception 'trop d''essais, réessaie dans une heure';
  end if;
  if length(c) = 8 then c := substr(c, 1, 4) || '-' || substr(c, 5, 4); end if;
  select user_id into cible from public.social_profils where code = c and demandes_ouvertes;
  if cible is null or cible = moi then
    perform public.core_journaliser('social_code_inconnu');
    return false;
  end if;
  perform public.social_demander_a(cible);
  return true;
end $$;

-- À quelqu'un d'un de mes groupes (sans code).
create or replace function public.social_demander_membre(p_user uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user = auth.uid() or not public.core_meme_groupe(p_user) then raise exception 'demande impossible'; end if;
  perform public.social_demander_a(p_user);
end $$;

create or replace function public.social_repondre(p_amitie uuid, p_accepter boolean) returns void
  language plpgsql security definer set search_path = '' as $$
declare a public.social_amities; moi uuid := auth.uid(); n int;
begin
  select * into a from public.social_amities where id = p_amitie and destinataire = moi and statut = 'en_attente';
  if a.id is null then raise exception 'demande introuvable'; end if;
  update public.social_amities set statut = case when p_accepter then 'acceptee' else 'refusee' end, repondu_le = now() where id = a.id;
  perform public.core_journaliser(case when p_accepter then 'social_ami_accepte' else 'social_ami_refuse' end);
  if p_accepter then
    perform public.social_attribuer(moi, 'premier_ami');
    perform public.social_attribuer(a.user_id, 'premier_ami');
    foreach moi in array array[a.destinataire, a.user_id] loop
      select count(*) into n from public.social_amities where statut = 'acceptee' and moi in (user_id, destinataire);
      if n >= 5 then perform public.social_attribuer(moi, 'entoure'); end if;
    end loop;
  end if;
end $$;

-- Annuler une demande envoyée, ou retirer un ami (l'historique des messages reste chez chacun).
create or replace function public.social_retirer(p_autre uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); a public.social_amities;
begin
  select * into a from public.social_amities
   where least(user_id, destinataire) = least(moi, p_autre) and greatest(user_id, destinataire) = greatest(moi, p_autre);
  if a.id is null or (a.statut = 'refusee' and a.destinataire = moi) then raise exception 'relation introuvable'; end if;
  if a.statut = 'refusee' then
    -- Refus silencieux : la ligne reste (sinon on pourrait redemander en boucle), elle disparaît juste de l'écran.
    update public.social_amities set masquee_demandeur = true where id = a.id;
  else
    delete from public.social_amities where id = a.id;
  end if;
  perform public.core_journaliser('social_retire');
end $$;

-- 7. Blocage et signalement -----------------------------------------------------------------------------
create or replace function public.social_bloquer(p_autre uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid();
begin
  if moi is null or p_autre is null or p_autre = moi then raise exception 'blocage impossible'; end if;
  insert into public.social_blocages (user_id, bloque) values (moi, p_autre) on conflict do nothing;
  delete from public.social_amities
   where least(user_id, destinataire) = least(moi, p_autre) and greatest(user_id, destinataire) = greatest(moi, p_autre);
  perform public.core_journaliser('social_bloque');
end $$;

create or replace function public.social_debloquer(p_autre uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_blocages where user_id = auth.uid() and bloque = p_autre;
  perform public.core_journaliser('social_debloque');
end $$;

-- Personnes que j'ai bloquées (prénom et avatar seulement).
create or replace function public.social_mes_blocages()
  returns table (user_id uuid, nom text, avatar text, depuis timestamptz)
  language sql stable security definer set search_path = '' as $$
  select b.bloque, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), p.avatar, b.cree_le
  from public.social_blocages b left join public.portail_profiles p on p.user_id = b.bloque
  where b.user_id = (select auth.uid())
  order by b.cree_le desc
$$;

create or replace function public.social_signaler(p_cible uuid, p_motif text, p_details text default null,
  p_message bigint default null, p_bloquer boolean default true) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); sid uuid; texte text;
begin
  if moi is null or p_cible is null or p_cible = moi then raise exception 'signalement impossible'; end if;
  -- On ne signale que quelqu'un avec qui on a eu un lien (demande, amitié, message, blocage).
  if not exists (select 1 from public.social_amities where moi in (user_id, destinataire) and p_cible in (user_id, destinataire))
     and not exists (select 1 from public.social_messages where moi in (user_id, destinataire) and p_cible in (user_id, destinataire))
     and not exists (select 1 from public.social_blocages where user_id = moi and bloque = p_cible) then
    raise exception 'signalement impossible';
  end if;
  if (select count(*) from public.social_signalements where user_id = moi and cree_le > now() - interval '1 day') >= 10 then
    raise exception 'trop de signalements aujourd''hui';
  end if;
  if p_message is not null then
    select m.texte into texte from public.social_messages m
     where m.id = p_message and m.user_id = p_cible and m.destinataire = moi;
    if texte is null then raise exception 'message introuvable'; end if;
  end if;
  insert into public.social_signalements (user_id, cible, message_id, texte_message, motif, details)
  values (moi, p_cible, p_message, texte, p_motif, nullif(trim(coalesce(p_details, '')), '')) returning id into sid;
  if coalesce(p_bloquer, true) then perform public.social_bloquer(p_cible); end if;
  perform public.core_journaliser('social_signale', 'signalement', sid::text);
  return sid;
end $$;

-- Admin (double authentification) : signalements, avec prénom et e-mail des deux personnes.
create or replace function public.social_admin_signalements()
  returns table (id uuid, cree_le timestamptz, statut text, motif text, details text, texte_message text,
                 auteur uuid, auteur_nom text, auteur_email text, cible uuid, cible_nom text, cible_email text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur (double authentification)'; end if;
  return query
  select s.id, s.cree_le, s.statut, s.motif, s.details, s.texte_message,
         s.user_id, coalesce(nullif(pa.surnom, ''), nullif(pa.prenom, ''), ''), ua.email::text,
         s.cible, coalesce(nullif(pc.surnom, ''), nullif(pc.prenom, ''), ''), uc.email::text
  from public.social_signalements s
  left join auth.users ua on ua.id = s.user_id left join public.portail_profiles pa on pa.user_id = s.user_id
  left join auth.users uc on uc.id = s.cible left join public.portail_profiles pc on pc.user_id = s.cible
  order by (s.statut = 'ouvert') desc, s.cree_le desc
  limit 200;
end $$;

create or replace function public.social_admin_traiter(p_signalement uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur (double authentification)'; end if;
  update public.social_signalements set statut = 'traite', traite_le = now(), traite_par = auth.uid() where id = p_signalement;
end $$;

-- 8. Messages ----------------------------------------------------------------------------------------------
create or replace function public.social_envoyer(p_a uuid, p_texte text) returns bigint
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); mid bigint; t text := trim(coalesce(p_texte, ''));
begin
  if moi is null then raise exception 'non connecté'; end if;
  if t = '' then raise exception 'message vide'; end if;
  if length(t) > 2000 then raise exception 'message trop long (2000 caractères au plus)'; end if;
  if not public.social_sont_amis(p_a) or public.social_bloque_entre(moi, p_a) then
    raise exception 'tu ne peux écrire qu''à tes amis';
  end if;
  if (select count(*) from public.social_messages where user_id = moi and cree_le > now() - interval '1 minute') >= 30 then
    raise exception 'doucement : trop de messages en une minute';
  end if;
  if (select count(*) from public.social_messages where user_id = moi and cree_le > now() - interval '1 day') >= 1000 then
    raise exception 'limite de messages du jour atteinte';
  end if;
  insert into public.social_messages (user_id, destinataire, texte) values (moi, p_a, t) returning id into mid;
  perform public.social_attribuer(moi, 'premier_message');
  return mid;
end $$;

create or replace function public.social_marquer_lus(p_de uuid) returns int
  language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.social_messages set lu_le = now() where destinataire = auth.uid() and user_id = p_de and lu_le is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- Effacer un de mes messages (pour les deux personnes).
create or replace function public.social_effacer_message(p_message bigint) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  delete from public.social_messages where id = p_message and user_id = auth.uid();
  if not found then raise exception 'message introuvable'; end if;
end $$;

-- 9. Ce que l'écran affiche ----------------------------------------------------------------------------------
-- Mes amis, demandes reçues et envoyées : prénom (ou surnom) et avatar, rien d'autre.
create or replace function public.social_mes_relations()
  returns table (amitie uuid, user_id uuid, nom text, avatar text, etat text, depuis timestamptz,
                 non_lus int, dernier_message timestamptz, apercu text)
  language sql stable security definer set search_path = '' as $$
  with moi as (select auth.uid() as id),
  r as (
    select a.id, case when a.user_id = moi.id then a.destinataire else a.user_id end as autre,
           case when a.statut = 'acceptee' then 'ami'
                when a.user_id = moi.id then 'envoyee'  -- y compris refusée : le refus reste silencieux
                else 'recue' end as etat,
           coalesce(a.repondu_le, a.cree_le) as depuis
    from public.social_amities a, moi
    where (a.user_id = moi.id and not (a.statut = 'refusee' and a.masquee_demandeur))
       or (a.destinataire = moi.id and a.statut <> 'refusee')
  )
  select r.id, r.autre, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), p.avatar, r.etat, r.depuis,
         (select count(*)::int from public.social_messages m, moi where m.destinataire = moi.id and m.user_id = r.autre and m.lu_le is null),
         d.cree_le, left(d.texte, 80)
  from r
  left join public.portail_profiles p on p.user_id = r.autre
  left join lateral (
    select m.cree_le, m.texte from public.social_messages m, moi
    where r.etat = 'ami' and least(m.user_id, m.destinataire) = least(moi.id, r.autre)
      and greatest(m.user_id, m.destinataire) = greatest(moi.id, r.autre)
    order by m.id desc limit 1) d on true
  order by d.cree_le desc nulls last, r.depuis desc
$$;

-- Personnes de mes groupes à qui je peux demander directement.
create or replace function public.social_suggestions()
  returns table (user_id uuid, nom text, avatar text)
  language sql stable security definer set search_path = '' as $$
  select distinct on (b.user_id) b.user_id, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Membre'), p.avatar
  from public.core_membres a
  join public.core_membres b on b.groupe_id = a.groupe_id and b.user_id <> a.user_id
  left join public.portail_profiles p on p.user_id = b.user_id
  where a.user_id = (select auth.uid())
    and not exists (select 1 from public.social_amities s
                    where least(s.user_id, s.destinataire) = least(a.user_id, b.user_id)
                      and greatest(s.user_id, s.destinataire) = greatest(a.user_id, b.user_id))
    and not public.social_bloque_entre(a.user_id, b.user_id)
  order by b.user_id
$$;

-- 10. Trophées automatiques ------------------------------------------------------------------------------
-- Parley, interrogatoire : à la fin d'une partie, le serveur recompte lui-même les questions posées
-- et vérifie dans le scénario que le suspect accusé est bien le coupable.
create or replace function public.social_trophees_parley_partie(g public.parley_games) returns void
  language plpgsql security definer set search_path = '' as $$
declare questions int; juste boolean; n int;
begin
  if g.game_type <> 'interrogation' or g.status <> 'finished' then return; end if;
  perform public.social_attribuer(g.user_id, 'parley_premiere_enquete');
  select count(*) into questions from jsonb_array_elements(coalesce(g.messages, '[]')) m where m ->> 'role' = 'user';
  select coalesce(bool_or((s ->> 'is_culprit')::boolean), false) into juste
  from jsonb_array_elements(coalesce(g.scenario -> 'suspects', '[]')) s
  where s ->> 'id' = g.state ->> 'accused';
  if not juste then return; end if;
  perform public.social_attribuer(g.user_id, 'parley_coupable', jsonb_build_object('partie', g.id, 'questions', questions));
  if questions between 1 and 9 then
    perform public.social_attribuer(g.user_id, 'parley_moins_10', jsonb_build_object('partie', g.id, 'questions', questions));
  end if;
  if questions between 1 and 5 then
    perform public.social_attribuer(g.user_id, 'parley_moins_5', jsonb_build_object('partie', g.id, 'questions', questions));
  end if;
  select count(*) into n from public.parley_games p
  where p.user_id = g.user_id and p.game_type = 'interrogation' and p.status = 'finished'
    and exists (select 1 from jsonb_array_elements(coalesce(p.scenario -> 'suspects', '[]')) s
                where s ->> 'id' = p.state ->> 'accused' and (s ->> 'is_culprit')::boolean);
  if n >= 10 then perform public.social_attribuer(g.user_id, 'parley_detective', jsonb_build_object('enquetes', n)); end if;
end $$;

create or replace function public.social_apres_partie_parley() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'finished' and old.status is distinct from 'finished' then
    perform public.social_trophees_parley_partie(new);
  end if;
  return null;
end $$;
create trigger social_trophees_auto after update of status on public.parley_games
  for each row execute function public.social_apres_partie_parley();

create or replace function public.social_apres_serie_parley() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.streak_current >= 7 then perform public.social_attribuer(new.id, 'parley_serie_7'); end if;
  return null;
end $$;
create trigger social_trophees_auto after update of streak_current on public.parley_profiles
  for each row execute function public.social_apres_serie_parley();

-- Rattrapage : les parties et séries déjà jouées comptent (ajout seulement, rien n'est modifié).
do $$ declare g public.parley_games; begin
  for g in select * from public.parley_games where game_type = 'interrogation' and status = 'finished' order by ended_at loop
    perform public.social_trophees_parley_partie(g);
  end loop;
end $$;
insert into public.social_trophees_obtenus (user_id, code)
select id, 'parley_serie_7' from public.parley_profiles where streak_best >= 7 on conflict do nothing;

-- Trophées d'un ami (ou les miens) : le catalogue complet, avec la date d'obtention.
create or replace function public.social_trophees_de(p_user uuid default null)
  returns table (code text, appli text, titre text, description text, emoji text, obtenu_le timestamptz)
  language sql stable security definer set search_path = '' as $$
  select t.code, t.appli, t.titre, t.description, t.emoji, o.obtenu_le
  from public.social_trophees t
  left join public.social_trophees_obtenus o on o.code = t.code and o.user_id = coalesce(p_user, (select auth.uid()))
  where coalesce(p_user, (select auth.uid())) = (select auth.uid()) or public.social_sont_amis(p_user)
  order by t.ordre
$$;

-- 11. Droits d'exécution ---------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'social_sont_amis(uuid)', 'social_mon_profil()', 'social_nouveau_code()', 'social_regler(boolean)',
    'social_demander_par_code(text)', 'social_demander_membre(uuid)', 'social_repondre(uuid, boolean)', 'social_retirer(uuid)',
    'social_bloquer(uuid)', 'social_debloquer(uuid)', 'social_mes_blocages()', 'social_signaler(uuid, text, text, bigint, boolean)',
    'social_admin_signalements()', 'social_admin_traiter(uuid)', 'social_envoyer(uuid, text)', 'social_marquer_lus(uuid)',
    'social_effacer_message(bigint)', 'social_mes_relations()', 'social_suggestions()', 'social_trophees_de(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array[
    'social_bloque_entre(uuid, uuid)', 'social_attribuer(uuid, text, jsonb)', 'social_generer_code()', 'social_demander_a(uuid)',
    'social_trophees_parley_partie(public.parley_games)', 'social_apres_partie_parley()', 'social_apres_serie_parley()']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- 12. Direct : messages, demandes et trophées arrivent tout de suite (RLS appliquée au direct).
do $$ begin
  alter publication supabase_realtime add table public.social_messages, public.social_amities, public.social_trophees_obtenus;
exception when duplicate_object then null; end $$;

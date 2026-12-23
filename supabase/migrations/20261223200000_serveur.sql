-- Onglet « Serveur » : état et commandes de la tour (serveur maison).
--
-- La tour n'ouvre aucun port : un petit programme (apps/portail/public/tour/nido-tour.py) appelle Nido toutes les
-- 15 secondes, donne son état et repart avec les ordres. Les ordres sont une liste FERMÉE, vérifiée ici et sur la tour.
--
-- Qui voit quoi (décidé ici, pas à l'écran) :
--   admin  : tout, avec double authentification (portail_is_admin()) ;
--   simple : allumée ou éteinte, allumer, éteindre, redémarrer, alerte d'allumage. Accès donné par l'admin (serveur_acces) ;
--   autres : rien.
-- Aucune table n'est lisible directement : tout passe par les fonctions de ce fichier.

-- 1. Tables ---------------------------------------------------------------------------------------
create table public.serveur_tour (
  id boolean primary key default true check (id),      -- une seule tour
  code_hash text, code_expire_le timestamptz,          -- code d'installation, à usage unique
  jeton_hash text, reliee_le timestamptz,              -- seule l'empreinte du jeton de la tour est gardée
  canal text,                                          -- canal ntfy des alertes (tient lieu de mot de passe)
  boot text, demarre_le timestamptz,                   -- démarrage en cours
  dernier_signe timestamptz,
  arret_le timestamptz, arret_raison text,             -- dernier arrêt annoncé, vide si la tour a disparu sans prévenir
  etat jsonb,
  prise_hote text, prise_appareil text, prise_secret uuid   -- prise connectée (clé dans le Vault)
);
insert into public.serveur_tour (id) values (true);

create table public.serveur_acces (
  user_id uuid primary key references auth.users (id) on delete cascade,
  donne_le timestamptz not null default now()
);

create table public.serveur_ordres (
  id bigint generated always as identity primary key,
  action text not null,
  cible text,
  demande_par uuid references auth.users (id) on delete set null,
  cree_le timestamptz not null default now(),
  pas_avant timestamptz not null default now(),
  statut text not null default 'en_attente' check (statut in ('en_attente', 'pris', 'fait', 'echec', 'expire', 'annule')),
  traite_le timestamptz,
  resultat text,
  boot text                                            -- démarrage expliqué par cet ordre (ne sert qu'une fois)
);
create index serveur_ordres_attente on public.serveur_ordres (pas_avant) where statut in ('en_attente', 'pris');
create index serveur_ordres_demandeur on public.serveur_ordres (demande_par);

create table public.serveur_evenements (
  id bigint generated always as identity primary key,
  type text not null check (type in ('reliee', 'allumage', 'allumage_inattendu', 'redemarrage', 'arret')),
  texte text not null,
  cree_le timestamptz not null default now(),
  alerte_envoyee_le timestamptz
);

create table public.serveur_alertes_vues (
  user_id uuid not null references auth.users (id) on delete cascade,
  evenement bigint not null references public.serveur_evenements (id) on delete cascade,
  primary key (user_id, evenement)
);
create index serveur_alertes_vues_evenement on public.serveur_alertes_vues (evenement);

create table public.serveur_mesures (
  le timestamptz primary key default now(),
  cpu real, memoire real, temperature real
);

alter table public.serveur_tour enable row level security;
alter table public.serveur_acces enable row level security;
alter table public.serveur_ordres enable row level security;
alter table public.serveur_evenements enable row level security;
alter table public.serveur_alertes_vues enable row level security;
alter table public.serveur_mesures enable row level security;
revoke all on public.serveur_tour, public.serveur_acces, public.serveur_ordres, public.serveur_evenements,
  public.serveur_alertes_vues, public.serveur_mesures from anon, authenticated;

-- 2. Droits et situation ----------------------------------------------------------------------------
create function public.serveur_niveau() returns text
  language sql stable security definer set search_path = '' as $$
  select case when public.portail_is_admin() then 'admin'
              when exists (select 1 from public.serveur_acces where user_id = (select auth.uid())) then 'simple' end
$$;

create function public.serveur_exiger_admin() returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''administrateur'; end if;
end $$;

create function public.serveur_hash(p text) returns text
  language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- non_reliee, allumee, demarre, eteinte, redemarre, injoignable (ne répond plus sans avoir annoncé d'arrêt).
create function public.serveur_situation() returns text
  language sql stable security definer set search_path = '' as $$
  select case
    when t.jeton_hash is null then 'non_reliee'
    when t.arret_le is null and t.dernier_signe > now() - interval '60 seconds' then 'allumee'
    when exists (select 1 from public.serveur_ordres o where o.action = 'allumer' and o.statut = 'pris'
                  and o.boot is null and o.cree_le > now() - interval '6 minutes') then 'demarre'
    when t.arret_raison = 'redemarrage' and t.arret_le > now() - interval '6 minutes' then 'redemarre'
    when t.arret_le is not null and t.arret_raison = 'arret' then 'eteinte'
    else 'injoignable' end
  from public.serveur_tour t
$$;

create function public.serveur_nom(p_user uuid) returns text
  language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), split_part(u.email, '@', 1))
  from auth.users u left join public.portail_profiles p on p.user_id = u.id where u.id = p_user
$$;

-- 3. Ce que voit la personne ------------------------------------------------------------------------
create function public.serveur_vue() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  niveau text := public.serveur_niveau();
  t public.serveur_tour;
  s text := public.serveur_situation();
  vue jsonb;
begin
  if niveau is null then return null; end if;
  select * into t from public.serveur_tour;
  vue := jsonb_build_object(
    'acces', niveau,
    'situation', s,
    'depuis', case s when 'allumee' then t.demarre_le when 'eteinte' then t.arret_le when 'injoignable' then t.dernier_signe end,
    'prise', t.prise_secret is not null,
    'canal', t.canal,
    'en_cours', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'action', o.action, 'par', public.serveur_nom(o.demande_par),
                    'pas_avant', o.pas_avant, 'pris', o.statut = 'pris') order by o.pas_avant), '[]')
                  from public.serveur_ordres o
                  where o.action in ('allumer', 'eteindre', 'redemarrer')
                    and ((o.statut = 'en_attente' and o.pas_avant > now() - interval '5 minutes')
                      or (o.statut = 'pris' and o.boot is null and coalesce(o.traite_le, o.cree_le) > now() - interval '6 minutes'))),
    'alertes', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'texte', e.texte, 'le', e.cree_le) order by e.id desc), '[]')
                  from public.serveur_evenements e
                  where e.type = 'allumage_inattendu' and e.cree_le > now() - interval '14 days'
                    and not exists (select 1 from public.serveur_alertes_vues v where v.evenement = e.id and v.user_id = auth.uid())));
  if niveau <> 'admin' then return vue; end if;
  return vue || jsonb_build_object(
    'etat', t.etat,
    'dernier_signe', t.dernier_signe,
    'reliee_le', t.reliee_le,
    'prise_hote', t.prise_hote,
    'prise_appareil', t.prise_appareil,
    'ordres', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'action', o.action, 'cible', o.cible, 'par', public.serveur_nom(o.demande_par),
                  'cree_le', o.cree_le, 'pas_avant', o.pas_avant, 'statut', o.statut, 'traite_le', o.traite_le,
                  -- Les journaux sont longs : lus à part (serveur_resultat).
                  'resultat', left(o.resultat, 300)) order by o.id desc), '[]')
                from (select * from public.serveur_ordres order by id desc limit 30) o),
    'evenements', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'type', e.type, 'texte', e.texte, 'le', e.cree_le) order by e.id desc), '[]')
                from (select * from public.serveur_evenements order by id desc limit 30) e),
    'membres', (select coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'nom', public.serveur_nom(a.user_id)) order by a.donne_le), '[]')
                from public.serveur_acces a));
end $$;

create function public.serveur_alerte_vue(p_evenement bigint) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  if public.serveur_niveau() is null then raise exception 'accès refusé'; end if;
  insert into public.serveur_alertes_vues (user_id, evenement) values (auth.uid(), p_evenement) on conflict do nothing;
end $$;

-- 4. Demander une action ----------------------------------------------------------------------------
create function public.serveur_demander(p_action text, p_cible text default null, p_pas_avant timestamptz default null) returns bigint
  language plpgsql security definer set search_path = '' as $$
declare
  niveau text := public.serveur_niveau();
  s text := public.serveur_situation();
  quand timestamptz := greatest(coalesce(p_pas_avant, now()), now());
  nouveau bigint;
begin
  if niveau is null then raise exception 'accès refusé'; end if;
  if p_action in ('allumer', 'eteindre', 'redemarrer') then
    p_cible := null;
  elsif p_action in ('maj_verifier', 'maj_installer', 'nettoyer', 'journaux', 'service_redemarrer',
                     'conteneur_demarrer', 'conteneur_arreter', 'conteneur_redemarrer') then
    if niveau <> 'admin' then raise exception 'réservé à l''administrateur'; end if;
    if p_action in ('journaux', 'service_redemarrer') or p_action like 'conteneur%' then
      if p_cible is null or p_cible !~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$' then raise exception 'cible invalide'; end if;
    else
      p_cible := null;
    end if;
  else
    raise exception 'action inconnue';
  end if;
  if quand > now() + interval '24 hours' then raise exception 'au plus 24 heures à l''avance'; end if;
  if quand > now() and p_action <> 'eteindre' then raise exception 'seule l''extinction se programme'; end if;

  -- Un seul ordre à la fois pour l'alimentation (deux personnes peuvent appuyer en même temps).
  perform 1 from public.serveur_tour for update;
  if p_action = 'allumer' then
    if s in ('allumee', 'demarre', 'redemarre') then raise exception 'la tour est déjà allumée ou en train de démarrer'; end if;
    if not exists (select 1 from public.serveur_tour where prise_secret is not null) then
      raise exception 'la prise connectée n''est pas encore installée';
    end if;
  elsif s <> 'allumee' then
    raise exception 'la tour ne répond pas en ce moment';
  end if;
  if p_action in ('eteindre', 'redemarrer') then
    if exists (select 1 from public.serveur_ordres where action in ('eteindre', 'redemarrer') and statut = 'pris' and traite_le > now() - interval '2 minutes') then
      raise exception 'la tour est déjà en train de s''arrêter';
    end if;
    -- La nouvelle demande remplace celle qui attendait.
    update public.serveur_ordres set statut = 'annule', traite_le = now()
     where action in ('eteindre', 'redemarrer') and statut = 'en_attente';
  end if;
  insert into public.serveur_ordres (action, cible, demande_par, pas_avant, statut)
  values (p_action, p_cible, auth.uid(), quand, case when p_action = 'allumer' then 'pris' else 'en_attente' end)
  returning id into nouveau;
  return nouveau;
end $$;

create function public.serveur_annuler(p_ordre bigint) returns void
  language plpgsql security definer set search_path = '' as $$
declare niveau text := public.serveur_niveau();
begin
  if niveau is null then raise exception 'accès refusé'; end if;
  update public.serveur_ordres set statut = 'annule', traite_le = now()
   where id = p_ordre and statut = 'en_attente' and (niveau = 'admin' or action in ('eteindre', 'redemarrer'));
  if not found then raise exception 'trop tard : la tour a déjà pris cette demande'; end if;
end $$;

-- 5. Réservé à l'admin --------------------------------------------------------------------------------
create function public.serveur_resultat(p_ordre bigint) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  return (select jsonb_build_object('statut', statut, 'resultat', resultat) from public.serveur_ordres where id = p_ordre);
end $$;

create function public.serveur_mesures_lire(p_heures int default 24) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare pas int;
begin
  perform public.serveur_exiger_admin();
  p_heures := greatest(1, least(p_heures, 720));
  pas := greatest(300, p_heures * 3600 / 288);  -- au plus 288 points
  return (select coalesce(jsonb_agg(jsonb_build_object('le', le, 'cpu', cpu, 'memoire', memoire, 'temperature', temperature) order by le), '[]')
    from (select to_timestamp(floor(extract(epoch from m.le) / pas) * pas) as le, round(avg(cpu)::numeric, 1) as cpu,
                 round(avg(memoire)::numeric, 1) as memoire, round(avg(temperature)::numeric, 1) as temperature
          from public.serveur_mesures m where m.le > now() - make_interval(hours => p_heures) group by 1) x);
end $$;

-- La base de Nido (Supabase) : tailles et nombres de lignes seulement, jamais le contenu.
create function public.serveur_base() returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  return jsonb_build_object(
    'taille', pg_database_size(current_database()),
    'fichiers', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects),
    'comptes', (select count(*) from auth.users),
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('nom', case schemaname when 'public' then relname else schemaname || '.' || relname end,
                 'lignes', n_live_tup, 'taille', pg_total_relation_size(relid)) order by pg_total_relation_size(relid) desc), '[]')
               from pg_stat_user_tables where schemaname in ('public', 'diay')));
end $$;

create function public.serveur_acces_donner(p_user uuid, p_oui boolean) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  if p_oui then insert into public.serveur_acces (user_id) values (p_user) on conflict do nothing;
  else delete from public.serveur_acces where user_id = p_user; end if;
  perform public.portail_journal(case when p_oui then 'serveur_acces_donne' else 'serveur_acces_retire' end, p_user, '{}');
end $$;

-- Code d'installation : valable 15 minutes, une seule fois. L'ancienne tour reste reliée jusqu'à ce qu'il serve.
create function public.serveur_code() returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
begin
  perform public.serveur_exiger_admin();
  update public.serveur_tour set code_hash = public.serveur_hash(c), code_expire_le = now() + interval '15 minutes' where id;
  perform public.portail_journal('serveur_code', null, '{}');
  return substr(c, 1, 4) || '-' || substr(c, 5, 4) || '-' || substr(c, 9, 4);
end $$;

-- Coupe tout lien avec la tour : son jeton ne vaut plus rien.
create function public.serveur_delier() returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  update public.serveur_tour set jeton_hash = null, code_hash = null, code_expire_le = null, reliee_le = null, canal = null, boot = null,
    demarre_le = null, dernier_signe = null, arret_le = null, arret_raison = null, etat = null where id;
  update public.serveur_ordres set statut = 'annule', traite_le = now() where statut in ('en_attente', 'pris');
  perform public.portail_journal('serveur_delie', null, '{}');
end $$;

-- Prise connectée Shelly : la clé va dans le Vault et n'en ressort que pour l'Edge Function serveur-prise.
create function public.serveur_prise(p_hote text, p_appareil text, p_cle text) returns void
  language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  perform public.serveur_exiger_admin();
  p_hote := lower(regexp_replace(trim(p_hote), '^https://|/+$', '', 'g'));
  p_appareil := lower(trim(p_appareil));
  if p_hote !~ '^shelly-[0-9]+-[a-z]+\.shelly\.cloud$' then raise exception 'serveur Shelly invalide (ex. shelly-103-eu.shelly.cloud)'; end if;
  if p_appareil !~ '^[0-9a-f]{6,20}$' then raise exception 'identifiant d''appareil invalide'; end if;
  if length(trim(p_cle)) not between 20 and 400 then raise exception 'clé invalide'; end if;
  select id into sid from vault.secrets where name = 'serveur_prise';
  if sid is null then sid := vault.create_secret(trim(p_cle), 'serveur_prise', 'Clé Shelly de la prise de la tour');
  else perform vault.update_secret(sid, trim(p_cle), 'serveur_prise', 'Clé Shelly de la prise de la tour'); end if;
  update public.serveur_tour set prise_hote = p_hote, prise_appareil = p_appareil, prise_secret = sid where id;
  perform public.portail_journal('serveur_prise', null, '{}');
end $$;

create function public.serveur_prise_retirer() returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  update public.serveur_tour set prise_hote = null, prise_appareil = null, prise_secret = null where id;
  delete from vault.secrets where name = 'serveur_prise';
end $$;

-- 6. Réservé à l'Edge Function serveur-prise (service_role) ---------------------------------------------
create function public.serveur_prise_config() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('hote', t.prise_hote, 'appareil', t.prise_appareil, 'cle', d.decrypted_secret)
  from public.serveur_tour t join vault.decrypted_secrets d on d.id = t.prise_secret
$$;
create function public.serveur_prise_echec(p_ordre bigint, p_texte text) returns void
  language sql security definer set search_path = '' as $$
  update public.serveur_ordres set statut = 'echec', traite_le = now(), resultat = left(p_texte, 300)
  where id = p_ordre and action = 'allumer' and statut = 'pris'
$$;

-- 7. Appelé par la tour (sans compte : c'est son jeton qui fait foi) --------------------------------------
create function public.serveur_relier(p_code text) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  jeton text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.serveur_tour
     set jeton_hash = public.serveur_hash(jeton), reliee_le = now(), code_hash = null, code_expire_le = null,
         canal = 'nido-tour-' || replace(gen_random_uuid()::text, '-', ''),
         boot = null, demarre_le = null, dernier_signe = null, arret_le = null, arret_raison = null, etat = null
   where code_hash = public.serveur_hash(upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'))) and code_expire_le > now();
  if not found then raise exception 'code inconnu ou expiré : demande-en un nouveau dans Nido'; end if;
  return jeton;
end $$;

create function public.serveur_battement(p_jeton text, p_boot text, p_demarre_le timestamptz, p_etat jsonb default null,
                                         p_resultats jsonb default '[]', p_alerte_envoyee bigint default null) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  t public.serveur_tour;
  explique bigint;
  r jsonb;
  ordres jsonb;
begin
  select * into t from public.serveur_tour where jeton_hash = public.serveur_hash(p_jeton) for update;
  if not found then raise exception 'tour inconnue' using errcode = '28000'; end if;
  if p_boot is null or length(p_boot) > 80 then raise exception 'démarrage invalide'; end if;
  if pg_column_size(p_etat) > 100000 then raise exception 'état trop long'; end if;

  -- Un nouveau démarrage : quelqu'un l'a-t-il demandé depuis Nido ?
  if t.boot is distinct from p_boot then
    if t.boot is null then
      insert into public.serveur_evenements (type, texte) values ('reliee', 'La tour est reliée à Nido.');
    else
      select id into explique from public.serveur_ordres
       where action in ('allumer', 'redemarrer') and statut in ('pris', 'fait') and boot is null
         and coalesce(traite_le, cree_le) > now() - interval '20 minutes' order by id desc limit 1;
      if explique is not null then
        update public.serveur_ordres set statut = 'fait', boot = p_boot, traite_le = now() where id = explique;
        insert into public.serveur_evenements (type, texte)
          select 'allumage', case action when 'allumer' then 'Allumée' else 'Redémarrée' end || ' depuis Nido par ' || coalesce(public.serveur_nom(demande_par), 'un compte supprimé') || '.'
          from public.serveur_ordres where id = explique;
      elsif t.arret_raison = 'redemarrage' and t.arret_le > now() - interval '20 minutes' then
        insert into public.serveur_evenements (type, texte) values ('redemarrage', 'Redémarrage lancé sur la tour elle-même.');
      else
        insert into public.serveur_evenements (type, texte) values ('allumage_inattendu',
          'La tour s''est allumée sans demande depuis Nido. ' || case when t.arret_le is null
            then 'Elle ne s''était pas arrêtée normalement : coupure de courant probable.'
            else 'Elle était éteinte normalement : le courant est revenu, ou quelqu''un a appuyé sur son bouton.' end);
      end if;
      -- Un ordre d'avant ce démarrage ne doit jamais éteindre la tour qui vient de s'allumer (sauf extinction programmée).
      update public.serveur_ordres set statut = 'expire', traite_le = now()
       where statut in ('en_attente', 'pris') and pas_avant <= now();
    end if;
    delete from public.serveur_ordres where cree_le < now() - interval '180 days';
    delete from public.serveur_evenements where cree_le < now() - interval '365 days';
  end if;

  update public.serveur_tour set boot = p_boot, demarre_le = case when t.boot is distinct from p_boot then least(p_demarre_le, now()) else t.demarre_le end,
    dernier_signe = now(), arret_le = null, arret_raison = null, etat = coalesce(p_etat, t.etat) where id;

  if p_etat is not null and not exists (select 1 from public.serveur_mesures where le > now() - interval '290 seconds') then
    insert into public.serveur_mesures (cpu, memoire, temperature)
    values ((p_etat #>> '{cpu,pourcent}')::real, (p_etat #>> '{memoire,pourcent}')::real, (p_etat #>> '{temperature}')::real);
    delete from public.serveur_mesures where le < now() - interval '30 days';
    -- Les journaux demandés ne restent pas en ligne plus d'une journée.
    update public.serveur_ordres set resultat = null where action = 'journaux' and resultat is not null and cree_le < now() - interval '1 day';
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_resultats, '[]')) loop
    update public.serveur_ordres
       set statut = case when (r ->> 'ok')::boolean then 'fait' else 'echec' end, traite_le = now(), resultat = left(r ->> 'texte', 60000)
     where id = (r ->> 'id')::bigint and statut = 'pris' and action <> 'allumer';
  end loop;
  if p_alerte_envoyee is not null then
    update public.serveur_evenements set alerte_envoyee_le = now() where id = p_alerte_envoyee and alerte_envoyee_le is null;
  end if;

  -- Un ordre que la tour n'a pas pris en 5 minutes est périmé.
  update public.serveur_ordres set statut = 'expire', traite_le = now() where statut = 'en_attente' and pas_avant < now() - interval '5 minutes';
  with pris as (
    update public.serveur_ordres set statut = 'pris', traite_le = now() where statut = 'en_attente' and pas_avant <= now() returning id, action, cible)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'action', action, 'cible', cible) order by id), '[]') into ordres from pris;
  return jsonb_build_object('ordres', ordres,
    'alerte', (select jsonb_build_object('id', e.id, 'canal', t.canal, 'texte', e.texte) from public.serveur_evenements e
                where e.type = 'allumage_inattendu' and e.alerte_envoyee_le is null and e.cree_le > now() - interval '6 hours' order by e.id limit 1));
end $$;

-- La tour annonce qu'elle s'arrête (arret) ou redémarre (redemarrage).
create function public.serveur_arret(p_jeton text, p_raison text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  update public.serveur_tour set arret_le = now(), arret_raison = case p_raison when 'redemarrage' then 'redemarrage' else 'arret' end
   where jeton_hash = public.serveur_hash(p_jeton);
  if not found then raise exception 'tour inconnue' using errcode = '28000'; end if;
  update public.serveur_ordres set statut = 'fait', traite_le = now() where statut = 'pris' and action in ('eteindre', 'redemarrer');
  if p_raison is distinct from 'redemarrage' then
    insert into public.serveur_evenements (type, texte) values ('arret', 'La tour s''est éteinte normalement.');
  end if;
end $$;

-- 8. Qui peut appeler quoi ------------------------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'serveur\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname in ('serveur_relier', 'serveur_battement', 'serveur_arret') then
      execute format('grant execute on function %s to anon', f.sig);
    elsif f.proname in ('serveur_prise_config', 'serveur_prise_echec') then
      execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname not in ('serveur_niveau', 'serveur_exiger_admin', 'serveur_hash', 'serveur_situation', 'serveur_nom') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

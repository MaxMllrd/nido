-- Invite de commande de la tour dans l'onglet « Serveur » (demande de Max, 25/12).
--
-- Toujours aucun port ouvert : la tour vient demander si un terminal est attendu, puis les deux côtés déposent et
-- relèvent les caractères ici. Protections, toutes vérifiées par la base :
--   - l'admin seul, avec un code à 6 chiffres saisi pour CETTE ouverture (un code ne sert qu'une fois) ;
--   - la session n'obéit qu'à la connexion qui l'a ouverte ;
--   - fermeture seule : page quittée 5 minutes, rien de tapé pendant 30 minutes, ou 4 heures au plus.
-- Sur la tour, le terminal s'ouvre avec le compte ordinaire : sudo y demande toujours le mot de passe de la tour.
-- Ce qui passe est effacé dès que c'est lu, dans des tables hors du journal de la base (unlogged).

create unlogged table public.serveur_terminal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  connexion text not null,                    -- session de connexion qui a ouvert le terminal
  statut text not null default 'demande' check (statut in ('demande', 'ouvert', 'ferme')),
  raison text,
  lignes int not null, colonnes int not null,
  ouvert_le timestamptz not null default now(),
  vu_le timestamptz not null default now(),       -- dernier passage du navigateur
  frappe_le timestamptz not null default now(),   -- dernière frappe
  tour_le timestamptz                             -- dernier passage de la tour
);
create index serveur_terminal_user on public.serveur_terminal (user_id);

-- Les caractères en transit, numérotés par celui qui écrit : un envoi répété après une coupure ne compte qu'une fois.
create unlogged table public.serveur_terminal_flux (
  terminal uuid not null references public.serveur_terminal (id) on delete cascade,
  vers text not null check (vers in ('tour', 'nido')),
  n int not null,
  donnees text not null check (length(donnees) <= 100000),   -- base64
  primary key (terminal, vers, n)
);

-- Codes déjà utilisés pour ouvrir un terminal (moment de la vérification, par connexion). Journalisé, lui.
create table public.serveur_terminal_codes (
  connexion text not null, verifie bigint not null, le timestamptz not null default now(),
  primary key (connexion, verifie)
);

alter table public.serveur_terminal enable row level security;
alter table public.serveur_terminal_flux enable row level security;
alter table public.serveur_terminal_codes enable row level security;
revoke all on public.serveur_terminal, public.serveur_terminal_flux, public.serveur_terminal_codes from anon, authenticated;

alter table public.serveur_evenements drop constraint serveur_evenements_type_check;
alter table public.serveur_evenements add constraint serveur_evenements_type_check
  check (type in ('reliee', 'allumage', 'allumage_inattendu', 'redemarrage', 'arret', 'terminal'));

-- 1. Côté navigateur ------------------------------------------------------------------------------------
create function public.serveur_terminal_ouvrir(p_lignes int, p_colonnes int) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  jwt jsonb := auth.jwt();
  code bigint;
  t public.serveur_tour;
  nouveau uuid;
begin
  perform public.serveur_exiger_admin();
  select max((a ->> 'timestamp')::bigint) into code
    from jsonb_array_elements(coalesce(jwt -> 'amr', '[]')) a where a ->> 'method' = 'totp';
  if code is null or code < extract(epoch from now()) - 120 or jwt ->> 'session_id' is null then
    raise exception 'code à 6 chiffres à saisir de nouveau';
  end if;
  insert into public.serveur_terminal_codes (connexion, verifie) values (jwt ->> 'session_id', code) on conflict do nothing;
  if not found then raise exception 'code à 6 chiffres à saisir de nouveau'; end if;

  select * into t from public.serveur_tour where id;
  if t.dernier_signe is null or t.dernier_signe < now() - interval '1 minute' or t.arret_le is not null then
    raise exception 'la tour ne répond pas';
  end if;
  if (t.etat ->> 'terminal') is distinct from 'true' then raise exception 'le programme de la tour est à mettre à jour'; end if;

  -- Un seul terminal à la fois.
  update public.serveur_terminal set statut = 'ferme', raison = 'Un autre terminal a été ouvert.' where statut <> 'ferme';
  delete from public.serveur_terminal_codes where le < now() - interval '1 day';
  insert into public.serveur_terminal (user_id, connexion, lignes, colonnes)
    values (auth.uid(), jwt ->> 'session_id', least(greatest(p_lignes, 5), 200), least(greatest(p_colonnes, 20), 400)) returning id into nouveau;
  insert into public.serveur_evenements (type, texte)
    values ('terminal', 'Invite de commande ouverte par ' || coalesce(public.serveur_nom(auth.uid()), 'un admin') || '.');
  perform public.portail_journal('serveur_terminal', null, '{}');
  return nouveau;
end $$;

-- Le terminal demandé, seulement pour l'admin et la connexion qui l'ont ouvert.
create function public.serveur_terminal_a_moi(p_terminal uuid) returns public.serveur_terminal
  language plpgsql stable security definer set search_path = '' as $$
declare s public.serveur_terminal;
begin
  perform public.serveur_exiger_admin();
  select * into s from public.serveur_terminal
   where id = p_terminal and user_id = auth.uid() and connexion = auth.jwt() ->> 'session_id';
  if not found then raise exception 'terminal inconnu'; end if;
  return s;
end $$;

create function public.serveur_terminal_ecrire(p_terminal uuid, p_n int, p_donnees text, p_lignes int, p_colonnes int) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare s public.serveur_terminal := public.serveur_terminal_a_moi(p_terminal);
begin
  if s.statut = 'ferme' then raise exception 'terminal fermé'; end if;
  if length(p_donnees) > 40000 then raise exception 'texte trop long'; end if;
  if (select count(*) from public.serveur_terminal_flux where terminal = p_terminal and vers = 'tour') > 200 then
    raise exception 'la tour ne suit plus';
  end if;
  if p_donnees <> '' then
    insert into public.serveur_terminal_flux (terminal, vers, n, donnees) values (p_terminal, 'tour', p_n, p_donnees) on conflict do nothing;
  end if;
  update public.serveur_terminal set lignes = least(greatest(p_lignes, 5), 200), colonnes = least(greatest(p_colonnes, 20), 400),
    vu_le = now(), frappe_le = case when p_donnees <> '' then now() else frappe_le end
   where id = p_terminal;
end $$;

-- Attend jusqu'à 4 secondes qu'il y ait quelque chose à afficher (limite de la base : 8 secondes).
create function public.serveur_terminal_lire(p_terminal uuid, p_recu int) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.serveur_terminal := public.serveur_terminal_a_moi(p_terminal);
  fin timestamptz := clock_timestamp() + interval '4 seconds';
  lu jsonb;
begin
  loop
    -- L'état d'abord, la sortie ensuite : ce que la tour écrit juste avant de fermer n'est jamais perdu.
    select * into s from public.serveur_terminal where id = p_terminal;
    select jsonb_agg(jsonb_build_object('n', n, 'd', donnees) order by n) into lu
      from (select n, donnees from public.serveur_terminal_flux where terminal = p_terminal and vers = 'nido' and n > p_recu order by n limit 10) x;
    exit when lu is not null or s.id is null or s.statut = 'ferme' or clock_timestamp() > fin;
    if s.statut = 'demande' and s.ouvert_le < clock_timestamp() - interval '40 seconds' then
      update public.serveur_terminal set statut = 'ferme', raison = 'La tour n''a pas répondu.' where id = p_terminal and statut = 'demande';
    elsif s.statut = 'ouvert' and s.tour_le < clock_timestamp() - interval '45 seconds' then
      update public.serveur_terminal set statut = 'ferme', raison = 'La tour ne répond plus.' where id = p_terminal and statut = 'ouvert';
    else
      perform pg_sleep(0.08);
    end if;
  end loop;
  -- Écrit à la fin : ces verrous ne doivent pas durer pendant l'attente.
  delete from public.serveur_terminal_flux where terminal = p_terminal and vers = 'nido' and n <= p_recu;
  update public.serveur_terminal set vu_le = clock_timestamp() where id = p_terminal;
  return jsonb_build_object('sortie', coalesce(lu, '[]'), 'statut', coalesce(s.statut, 'ferme'), 'raison', s.raison);
end $$;

create function public.serveur_terminal_fermer(p_terminal uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.serveur_terminal_a_moi(p_terminal);
  update public.serveur_terminal set statut = 'ferme', raison = 'Fermé depuis Nido.' where id = p_terminal and statut <> 'ferme';
end $$;

-- 2. Côté tour (sans compte : c'est son jeton qui fait foi) ----------------------------------------------
create function public.serveur_exiger_tour(p_jeton text) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.serveur_tour where jeton_hash = public.serveur_hash(p_jeton)) then
    raise exception 'tour inconnue' using errcode = '28000';
  end if;
end $$;

-- Un terminal est-il attendu ? Demandé toutes les 5 secondes, donc très léger. Fait aussi le ménage des vieux terminaux.
create function public.serveur_terminal_attendu(p_jeton text) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_tour(p_jeton);
  delete from public.serveur_terminal where ouvert_le < now() - interval '5 hours';
  return exists (select 1 from public.serveur_terminal where statut = 'demande' and ouvert_le > now() - interval '40 seconds');
end $$;

create function public.serveur_terminal_prendre(p_jeton text) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare s public.serveur_terminal;
begin
  perform public.serveur_exiger_tour(p_jeton);
  update public.serveur_terminal set statut = 'ouvert', tour_le = now()
   where statut = 'demande' and ouvert_le > now() - interval '40 seconds' returning * into s;
  if not found then return null; end if;
  return jsonb_build_object('id', s.id, 'lignes', s.lignes, 'colonnes', s.colonnes, 'canal', (select canal from public.serveur_tour where id));
end $$;

-- Attend jusqu'à 2 secondes une frappe (limite de la base pour la tour : 3 secondes), et décide des fermetures.
create function public.serveur_terminal_tour_lire(p_jeton text, p_terminal uuid, p_recu int) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.serveur_terminal;
  fin timestamptz := clock_timestamp() + interval '2 seconds';
  taille text;
  lu jsonb;
begin
  perform public.serveur_exiger_tour(p_jeton);
  loop
    select * into s from public.serveur_terminal where id = p_terminal;
    if s.id is null then return jsonb_build_object('entree', '[]'::jsonb, 'ferme', true); end if;
    if s.statut <> 'ferme' then
      s.raison := case
        when s.vu_le < clock_timestamp() - interval '5 minutes' then 'Fermé : la page n''était plus ouverte.'
        when s.frappe_le < clock_timestamp() - interval '30 minutes' then 'Fermé : rien n''a été tapé pendant 30 minutes.'
        when s.ouvert_le < clock_timestamp() - interval '4 hours' then 'Fermé après 4 heures.' end;
      if s.raison is not null then
        s.statut := 'ferme';
        update public.serveur_terminal set statut = 'ferme', raison = s.raison where id = p_terminal and statut <> 'ferme';
      end if;
    end if;
    select jsonb_agg(jsonb_build_object('n', n, 'd', donnees) order by n) into lu
      from public.serveur_terminal_flux where terminal = p_terminal and vers = 'tour' and n > p_recu;
    taille := coalesce(taille, s.lignes || 'x' || s.colonnes);
    exit when lu is not null or s.statut = 'ferme' or taille <> s.lignes || 'x' || s.colonnes or clock_timestamp() > fin;
    perform pg_sleep(0.08);
  end loop;
  delete from public.serveur_terminal_flux where terminal = p_terminal and vers = 'tour' and n <= p_recu;
  update public.serveur_terminal set tour_le = clock_timestamp() where id = p_terminal;
  return jsonb_build_object('entree', coalesce(lu, '[]'), 'ferme', s.statut = 'ferme', 'lignes', s.lignes, 'colonnes', s.colonnes);
end $$;

-- Rend false quand Nido n'a pas encore affiché ce qui précède : la tour garde le texte et le renvoie un peu plus tard.
create function public.serveur_terminal_tour_ecrire(p_jeton text, p_terminal uuid, p_n int, p_donnees text, p_fin text default null) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_tour(p_jeton);
  if not exists (select 1 from public.serveur_terminal where id = p_terminal) then return true; end if;
  if p_donnees <> '' then
    if (select count(*) from public.serveur_terminal_flux where terminal = p_terminal and vers = 'nido') >= 20 then return false; end if;
    insert into public.serveur_terminal_flux (terminal, vers, n, donnees) values (p_terminal, 'nido', p_n, p_donnees) on conflict do nothing;
  end if;
  if p_fin is not null then
    update public.serveur_terminal set statut = 'ferme', raison = left(p_fin, 300) where id = p_terminal and statut <> 'ferme';
  end if;
  return true;
end $$;

-- 3. Qui peut appeler quoi ------------------------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and (p.proname like 'serveur\_terminal\_%' or p.proname = 'serveur_exiger_tour') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname in ('serveur_terminal_attendu', 'serveur_terminal_prendre', 'serveur_terminal_tour_lire', 'serveur_terminal_tour_ecrire') then
      execute format('grant execute on function %s to anon', f.sig);
    elsif f.proname in ('serveur_terminal_ouvrir', 'serveur_terminal_ecrire', 'serveur_terminal_lire', 'serveur_terminal_fermer') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

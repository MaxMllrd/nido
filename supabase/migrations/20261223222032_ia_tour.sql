-- Nido IA sur la tour : la discussion et l'atelier de code.
--
-- La tour n'ouvre aucun port. Son programme (apps/ia/tour) écoute une « sonnette » (un canal temps réel qui dit seulement
-- « viens voir »), vient chercher le travail ici avec le jeton de l'onglet Serveur, et dépose ses réponses.
-- Les clés d'IA ne vont jamais sur la tour : elle reçoit un passe de deux heures, que l'Edge Function ia-tour échange
-- contre une réponse du fournisseur.
--
-- La discussion est pour toute personne qui a Nido IA. L'atelier de code est réservé à l'admin, double authentification faite.

-- 1. Tables ---------------------------------------------------------------------------------------
-- La réponse en train de s'écrire. Finie, elle devient un message ; en échec, elle reste pour dire pourquoi.
create table public.ia_reponses (
  conversation_id uuid primary key,
  user_id  uuid not null,
  statut   text not null default 'attente' check (statut in ('attente', 'ecrit', 'echec')),
  texte    text not null default '',
  agent    text,
  passages jsonb not null default '[]',
  arret    boolean not null default false,
  cree_le  timestamptz not null default now(),
  foreign key (conversation_id, user_id) references public.ia_conversations (id, user_id) on delete cascade
);
create index ia_reponses_personne on public.ia_reponses (user_id);
create index ia_reponses_attente on public.ia_reponses (cree_le) where statut = 'attente';

-- Une fonction à développer = un chantier = une branche.
create table public.ia_chantiers (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Homy est l'appli de Léa : pas de chantier dessus sans son accord.
  appli        text not null check (appli ~ '^[a-z][a-z-]{1,30}$' and appli <> 'homy'),
  titre        text not null check (char_length(titre) between 1 and 80),
  statut       text not null default 'attente' check (statut in ('attente', 'travail', 'pause', 'pret', 'echec', 'envoi', 'envoye', 'effacement')),
  etape        text,
  agent        text,
  arret        boolean not null default false,
  sur_la_tour  boolean not null default false,
  reprendre_le timestamptz,
  essais       int not null default 0,
  fichiers     jsonb not null default '[]',   -- [{ "chemin", "etat", "plus", "moins" }]
  refus        jsonb not null default '[]',   -- ce qui sort du périmètre : tant qu'il y en a, on ne peut pas valider
  verif        jsonb,                         -- { "ok", "texte" }
  diff         text,
  pr_url       text check (pr_url ~ '^https://github\.com/Nido-LM/nido/pull/[0-9]+$'),
  cree_le      timestamptz not null default now(),
  modifie_le   timestamptz not null default now()
);
create index ia_chantiers_personne on public.ia_chantiers (user_id, modifie_le desc);

create table public.ia_chantier_messages (
  id          bigint generated always as identity primary key,
  chantier_id uuid not null references public.ia_chantiers (id) on delete cascade,
  auteur      text not null check (auteur in ('moi', 'ia', 'tour')),
  texte       text not null check (char_length(texte) between 1 and 60000),
  agent       text,
  passages    jsonb not null default '[]',
  cree_le     timestamptz not null default now()
);
create index ia_chantier_messages_chantier on public.ia_chantier_messages (chantier_id, id);

-- Dernier passage du programme de la tour.
create table public.ia_tour (id boolean primary key default true check (id), signe_le timestamptz);
insert into public.ia_tour values (true);

-- Passes confiés à la tour, gardés en empreinte. Un passe sert les clés d'UNE personne.
create table public.ia_passes (
  hash        text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  chantier_id uuid references public.ia_chantiers (id) on delete cascade,
  expire_le   timestamptz not null default now() + interval '2 hours'
);
create index ia_passes_personne on public.ia_passes (user_id);
create index ia_passes_chantier on public.ia_passes (chantier_id);

-- Appels faits avec les clés d'une personne depuis la tour : une boucle folle s'arrête là.
create table public.ia_appels (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour    date not null,
  nombre  int  not null default 0,
  primary key (user_id, jour)
);

alter table public.ia_reponses enable row level security;
alter table public.ia_chantiers enable row level security;
alter table public.ia_chantier_messages enable row level security;
alter table public.ia_tour enable row level security;
alter table public.ia_passes enable row level security;
alter table public.ia_appels enable row level security;
revoke all on public.ia_reponses, public.ia_chantiers, public.ia_chantier_messages, public.ia_tour, public.ia_passes, public.ia_appels
  from anon, authenticated;
grant select on public.ia_reponses, public.ia_chantiers, public.ia_chantier_messages to authenticated;
create policy "ma réponse" on public.ia_reponses for select to authenticated using (user_id = (select auth.uid()));
create policy "mes chantiers" on public.ia_chantiers for select to authenticated
  using (user_id = (select auth.uid()) and (select public.portail_is_admin()));
create policy "messages de mes chantiers" on public.ia_chantier_messages for select to authenticated
  using ((select public.portail_is_admin()) and exists (select 1 from public.ia_chantiers c where c.id = chantier_id and c.user_id = (select auth.uid())));

-- 2. Sonnette ---------------------------------------------------------------------------------------
-- Le nom du canal se déduit de l'empreinte du jeton : seules la base et la tour le connaissent. Il ne transporte rien.
create function public.ia_sonner() returns void
  language plpgsql security definer set search_path = '' as $$
declare canal text;
begin
  select 'nido-ia-' || left(public.serveur_hash('sonnette' || jeton_hash), 40) into canal from public.serveur_tour where jeton_hash is not null;
  if canal is not null then perform realtime.send('{}'::jsonb, 'sonne', canal, false); end if;
exception when others then null; -- La tour passe aussi toutes les 10 secondes : une sonnette en panne ralentit, sans rien bloquer.
end $$;

-- 3. La discussion ------------------------------------------------------------------------------------
create function public.ia_demander_tour(p_conversation uuid, p_texte text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare conv uuid;
begin
  if exists (select 1 from public.ia_reponses where conversation_id = p_conversation and user_id = auth.uid() and statut <> 'echec') then
    raise exception 'une réponse arrive déjà' using errcode = 'P0001', hint = 'occupe';
  end if;
  conv := public.ia_demander(p_conversation, p_texte);
  insert into public.ia_reponses (conversation_id, user_id) values (conv, auth.uid())
    on conflict (conversation_id) do update set statut = 'attente', texte = '', agent = null, passages = '[]', arret = false, cree_le = now();
  perform public.ia_sonner();
  return conv;
end $$;

-- Arrêter : la tour garde ce qui est écrit. Si elle n'a pas encore commencé, la question est simplement retirée de la file.
create function public.ia_arreter_tour(p_conversation uuid) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  update public.ia_reponses set statut = case statut when 'attente' then 'echec' else statut end, arret = true
   where conversation_id = p_conversation and user_id = auth.uid() and statut <> 'echec';
end $$;

create function public.ia_tour_allumee() returns boolean
  language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and coalesce(signe_le > now() - interval '40 seconds', false) from public.ia_tour
$$;

-- 4. L'atelier de code (admin) --------------------------------------------------------------------------
create function public.ia_chantier_ouvrir(p_appli text, p_texte text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare nouveau uuid; demande text := btrim(p_texte);
begin
  perform public.serveur_exiger_admin();
  if coalesce(char_length(demande), 0) not between 1 and 30000 then raise exception 'demande vide ou trop longue' using hint = 'longueur'; end if;
  if (select count(*) from public.ia_chantiers) >= 12 then
    raise exception 'trop de chantiers ouverts' using hint = 'plein';
  end if;
  insert into public.ia_chantiers (user_id, appli, titre)
    values (auth.uid(), p_appli, left(btrim(regexp_replace(demande, '\s+', ' ', 'g')), 70)) returning id into nouveau;
  insert into public.ia_chantier_messages (chantier_id, auteur, texte) values (nouveau, 'moi', demande);
  perform public.ia_sonner();
  return nouveau;
end $$;

create function public.ia_chantier_dire(p_chantier uuid, p_texte text) returns void
  language plpgsql security definer set search_path = '' as $$
begin
  perform public.serveur_exiger_admin();
  if coalesce(char_length(btrim(p_texte)), 0) not between 1 and 30000 then raise exception 'message vide ou trop long' using hint = 'longueur'; end if;
  update public.ia_chantiers set statut = 'attente', arret = false, essais = 0, reprendre_le = null, etape = null, modifie_le = now()
   where id = p_chantier and user_id = auth.uid() and statut in ('pret', 'envoye', 'echec', 'pause');
  if not found then raise exception 'ce chantier est occupé' using hint = 'occupe'; end if;
  insert into public.ia_chantier_messages (chantier_id, auteur, texte) values (p_chantier, 'moi', btrim(p_texte));
  perform public.ia_sonner();
end $$;

create function public.ia_chantier_geste(p_chantier uuid, p_geste text) returns void
  language plpgsql security definer set search_path = '' as $$
declare c public.ia_chantiers;
begin
  perform public.serveur_exiger_admin();
  select * into c from public.ia_chantiers where id = p_chantier and user_id = auth.uid() for update;
  if not found then raise exception 'chantier introuvable'; end if;
  if p_geste = 'valider' and c.statut = 'pret' and c.refus = '[]' and c.fichiers <> '[]' then
    update public.ia_chantiers set statut = 'envoi', essais = 0, etape = null, reprendre_le = null, modifie_le = now() where id = c.id;
  elsif p_geste = 'jeter' and not c.sur_la_tour then
    delete from public.ia_chantiers where id = c.id; -- La tour n'a encore rien créé.
  elsif p_geste = 'jeter' and c.statut <> 'effacement' then
    update public.ia_chantiers set statut = 'effacement', arret = true, essais = 0, etape = null, reprendre_le = null, modifie_le = now() where id = c.id;
  elsif p_geste = 'arreter' and c.statut = 'travail' then
    update public.ia_chantiers set arret = true where id = c.id;
  elsif p_geste = 'reprendre' and c.statut in ('pause', 'echec') then
    update public.ia_chantiers set statut = 'attente', arret = false, essais = 0, reprendre_le = null, modifie_le = now() where id = c.id;
  else
    raise exception 'pas possible maintenant' using hint = 'occupe';
  end if;
  perform public.ia_sonner();
end $$;

-- 5. Appelé par la tour (son jeton fait foi) ---------------------------------------------------------------
create function public.ia_tour_exiger(p_jeton text) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.serveur_tour where jeton_hash = public.serveur_hash(p_jeton)) then
    raise exception 'tour inconnue' using errcode = '28000';
  end if;
end $$;

create function public.ia_tour_passe(p_user uuid, p_chantier uuid) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare passe text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.ia_passes where expire_le < now();
  insert into public.ia_passes (hash, user_id, chantier_id) values (public.serveur_hash(passe), p_user, p_chantier);
  return passe;
end $$;

-- Qui répond, et dans quel ordre : le choix de la personne et le nom des fournisseurs dont elle a donné la clé (jamais la clé).
create function public.ia_tour_equipe(p_user uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('choix', coalesce((select agents from public.ia_reglages where user_id = p_user), '[]'),
    'cles', (select coalesce(jsonb_agg(fournisseur), '[]') from public.portail_api_keys where user_id = p_user))
$$;

-- Le prochain travail, ou null. p_sorte : 'discussion' ou 'code' (deux files, pour qu'un long chantier ne bloque pas la discussion).
-- p_demarrage : la tour vient de s'allumer, ce qu'elle faisait avant est à reprendre.
create function public.ia_tour_prendre(p_jeton text, p_sorte text, p_demarrage boolean default false) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare r public.ia_reponses; c public.ia_chantiers;
begin
  perform public.ia_tour_exiger(p_jeton);
  update public.ia_tour set signe_le = now();

  if p_sorte = 'discussion' then
    if p_demarrage then
      update public.ia_reponses set statut = 'attente', texte = '', agent = null, passages = '[]' where statut = 'ecrit';
    end if;
    select * into r from public.ia_reponses where statut = 'attente' order by cree_le limit 1 for update skip locked;
    if not found then return null; end if;
    update public.ia_reponses set statut = 'ecrit' where conversation_id = r.conversation_id;
    return public.ia_tour_equipe(r.user_id) || jsonb_build_object('conversation', r.conversation_id, 'personne', r.user_id,
      'passe', public.ia_tour_passe(r.user_id, null),
      'messages', (select jsonb_agg(jsonb_build_object('auteur', m.auteur, 'texte', m.texte) order by m.id)
                     from (select * from public.ia_messages where conversation_id = r.conversation_id order by id desc limit 200) m));
  end if;

  if p_demarrage then
    -- Un chantier qui fait tomber la tour trois fois de suite ne recommence pas tout seul.
    update public.ia_chantiers set statut = case when essais >= 3 then 'echec' else 'attente' end where statut = 'travail';
  end if;
  select * into c from public.ia_chantiers
   where statut in ('effacement', 'envoi', 'attente') and (reprendre_le is null or reprendre_le <= now()) or (statut = 'pause' and reprendre_le <= now())
   order by array_position(array['effacement', 'envoi', 'attente', 'pause'], statut), modifie_le limit 1 for update skip locked;
  if not found then return null; end if;
  -- Un effacement ou un envoi qui échoue est retenté, de moins en moins souvent.
  if c.statut in ('effacement', 'envoi') then
    update public.ia_chantiers set essais = essais + 1, reprendre_le = now() + make_interval(mins => least(60, 2 ^ least(essais, 6))::int) where id = c.id;
  else
    update public.ia_chantiers set statut = 'travail', essais = essais + 1, arret = false, sur_la_tour = true, reprendre_le = null, etape = 'Préparation' where id = c.id;
  end if;
  return public.ia_tour_equipe(c.user_id) || jsonb_build_object(
    'geste', case c.statut when 'effacement' then 'effacer' when 'envoi' then 'envoyer' else 'travailler' end,
    'chantier', c.id, 'appli', c.appli, 'titre', c.titre,
    'passe', case when c.statut in ('attente', 'pause') then public.ia_tour_passe(c.user_id, c.id) end,
    'messages', (select jsonb_agg(jsonb_build_object('auteur', m.auteur, 'texte', m.texte) order by m.id)
                   from (select * from public.ia_chantier_messages where chantier_id = c.id and auteur <> 'tour' order by id desc limit 60) m));
end $$;

-- Texte partiel (p_fin null), réponse finie ('fini') ou abandonnée ('echec'). Rend vrai s'il faut s'arrêter.
create function public.ia_tour_ecrire(p_jeton text, p_conversation uuid, p_texte text, p_agent text, p_passages jsonb, p_fin text default null) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare r public.ia_reponses;
begin
  perform public.ia_tour_exiger(p_jeton);
  update public.ia_tour set signe_le = now();
  select * into r from public.ia_reponses where conversation_id = p_conversation and statut = 'ecrit' for update;
  if not found then return true; end if; -- La discussion a été effacée.
  if p_fin = 'fini' and btrim(p_texte) <> '' then
    insert into public.ia_messages (conversation_id, user_id, auteur, texte, agent, passages)
      values (r.conversation_id, r.user_id, 'ia', left(p_texte, 200000), p_agent, p_passages);
    delete from public.ia_reponses where conversation_id = r.conversation_id;
  else
    update public.ia_reponses set texte = left(p_texte, 200000), agent = p_agent, passages = p_passages,
      statut = case when p_fin is null then 'ecrit' else 'echec' end where conversation_id = r.conversation_id;
  end if;
  return r.arret;
end $$;

create function public.ia_tour_avancer(p_jeton text, p_chantier uuid, p_etape text, p_agent text) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare stop boolean;
begin
  perform public.ia_tour_exiger(p_jeton);
  update public.ia_tour set signe_le = now();
  update public.ia_chantiers set etape = left(p_etape, 200), agent = left(p_agent, 40) where id = p_chantier returning arret into stop;
  return coalesce(stop, true);
end $$;

create function public.ia_tour_rendre(p_jeton text, p_chantier uuid, p_statut text, p_resultat jsonb) returns void
  language plpgsql security definer set search_path = '' as $$
declare c public.ia_chantiers;
begin
  perform public.ia_tour_exiger(p_jeton);
  if p_statut not in ('pret', 'pause', 'echec', 'envoye', 'efface') then raise exception 'statut inconnu'; end if;
  if pg_column_size(p_resultat) > 3000000 then raise exception 'résultat trop long'; end if;
  delete from public.ia_passes where chantier_id = p_chantier;
  select * into c from public.ia_chantiers where id = p_chantier for update;
  if not found then return; end if;
  if p_statut = 'efface' then
    if c.statut = 'effacement' then delete from public.ia_chantiers where id = c.id; end if;
    return;
  end if;
  if c.statut not in ('travail', 'envoi') then return; end if; -- Jeté entre-temps.
  update public.ia_chantiers set statut = p_statut, etape = null, arret = false, modifie_le = now(),
    essais = case p_statut when 'pause' then essais else 0 end,
    reprendre_le = case p_statut when 'pause' then now() + interval '30 minutes' end,
    fichiers = coalesce(p_resultat -> 'fichiers', fichiers), refus = coalesce(p_resultat -> 'refus', refus),
    verif = case when p_resultat ? 'verif' then nullif(p_resultat -> 'verif', 'null') else verif end,
    diff = coalesce(left(p_resultat ->> 'diff', 400000), diff), pr_url = coalesce(p_resultat ->> 'pr_url', pr_url)
   where id = c.id;
  if btrim(coalesce(p_resultat ->> 'texte', '')) <> '' then
    insert into public.ia_chantier_messages (chantier_id, auteur, texte, agent, passages)
      values (c.id, case when p_resultat ->> 'de' = 'ia' then 'ia' else 'tour' end, left(p_resultat ->> 'texte', 60000),
              left(p_resultat ->> 'agent', 40), coalesce(p_resultat -> 'passages', '[]'));
  end if;
end $$;

-- 6. Pour l'Edge Function ia-tour (service_role) : un passe contre la clé, le temps d'un appel ---------------------
create function public.ia_tour_cle(p_passe text, p_fournisseur text) returns text
  language plpgsql security definer set search_path = '' as $$
declare qui uuid; n int;
begin
  select user_id into qui from public.ia_passes where hash = public.serveur_hash(p_passe) and expire_le > now();
  if qui is null then raise exception 'passe refusé' using errcode = '28000'; end if;
  if exists (select 1 from public.portail_app_blocks where user_id = qui and app_id = 'ia') then raise exception 'appli bloquée' using errcode = '28000'; end if;
  -- Un fournisseur payant ne sert que si la personne l'a allumé.
  if p_fournisseur not in ('gemini', 'mistral') and not exists (
    select 1 from public.ia_reglages, jsonb_array_elements(agents) a where user_id = qui and a ->> 'id' = p_fournisseur and (a ->> 'actif')::boolean) then
    raise exception 'fournisseur pas allumé' using errcode = '28000';
  end if;
  insert into public.ia_appels as a (user_id, jour, nombre) values (qui, current_date, 1)
    on conflict (user_id, jour) do update set nombre = a.nombre + 1 returning nombre into n;
  if n > 3000 then raise exception 'trop d''appels aujourd''hui' using hint = 'limite'; end if;
  delete from public.ia_appels where user_id = qui and jour < current_date - 7;
  return public.portail_get_api_key_for(qui, p_fournisseur);
end $$;

-- 7. Qui peut appeler quoi ------------------------------------------------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
            and (p.proname like 'ia\_tour%' or p.proname like 'ia\_chantier%' or p.proname in ('ia_sonner', 'ia_demander_tour', 'ia_arreter_tour')) loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.proname in ('ia_tour_prendre', 'ia_tour_ecrire', 'ia_tour_avancer', 'ia_tour_rendre') then
      execute format('grant execute on function %s to anon', f.sig);
    elsif f.proname = 'ia_tour_cle' then
      execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname in ('ia_demander_tour', 'ia_arreter_tour', 'ia_tour_allumee', 'ia_chantier_ouvrir', 'ia_chantier_dire', 'ia_chantier_geste') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.ia_reponses, public.ia_chantiers, public.ia_chantier_messages;
  end if;
end $$;

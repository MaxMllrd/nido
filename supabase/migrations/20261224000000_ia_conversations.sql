-- Nido IA : les conversations d'une personne avec ses agents, et l'ordre dans lequel ils se relaient.
--
-- La base garde la conversation, pas OpenCode : quand un agent n'a plus de quota, le suivant la reçoit d'ici et continue.
-- Rien n'est partagé : chacun ne voit que ses lignes. Ce n'est pas du chiffrement de bout en bout (comme le reste de Nido,
-- sauf Banque) : le serveur peut techniquement lire les messages.

create table if not exists public.ia_conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  titre       text not null check (char_length(titre) between 1 and 120),
  cree_le     timestamptz not null default now(),
  modifiee_le timestamptz not null default now(),
  unique (id, user_id)
);
create index if not exists ia_conversations_par_personne on public.ia_conversations (user_id, modifiee_le desc);

create table if not exists public.ia_messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null,
  user_id         uuid not null default auth.uid(),
  auteur          text not null check (auteur in ('moi', 'ia')),
  texte           text not null check (char_length(texte) between 1 and 200000),
  -- Pour une réponse : l'agent qui l'a écrite, et ceux qui n'ont pas pu : [{ "agent": "gemini", "raison": "quota" }, …]
  agent           text check (char_length(agent) <= 40),
  passages        jsonb not null default '[]' check (jsonb_typeof(passages) = 'array' and pg_column_size(passages) < 4000),
  cree_le         timestamptz not null default now(),
  -- Un message va toujours dans une conversation de la même personne.
  foreign key (conversation_id, user_id) references public.ia_conversations (id, user_id) on delete cascade
);
create index if not exists ia_messages_par_conversation on public.ia_messages (conversation_id, id);

create table if not exists public.ia_reglages (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- L'ordre des agents : [{ "id": "gemini", "actif": true }, …]
  agents  jsonb not null default '[]' check (jsonb_typeof(agents) = 'array' and pg_column_size(agents) < 4000)
);

-- Combien de questions aujourd'hui. À part, pour qu'effacer ses conversations ne remette pas le compte à zéro.
create table if not exists public.ia_compteur (
  user_id uuid not null references auth.users (id) on delete cascade,
  jour    date not null,
  nombre  int  not null default 0,
  primary key (user_id, jour)
);

alter table public.ia_conversations enable row level security;
alter table public.ia_messages enable row level security;
alter table public.ia_reglages enable row level security;
alter table public.ia_compteur enable row level security;

drop policy if exists "mes conversations" on public.ia_conversations;
create policy "mes conversations" on public.ia_conversations for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "mes messages" on public.ia_messages;
create policy "mes messages" on public.ia_messages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "mes agents" on public.ia_reglages;
create policy "mes agents" on public.ia_reglages for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.ia_conversations, public.ia_messages, public.ia_reglages, public.ia_compteur from anon, authenticated;
grant select, delete, update (titre) on public.ia_conversations to authenticated;
-- Une question passe par ia_demander ; seule la réponse s'ajoute directement.
grant select on public.ia_messages to authenticated;
grant insert (conversation_id, auteur, texte, agent, passages) on public.ia_messages to authenticated;
grant select, insert, update on public.ia_reglages to authenticated;

-- La conversation où l'on vient d'écrire remonte en tête.
create or replace function public.ia_messages_apres() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  update public.ia_conversations set modifiee_le = now() where id = new.conversation_id;
  return null;
end $$;
drop trigger if exists ia_messages_apres on public.ia_messages;
create trigger ia_messages_apres after insert on public.ia_messages for each row execute function public.ia_messages_apres();
revoke all on function public.ia_messages_apres() from public, anon, authenticated;

-- Pose une question : compte du jour, conversation créée au besoin, question gardée avant même que l'IA réponde.
-- p_texte null = redemander une réponse à la dernière question restée sans réponse.
create or replace function public.ia_demander(p_conversation uuid, p_texte text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  moi uuid := auth.uid();
  conv uuid := p_conversation;
  question text := btrim(p_texte);
  n int;
begin
  if moi is null then raise exception 'non connecté'; end if;
  if exists (select 1 from public.portail_app_blocks where user_id = moi and app_id = 'ia') then
    raise exception 'appli bloquée' using errcode = 'P0001', hint = 'bloquee';
  end if;
  if conv is not null and not exists (select 1 from public.ia_conversations where id = conv and user_id = moi) then
    raise exception 'conversation introuvable' using errcode = 'P0001', hint = 'introuvable';
  end if;
  if question is null then
    if conv is null or (select auteur from public.ia_messages where conversation_id = conv order by id desc limit 1) is distinct from 'moi' then
      raise exception 'aucune question en attente' using errcode = 'P0001', hint = 'rien';
    end if;
  elsif char_length(question) not between 1 and 30000 then
    raise exception 'question vide ou trop longue' using errcode = 'P0001', hint = 'longueur';
  end if;

  insert into public.ia_compteur as c (user_id, jour, nombre) values (moi, current_date, 1)
    on conflict (user_id, jour) do update set nombre = c.nombre + 1 returning nombre into n;
  if n > 200 then raise exception 'trop de questions aujourd''hui' using errcode = 'P0001', hint = 'limite'; end if;
  delete from public.ia_compteur where user_id = moi and jour < current_date - 7;

  if question is not null then
    if conv is null then
      insert into public.ia_conversations (user_id, titre)
        values (moi, left(btrim(regexp_replace(question, '\s+', ' ', 'g')), 60)) returning id into conv;
    end if;
    insert into public.ia_messages (conversation_id, user_id, auteur, texte) values (conv, moi, 'moi', question);
  end if;
  return conv;
end $$;
revoke all on function public.ia_demander(uuid, text) from public, anon;
grant execute on function public.ia_demander(uuid, text) to authenticated;

-- La réponse arrive aussi sur les autres appareils, et au retour sur l'appli.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.ia_messages, public.ia_conversations;
  end if;
exception when duplicate_object then null;
end $$;

-- L'appli dans le catalogue du portail. Cachée tant que son site n'est pas en ligne : l'activer ensuite dans Admin › Applis.
insert into public.portail_apps (id, nom, atelier, description, adresse, icone, couleur, couleur_claire, miniature, categorie, ordre, actif) values
 ('ia', 'Nido IA', 'Assistant', 'Discute avec une IA. Quand un agent n’a plus de quota, un autre prend le relais sans perdre le fil.',
  '/ia/', '💬', '#4f56d3', '#ebecfd', '/miniatures/ia.svg', 'maison', 70, false)
on conflict (id) do nothing;

-- Nido Social : discussion de groupe. Chaque groupe Nido (core_groupes) a sa discussion, lisible par ses membres
-- seulement. Quitter le groupe (ou en être retiré) coupe l'accès aussitôt : les droits suivent core_membres.
-- Toutes les écritures passent par les fonctions social_groupe_* ; les messages d'une personne que j'ai bloquée
-- ne me sont pas montrés.

-- 1. Tables ----------------------------------------------------------------------------------------------------
create table public.social_messages_groupe (
  id bigint generated always as identity primary key,
  groupe_id uuid not null references public.core_groupes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  texte text not null check (length(texte) between 1 and 2000),
  cree_le timestamptz not null default now()
);
create index social_messages_groupe_fil on public.social_messages_groupe (groupe_id, id desc);
create index social_messages_groupe_auteur on public.social_messages_groupe (user_id, cree_le desc);

-- Jusqu'où chacun a lu chaque discussion (pour les non-lus).
create table public.social_groupe_lu (
  groupe_id uuid not null references public.core_groupes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  lu_jusqua bigint not null default 0,
  primary key (groupe_id, user_id)
);

alter table public.social_messages_groupe enable row level security;
alter table public.social_groupe_lu enable row level security;

-- 2. Lecture -----------------------------------------------------------------------------------------------------
create policy "discussions de mes groupes" on public.social_messages_groupe for select to authenticated
  using (public.core_est_membre(groupe_id)
         and not exists (select 1 from public.social_blocages b
                         where b.user_id = (select auth.uid()) and b.bloque = social_messages_groupe.user_id));
create policy "ma lecture" on public.social_groupe_lu for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.social_messages_groupe, public.social_groupe_lu to authenticated;

-- 3. Écriture ----------------------------------------------------------------------------------------------------
create or replace function public.social_groupe_envoyer(p_groupe uuid, p_texte text) returns bigint
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); mid bigint; t text := trim(coalesce(p_texte, ''));
begin
  if moi is null then raise exception 'non connecté'; end if;
  if not public.core_est_membre(p_groupe) then raise exception 'tu ne fais pas partie de ce groupe'; end if;
  if t = '' then raise exception 'message vide'; end if;
  if length(t) > 2000 then raise exception 'message trop long (2000 caractères au plus)'; end if;
  -- Mêmes limites que les discussions à deux, toutes discussions confondues.
  if (select count(*) from public.social_messages where user_id = moi and cree_le > now() - interval '1 minute')
     + (select count(*) from public.social_messages_groupe where user_id = moi and cree_le > now() - interval '1 minute') >= 30 then
    raise exception 'doucement : trop de messages en une minute';
  end if;
  if (select count(*) from public.social_messages where user_id = moi and cree_le > now() - interval '1 day')
     + (select count(*) from public.social_messages_groupe where user_id = moi and cree_le > now() - interval '1 day') >= 1000 then
    raise exception 'limite de messages du jour atteinte';
  end if;
  insert into public.social_messages_groupe (groupe_id, user_id, texte) values (p_groupe, moi, t) returning id into mid;
  insert into public.social_groupe_lu (groupe_id, user_id, lu_jusqua) values (p_groupe, moi, mid)
  on conflict (groupe_id, user_id) do update set lu_jusqua = greatest(public.social_groupe_lu.lu_jusqua, excluded.lu_jusqua);
  perform public.social_attribuer(moi, 'premier_message');
  return mid;
end $$;

create or replace function public.social_groupe_marquer_lu(p_groupe uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); dernier bigint;
begin
  if not public.core_est_membre(p_groupe) then raise exception 'tu ne fais pas partie de ce groupe'; end if;
  select coalesce(max(id), 0) into dernier from public.social_messages_groupe where groupe_id = p_groupe;
  insert into public.social_groupe_lu (groupe_id, user_id, lu_jusqua) values (p_groupe, moi, dernier)
  on conflict (groupe_id, user_id) do update set lu_jusqua = greatest(public.social_groupe_lu.lu_jusqua, excluded.lu_jusqua);
end $$;

-- Effacer un message : le sien, ou n'importe lequel pour qui gère le groupe (propriétaire ou admin du groupe).
create or replace function public.social_groupe_effacer(p_message bigint) returns void
  language plpgsql security definer set search_path = '' as $$
declare m public.social_messages_groupe;
begin
  select * into m from public.social_messages_groupe where id = p_message;
  if m.id is null or not public.core_est_membre(m.groupe_id)
     or (m.user_id <> auth.uid() and not public.core_gere_groupe(m.groupe_id)) then
    raise exception 'message introuvable';
  end if;
  delete from public.social_messages_groupe where id = p_message;
end $$;

-- 4. Ce que l'écran affiche ---------------------------------------------------------------------------------------
-- Mes groupes avec leur discussion : membres, non-lus, dernier message (auteur bloqué exclu).
create or replace function public.social_mes_discussions_groupe()
  returns table (groupe_id uuid, nom text, type text, membres int, non_lus int, dernier_message timestamptz,
                 auteur text, apercu text)
  language sql stable security definer set search_path = '' as $$
  with moi as (select auth.uid() as id),
  g as (select c.id, c.nom, c.type from public.core_groupes c join public.core_membres m on m.groupe_id = c.id, moi
        where m.user_id = moi.id),
  visibles as (
    select x.* from public.social_messages_groupe x, moi
    where x.groupe_id in (select id from g)
      and not exists (select 1 from public.social_blocages b where b.user_id = moi.id and b.bloque = x.user_id))
  select g.id, g.nom, g.type,
         (select count(*)::int from public.core_membres m where m.groupe_id = g.id),
         (select count(*)::int from visibles v, moi where v.groupe_id = g.id and v.user_id <> moi.id
            and v.id > coalesce((select l.lu_jusqua from public.social_groupe_lu l where l.groupe_id = g.id and l.user_id = moi.id), 0)),
         d.cree_le,
         case when d.user_id is null then null when d.user_id = (select id from moi) then 'Toi'
              else coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur') end,
         left(d.texte, 80)
  from g
  left join lateral (select v.user_id, v.cree_le, v.texte from visibles v where v.groupe_id = g.id order by v.id desc limit 1) d on true
  left join public.portail_profiles p on p.user_id = d.user_id
  order by d.cree_le desc nulls last, g.nom
$$;

-- Les messages d'une discussion (les 200 derniers, ou ceux d'avant p_avant), avec prénom et avatar de l'auteur.
create or replace function public.social_groupe_messages(p_groupe uuid, p_avant bigint default null)
  returns table (id bigint, user_id uuid, nom text, avatar text, texte text, cree_le timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.core_est_membre(p_groupe) then raise exception 'tu ne fais pas partie de ce groupe'; end if;
  return query
  select x.id, x.user_id, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), p.avatar, x.texte, x.cree_le
  from (select * from public.social_messages_groupe m
        where m.groupe_id = p_groupe and (p_avant is null or m.id < p_avant)
          and not exists (select 1 from public.social_blocages b where b.user_id = auth.uid() and b.bloque = m.user_id)
        order by m.id desc limit 200) x
  left join public.portail_profiles p on p.user_id = x.user_id
  order by x.id;
end $$;

-- 5. Droits -------------------------------------------------------------------------------------------------------
do $$ declare f text; begin
  foreach f in array array[
    'social_groupe_envoyer(uuid, text)', 'social_groupe_marquer_lu(uuid)', 'social_groupe_effacer(bigint)',
    'social_mes_discussions_groupe()', 'social_groupe_messages(uuid, bigint)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6. En direct ----------------------------------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.social_messages_groupe;
exception when duplicate_object then null; end $$;

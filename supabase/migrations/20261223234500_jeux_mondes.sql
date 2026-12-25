-- Nido Jeux : « Notre nid », un foyer qui dure (jeu de vie à deux).
--   * un seul monde par salon (donc par duo), que l'un ou l'autre peut faire vivre, même seul ;
--   * le navigateur fait passer le temps et range ici l'état ; le serveur n'accepte qu'une SUITE DIRECTE de ce qu'il a :
--     deux appareils qui auraient continué chacun de leur côté ne peuvent pas s'écraser ;
--   * une copie de la veille est gardée, au cas où une mise à jour abîmerait une sauvegarde ;
--   * les souvenirs sont recopiés dans un album qui ne s'efface pas ;
--   * l'API ne fait que lire : l'écriture passe par une fonction security definer.
-- Le contenu du monde vient du navigateur des deux joueurs : il ne donne ni droit ni trophée.
-- À appliquer APRÈS 20261223030000_jeux_questions.

-- user_id = la personne qui a rangé en dernier.
create table public.jeux_mondes (
  salon uuid primary key references public.jeux_salons (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  etat jsonb not null check (jsonb_typeof(etat) = 'object' and pg_column_size(etat) < 200000),
  sid bigint not null,
  n bigint not null,
  veille jsonb,
  veille_le timestamptz,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create index jeux_mondes_user on public.jeux_mondes (user_id);

create table public.jeux_souvenirs (
  salon uuid not null references public.jeux_mondes (salon) on delete cascade,
  k int not null check (k between 1 and 5000),
  minute bigint not null check (minute >= 0),
  emoji text not null check (char_length(emoji) between 1 and 16),
  texte text not null check (char_length(texte) between 1 and 200),
  cree_le timestamptz not null default now(),
  primary key (salon, k)
);

alter table public.jeux_mondes enable row level security;
alter table public.jeux_souvenirs enable row level security;
revoke all on public.jeux_mondes, public.jeux_souvenirs from anon, authenticated;
grant select on public.jeux_mondes, public.jeux_souvenirs to authenticated;
create policy "mondes de mes salons" on public.jeux_mondes for select to authenticated using ((select public.jeux_acces(salon)));
create policy "souvenirs de mes salons" on public.jeux_souvenirs for select to authenticated using ((select public.jeux_acces(salon)));

create or replace function public.jeux_monde_lire(p_salon uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  return (select etat from public.jeux_mondes where salon = p_salon);
end $$;

-- etat.sid = la session qui écrit, etat.n = son numéro croissant, etat.lignee = [{s, n}] : les sessions dont elle est la suite.
-- Rend false si le serveur a déjà autre chose : le navigateur repart alors de la version du serveur.
create or replace function public.jeux_monde_sauver(p_salon uuid, p_etat jsonb) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare m public.jeux_mondes; s bigint; v bigint;
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  if jsonb_typeof(p_etat) is distinct from 'object' or jsonb_typeof(p_etat -> 'sid') is distinct from 'number' or jsonb_typeof(p_etat -> 'n') is distinct from 'number'
     or jsonb_typeof(p_etat -> 'lignee') is distinct from 'array' or jsonb_typeof(p_etat -> 'album') is distinct from 'array'
     or jsonb_array_length(p_etat -> 'lignee') > 20 or jsonb_array_length(p_etat -> 'album') > 60 then
    raise exception 'sauvegarde illisible';
  end if;
  s := (p_etat ->> 'sid')::bigint;
  v := (p_etat ->> 'n')::bigint;
  -- Une écriture à la fois par salon, y compris pour la toute première.
  perform 1 from public.jeux_salons where id = p_salon for update;
  select * into m from public.jeux_mondes where salon = p_salon;
  if not found then
    insert into public.jeux_mondes (salon, user_id, etat, sid, n) values (p_salon, auth.uid(), p_etat, s, v);
  elsif (m.sid = s and m.n <= v)
     or exists (select 1 from jsonb_to_recordset(p_etat -> 'lignee') as l(s bigint, n bigint) where l.s = m.sid and m.n <= l.n) then
    update public.jeux_mondes set etat = p_etat, sid = s, n = v, user_id = auth.uid(), maj_le = now(),
      veille = case when m.veille_le is null or m.veille_le < now() - interval '1 day' then m.etat else m.veille end,
      veille_le = case when m.veille_le is null or m.veille_le < now() - interval '1 day' then now() else m.veille_le end
     where salon = p_salon;
  else
    return false;
  end if;
  insert into public.jeux_souvenirs (salon, k, minute, emoji, texte)
  select p_salon, a.k, a.m, left(a.e, 16), left(a.x, 200) from jsonb_to_recordset(p_etat -> 'album') as a(k int, m bigint, e text, x text)
   where a.k between 1 and 5000 and a.m >= 0 and a.e <> '' and a.x <> ''
  on conflict (salon, k) do nothing;
  return true;
end $$;

-- Les foyers à retrouver depuis l'accueil des jeux.
create or replace function public.jeux_mondes_lister()
  returns table (salon uuid, autre uuid, nom text, avatar text, minute bigint, maj_le timestamptz)
  language sql stable security definer set search_path = '' as $$
  select m.salon, x.lui, coalesce(nullif(p.surnom, ''), nullif(p.prenom, ''), 'Utilisateur'), p.avatar,
         case when jsonb_typeof(m.etat -> 'minute') = 'number' then (m.etat ->> 'minute')::numeric::bigint else 0 end, m.maj_le
  from public.jeux_mondes m
  join public.jeux_salons s on s.id = m.salon
  cross join lateral (select case when s.user_id = (select auth.uid()) then s.invite else s.user_id end as lui) x
  left join public.portail_profiles p on p.user_id = x.lui
  where (select auth.uid()) in (s.user_id, s.invite) and public.jeux_acces(m.salon)
  order by m.maj_le desc
$$;

do $$ declare f text; begin
  foreach f in array array['jeux_monde_lire(uuid)', 'jeux_monde_sauver(uuid, jsonb)', 'jeux_mondes_lister()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

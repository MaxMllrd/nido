-- Nido Banque (version de test) : un coffre chiffré par personne. Le serveur ne reçoit que du chiffré :
-- ni montant, ni libellé, ni nom de banque ou de compte. La clé reste sur les appareils (voir apps/banque/README.md).
-- Lecture et écriture : le propriétaire seul, et seulement avec la double authentification (aal2).

create table if not exists public.banque_coffres (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  sel_prf    text not null check (sel_prf ~ '^[A-Za-z0-9+/]{43}=$'),
  -- La clé du coffre, elle-même chiffrée : une enveloppe par clé d'accès, une pour le code de secours.
  enveloppes jsonb not null check (jsonb_typeof(enveloppes) = 'array' and jsonb_array_length(enveloppes) between 1 and 20
                                   and pg_column_size(enveloppes) < 50000),
  revision   int not null default 1
);

create table if not exists public.banque_blocs (
  id       uuid primary key,
  -- Effacer le coffre efface ses blocs : sans clé, ils ne serviraient plus à rien.
  user_id  uuid not null default auth.uid() references public.banque_coffres (user_id) on delete cascade,
  revision int not null default 1,
  donnees  text not null check (char_length(donnees) <= 4000000 and donnees ~ '^[A-Za-z0-9+/]+={0,2}$')
);
create index if not exists banque_blocs_user on public.banque_blocs (user_id, id);

alter table public.banque_coffres enable row level security;
alter table public.banque_blocs enable row level security;

drop policy if exists "coffre a soi" on public.banque_coffres;
create policy "coffre a soi" on public.banque_coffres for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2');
drop policy if exists "blocs a soi" on public.banque_blocs;
create policy "blocs a soi" on public.banque_blocs for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2');

revoke all on public.banque_coffres, public.banque_blocs from anon, authenticated;
grant select, insert, update, delete on public.banque_coffres, public.banque_blocs to authenticated;

-- La révision avance d'un cran à chaque écriture : deux appareils ne peuvent pas s'écraser l'un l'autre.
create or replace function public.banque_avant() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.revision <> 1 then raise exception 'la première révision est 1'; end if;
  else
    if new.user_id <> old.user_id then raise exception 'le propriétaire ne change pas'; end if;
    if new.revision <> old.revision + 1 then raise exception 'révision périmée'; end if;
  end if;
  return new;
end $$;
revoke all on function public.banque_avant() from public, anon, authenticated;
drop trigger if exists banque_coffres_avant on public.banque_coffres;
create trigger banque_coffres_avant before insert or update on public.banque_coffres
  for each row execute function public.banque_avant();
drop trigger if exists banque_blocs_avant on public.banque_blocs;
create trigger banque_blocs_avant before insert or update on public.banque_blocs
  for each row execute function public.banque_avant();

-- Garde-fou de place : 1000 blocs par personne (un bloc = un mois d'un compte, soit des dizaines d'années).
create or replace function public.banque_blocs_plafond() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.banque_blocs where user_id = new.user_id) >= 1000 then
    raise exception 'coffre plein (1000 blocs)';
  end if;
  return new;
end $$;
revoke all on function public.banque_blocs_plafond() from public, anon, authenticated;
drop trigger if exists banque_blocs_plafond on public.banque_blocs;
create trigger banque_blocs_plafond before insert on public.banque_blocs
  for each row execute function public.banque_blocs_plafond();

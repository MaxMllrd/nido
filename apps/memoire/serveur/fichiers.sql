-- Les documents joints aux notes, seulement sur le serveur de la maison : ils n'auraient pas la place sur Supabase.
-- Un document = des morceaux chiffrés sur l'appareil (src/coeur/fichiers.ts). Ni son nom, ni son genre ne sont ici.
-- Se relance sans danger (memoire.sh installer).

create table if not exists public.memoire_fichiers (
  id        uuid not null,
  numero    int not null check (numero between 0 and 199),
  -- Soit à une personne, soit à une base commune ; effacé avec elle.
  user_id   uuid references public.memoire_coffres (user_id) on delete cascade,
  commun_id uuid references public.memoire_communs (id) on delete cascade,
  donnees   text not null check (char_length(donnees) <= 1500000 and donnees ~ '^[A-Za-z0-9+/]+={0,2}$'),
  primary key (id, numero),
  check (num_nonnulls(user_id, commun_id) = 1)
);
-- Du chiffré ne se compresse pas ; rangé tel quel, sa taille se lit sans le relire.
alter table public.memoire_fichiers alter column donnees set storage external;
create index if not exists memoire_fichiers_user on public.memoire_fichiers (user_id);
create index if not exists memoire_fichiers_commun on public.memoire_fichiers (commun_id);

alter table public.memoire_fichiers enable row level security;
drop policy if exists "fichiers a soi" on public.memoire_fichiers;
create policy "fichiers a soi" on public.memoire_fichiers for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()) ->> 'aal' = 'aal2');
drop policy if exists "fichiers du commun" on public.memoire_fichiers;
create policy "fichiers du commun" on public.memoire_fichiers for all to authenticated
  using (public.memoire_commun_membre(commun_id)) with check (public.memoire_commun_membre(commun_id));
revoke all on public.memoire_fichiers from public, anon, authenticated;
-- Un document ne se modifie pas : on en dépose un autre.
grant select, insert, delete on public.memoire_fichiers to authenticated;

-- 20 Go par base, comptés sans RLS (security definer).
create or replace function public.memoire_fichiers_place() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare total bigint;
begin
  if new.user_id is not null then select sum(octet_length(donnees)) into total from public.memoire_fichiers where user_id = new.user_id;
  else select sum(octet_length(donnees)) into total from public.memoire_fichiers where commun_id = new.commun_id; end if;
  if total > 20000000000 then raise exception 'plus de place pour les documents (20 Go)'; end if;
  return null;
end $$;
revoke all on function public.memoire_fichiers_place() from public, anon, authenticated;
drop trigger if exists memoire_fichiers_place on public.memoire_fichiers;
create trigger memoire_fichiers_place after insert on public.memoire_fichiers
  for each row execute function public.memoire_fichiers_place();

-- Recopie un document dans une autre base. Sans droit particulier : les règles ci-dessus disent ce qu'on peut lire et écrire.
create or replace function public.memoire_fichier_copier(p_de uuid, p_vers uuid, p_commun uuid) returns void
  language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.memoire_fichiers (id, numero, user_id, commun_id, donnees)
    select p_vers, numero, case when p_commun is null then (select auth.uid()) end, p_commun, donnees
    from public.memoire_fichiers where id = p_de;
  if not found then raise exception 'ce document n''est plus sur le serveur'; end if;
end $$;
revoke all on function public.memoire_fichier_copier(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.memoire_fichier_copier(uuid, uuid, uuid) to authenticated;

-- Le texte lu dans les documents se range avec les notes : la tour a la place, contrairement à Supabase.
create or replace function public.memoire_verifier_place(p_nombre bigint, p_octets bigint) returns void
  language plpgsql immutable set search_path = '' as $$
begin
  if p_nombre > 20000 then raise exception 'base pleine (20 000 notes)'; end if;
  if p_octets > 150000000 then raise exception 'base pleine (150 Mo)'; end if;
end $$;
revoke all on function public.memoire_verifier_place(bigint, bigint) from public, anon, authenticated;
notify pgrst, 'reload schema';

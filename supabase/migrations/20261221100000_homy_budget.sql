-- Homy : budget du foyer (catégories communes et perso rangées par thème, charges fixes, cagnottes, dépenses,
-- vrais montants des charges fixes mois par mois).
-- Un foyer appartient à la personne qui l'a créé ; il s'ouvre aux autres par un partage Nido Core
-- (core_partager('homy_foyer', id, groupe, null, 'ecriture')). Sans partage, personne d'autre ne voit rien.
-- Tout ce qui est dans un foyer partagé est visible et modifiable par ses membres (choix de Homy).

create table public.homy_foyers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nom text not null default 'Notre foyer' check (length(trim(nom)) between 1 and 60),
  cree_le timestamptz not null default now()
);
create index homy_foyers_user on public.homy_foyers (user_id);

-- genre : variable = budget du mois que l'on dépense ; fixe = charge prélevée (montant et jour, mensuelle
-- ou annuelle, comptée 1/12 par mois) ; cagnotte = objectif d'épargne que les versements remplissent.
-- montant : budget mensuel, montant de la charge ou objectif de la cagnotte, selon le genre.
create table public.homy_categories (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null references public.homy_foyers (id) on delete cascade,
  nom text not null check (length(trim(nom)) between 1 and 40),
  portee text not null default 'commun' check (portee in ('commun', 'perso')),
  personne uuid references auth.users (id) on delete cascade,
  genre text not null default 'variable' check (genre in ('variable', 'fixe', 'cagnotte')),
  montant numeric(10, 2) not null default 0 check (montant >= 0 and montant < 1000000),
  periodicite text not null default 'mensuel' check (periodicite in ('mensuel', 'annuel')),
  jour smallint check (jour between 1 and 31),
  couleur text not null default 'peche' check (couleur ~ '^[a-z]{2,12}$'),
  icone text not null default 'circle' check (icone ~ '^[a-z0-9-]{1,30}$'),
  theme text not null default 'autres' check (theme ~ '^[a-z_]{2,20}$'),  -- logement, energie… (liste dans l'appli)
  ordre int not null default 0,
  archivee boolean not null default false,
  cree_le timestamptz not null default now(),
  check ((portee = 'perso') = (personne is not null)),
  unique (foyer_id, id)
);
create index homy_categories_foyer on public.homy_categories (foyer_id);

create table public.homy_depenses (
  id uuid primary key default gen_random_uuid(),
  foyer_id uuid not null,
  categorie_id uuid not null,
  montant numeric(10, 2) not null check (montant > 0 and montant < 1000000),
  le date not null default current_date,
  paye_par uuid references auth.users (id) on delete set null,
  note text check (length(note) <= 120),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,  -- qui l'a saisie
  cree_le timestamptz not null default now(),
  -- La catégorie appartient forcément au même foyer que la dépense.
  foreign key (foyer_id, categorie_id) references public.homy_categories (foyer_id, id) on delete cascade
);
create index homy_depenses_foyer_le on public.homy_depenses (foyer_id, le desc);
create index homy_depenses_categorie on public.homy_depenses (categorie_id);

-- Vrai montant d'une charge fixe pour un mois (facture d'électricité…) ; remplace l'estimation de ce mois.
create table public.homy_reels (
  foyer_id uuid not null,
  categorie_id uuid not null,
  mois date not null check (extract(day from mois) = 1),
  montant numeric(10, 2) not null check (montant >= 0 and montant < 1000000),
  user_id uuid default auth.uid() references auth.users (id) on delete set null,  -- qui l'a saisi
  cree_le timestamptz not null default now(),
  primary key (categorie_id, mois),
  foreign key (foyer_id, categorie_id) references public.homy_categories (foyer_id, id) on delete cascade
);
create index homy_reels_foyer on public.homy_reels (foyer_id, mois);

alter table public.homy_foyers enable row level security;
alter table public.homy_categories enable row level security;
alter table public.homy_depenses enable row level security;
alter table public.homy_reels enable row level security;

revoke all on public.homy_foyers, public.homy_categories, public.homy_depenses, public.homy_reels from anon, authenticated;
grant select, insert, delete on public.homy_foyers, public.homy_categories, public.homy_depenses, public.homy_reels to authenticated;
grant update (nom) on public.homy_foyers to authenticated;
grant update (nom, portee, personne, genre, montant, periodicite, jour, couleur, icone, theme, ordre, archivee)
  on public.homy_categories to authenticated;
grant update (categorie_id, montant, le, paye_par, note) on public.homy_depenses to authenticated;
grant update (montant) on public.homy_reels to authenticated;

-- Peut-on lire (ou modifier) ce foyer ? Propriétaire, ou partage Nido Core.
create or replace function public.homy_peut(p_foyer uuid, p_droit text default 'lecture') returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.homy_foyers f
                 where f.id = p_foyer and public.core_peut('homy_foyer', f.id::text, f.user_id, p_droit))
$$;
revoke all on function public.homy_peut(uuid, text) from public, anon;
grant execute on function public.homy_peut(uuid, text) to authenticated;

create policy "foyers lisibles" on public.homy_foyers for select to authenticated
  using (user_id = (select auth.uid()) or public.core_peut('homy_foyer', id::text, user_id));
create policy "créer son foyer" on public.homy_foyers for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "renommer son foyer" on public.homy_foyers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "supprimer son foyer" on public.homy_foyers for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "catégories lisibles" on public.homy_categories for select to authenticated
  using (public.homy_peut(foyer_id));
create policy "catégories ajoutées" on public.homy_categories for insert to authenticated
  with check (public.homy_peut(foyer_id, 'ecriture'));
create policy "catégories modifiées" on public.homy_categories for update to authenticated
  using (public.homy_peut(foyer_id, 'ecriture')) with check (public.homy_peut(foyer_id, 'ecriture'));
create policy "catégories supprimées" on public.homy_categories for delete to authenticated
  using (public.homy_peut(foyer_id, 'ecriture'));

create policy "dépenses lisibles" on public.homy_depenses for select to authenticated
  using (public.homy_peut(foyer_id));
create policy "dépenses ajoutées" on public.homy_depenses for insert to authenticated
  with check (user_id = (select auth.uid()) and public.homy_peut(foyer_id, 'ecriture'));
create policy "dépenses modifiées" on public.homy_depenses for update to authenticated
  using (public.homy_peut(foyer_id, 'ecriture')) with check (public.homy_peut(foyer_id, 'ecriture'));
create policy "dépenses supprimées" on public.homy_depenses for delete to authenticated
  using (public.homy_peut(foyer_id, 'ecriture'));

create policy "réels lisibles" on public.homy_reels for select to authenticated
  using (public.homy_peut(foyer_id));
create policy "réels ajoutés" on public.homy_reels for insert to authenticated
  with check (user_id = (select auth.uid()) and public.homy_peut(foyer_id, 'ecriture'));
create policy "réels modifiés" on public.homy_reels for update to authenticated
  using (public.homy_peut(foyer_id, 'ecriture')) with check (public.homy_peut(foyer_id, 'ecriture'));
create policy "réels supprimés" on public.homy_reels for delete to authenticated
  using (public.homy_peut(foyer_id, 'ecriture'));

-- Nido Core : le foyer devient un type partageable (on ne partage que son propre foyer).
-- Reprend les branches existantes (dIAy, documents) à l'identique.
create or replace function public.core_proprietaire_ressource(p_type text, p_id text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  case p_type
    when 'diay_projet' then
      return (select user_id from diay.projects where id = p_id and user_id = (select auth.uid()) and not deleted);
    when 'document' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select proprietaire from public.core_documents where id = p_id::uuid and supprime_le is null);
    when 'homy_foyer' then
      if p_id !~ '^[0-9a-f-]{36}$' then return null; end if;
      return (select user_id from public.homy_foyers where id = p_id::uuid);
    else return null;
  end case;
end $$;
revoke all on function public.core_proprietaire_ressource(text, text) from public, anon, authenticated;

-- Portail « Mes ateliers » : catalogue d'applis, profil et préférences synchronisés
-- entre tous les appareils (site, mobile, Windows, Mac), applis masquées par
-- utilisateur, clés API (chiffrées dans Supabase Vault) et suggestions.
-- Tables dans le schéma public, préfixe portail_ (aucun schéma à exposer).
-- Appliqué sur le projet partagé xekskwmyyafnjuumunqc (migration « portail_init »).

-- 1. Catalogue des applis : lisible par tout utilisateur connecté.
--    Ajouter une appli = une ligne de plus (SQL Editor ou service_role).
create table if not exists public.portail_apps (
  id text primary key,
  nom text not null,
  atelier text not null,
  description text not null default '',
  note text,
  adresse text not null,           -- chemin sur le site (/mecanique/) ou adresse complète
  icone text not null default '✨',
  couleur text not null default '#6366f1',
  couleur_claire text not null default '#eef2ff',
  miniature text,
  logiciel text,                   -- dossier du bucket « logiciels » (version PC), sinon null
  ordre int not null default 100,
  actif boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.portail_apps enable row level security;
drop policy if exists "catalogue lisible" on public.portail_apps;
create policy "catalogue lisible" on public.portail_apps for select to authenticated using (actif);
grant select on public.portail_apps to authenticated;

insert into public.portail_apps (id, nom, atelier, description, note, adresse, icone, couleur, couleur_claire, miniature, logiciel, ordre) values
 ('mecanique','Auto dIAg','Atelier mécanique','Diagnostic auto, codes défaut expliqués, garage, entretien, pièces et assistant IA.','Le branchement sur la voiture (ELM327) se fait avec le logiciel PC.','/mecanique/','🔧','#1565c0','#e3edfb','/miniatures/mecanique.jpg','autodiag',10),
 ('menuiserie','dIAy','Atelier menuiserie','Conception de meubles, plans cotés, débit, calepinage, liste d’achat et stock.',null,'/#menuiserie','🪚','#7a5230','#f3e8da','/miniatures/menuiserie.jpg','diay',20),
 ('anglais','Parley','Atelier anglais','Apprendre l’anglais américain en jouant avec une IA : enquête, traducteur saboteur, mises en situation, lexique et révisions.',null,'/anglais/','🗣️','#5b4bff','#ece9ff','/miniatures/anglais.jpg',null,30)
on conflict (id) do nothing;

-- 2. Profil + préférences : une ligne par utilisateur, synchronisée en direct.
--    preferences = { theme: 'systeme'|'clair'|'sombre', accent: '#rrggbb',
--                    menu: 'auto'|'lateral'|'bas', densite: 'confort'|'compact',
--                    animations: boolean }  (les applis peuvent y ajouter leurs clés)
create table if not exists public.portail_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  prenom text,
  nom text,
  surnom text,
  avatar text,                      -- un emoji
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.portail_profiles enable row level security;
drop policy if exists "profil personnel" on public.portail_profiles;
create policy "profil personnel" on public.portail_profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.portail_profiles to authenticated;

-- 3. Applis masquées et ordre, par utilisateur.
create table if not exists public.portail_app_prefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  app_id text not null references public.portail_apps (id) on delete cascade,
  masquee boolean not null default false,
  position int,
  updated_at timestamptz not null default now(),
  primary key (user_id, app_id)
);
alter table public.portail_app_prefs enable row level security;
drop policy if exists "visibilite personnelle" on public.portail_app_prefs;
create policy "visibilite personnelle" on public.portail_app_prefs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.portail_app_prefs to authenticated;
create index if not exists portail_app_prefs_app on public.portail_app_prefs (app_id);

-- 4. Suggestions envoyées depuis le portail (copie gardée en base).
create table if not exists public.portail_suggestions (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  categorie text not null default 'idee',
  message text not null check (length(message) between 3 and 5000),
  created_at timestamptz not null default now()
);
alter table public.portail_suggestions enable row level security;
drop policy if exists "suggestions personnelles" on public.portail_suggestions;
create policy "suggestions personnelles" on public.portail_suggestions for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "envoyer une suggestion" on public.portail_suggestions;
create policy "envoyer une suggestion" on public.portail_suggestions for insert to authenticated
  with check ((select auth.uid()) = user_id);
grant select, insert on public.portail_suggestions to authenticated;
create index if not exists portail_suggestions_user on public.portail_suggestions (user_id);

-- 5. Clés API : le secret est chiffré dans Supabase Vault ; la table ne garde
--    que le fournisseur, un libellé et les 4 derniers caractères.
create table if not exists public.portail_api_keys (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fournisseur text not null check (fournisseur ~ '^[a-z0-9_-]{2,32}$'),  -- gemini, openai, anthropic, mistral…
  libelle text,
  apercu text not null,
  secret_id uuid not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, fournisseur)
);
alter table public.portail_api_keys enable row level security;
drop policy if exists "cles personnelles" on public.portail_api_keys;
create policy "cles personnelles" on public.portail_api_keys for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.portail_api_keys to authenticated;

-- Enregistrer / remplacer sa clé (appel : rpc('portail_set_api_key', {p_fournisseur, p_cle, p_libelle})).
create or replace function public.portail_set_api_key(p_fournisseur text, p_cle text, p_libelle text default null)
  returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  sid uuid;
  nom text;
begin
  if uid is null then raise exception 'non connecté'; end if;
  if p_cle is null or length(trim(p_cle)) < 8 then raise exception 'clé trop courte'; end if;
  nom := 'portail:' || uid || ':' || p_fournisseur;
  select secret_id into sid from public.portail_api_keys where user_id = uid and fournisseur = p_fournisseur;
  if sid is null then
    sid := vault.create_secret(trim(p_cle), nom, 'Clé API du portail');
  else
    perform vault.update_secret(sid, trim(p_cle), nom, 'Clé API du portail');
  end if;
  insert into public.portail_api_keys (user_id, fournisseur, libelle, apercu, secret_id, updated_at)
  values (uid, p_fournisseur, nullif(trim(p_libelle), ''), right(trim(p_cle), 4), sid, now())
  on conflict (user_id, fournisseur) do update
    set libelle = excluded.libelle, apercu = excluded.apercu, secret_id = excluded.secret_id, updated_at = now();
end $$;

-- Supprimer sa clé.
create or replace function public.portail_delete_api_key(p_fournisseur text)
  returns void language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  delete from public.portail_api_keys where user_id = auth.uid() and fournisseur = p_fournisseur
  returning secret_id into sid;
  if sid is not null then delete from vault.secrets where id = sid; end if;
end $$;

-- Lire sa clé en clair : c'est ce qu'appellent les sous-applis (même session).
create or replace function public.portail_get_api_key(p_fournisseur text)
  returns text language sql stable security definer set search_path = '' as $$
  select d.decrypted_secret from public.portail_api_keys k
  join vault.decrypted_secrets d on d.id = k.secret_id
  where k.user_id = auth.uid() and k.fournisseur = p_fournisseur
$$;

-- Pour les Edge Functions (service_role) : la clé d'un utilisateur donné.
create or replace function public.portail_get_api_key_for(p_user uuid, p_fournisseur text)
  returns text language sql stable security definer set search_path = '' as $$
  select d.decrypted_secret from public.portail_api_keys k
  join vault.decrypted_secrets d on d.id = k.secret_id
  where k.user_id = p_user and k.fournisseur = p_fournisseur
$$;

revoke all on function public.portail_set_api_key(text, text, text) from public, anon;
revoke all on function public.portail_delete_api_key(text) from public, anon;
revoke all on function public.portail_get_api_key(text) from public, anon;
revoke all on function public.portail_get_api_key_for(uuid, text) from public, anon, authenticated;
grant execute on function public.portail_set_api_key(text, text, text) to authenticated;
grant execute on function public.portail_delete_api_key(text) to authenticated;
grant execute on function public.portail_get_api_key(text) to authenticated;
grant execute on function public.portail_get_api_key_for(uuid, text) to service_role;

-- updated_at automatique.
create or replace function public.portail_touch() returns trigger
  language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists touch on public.portail_profiles;
create trigger touch before update on public.portail_profiles for each row execute function public.portail_touch();
drop trigger if exists touch on public.portail_app_prefs;
create trigger touch before update on public.portail_app_prefs for each row execute function public.portail_touch();

-- Mises à jour en direct entre appareils (thème changé sur mobile -> PC à jour).
do $$ begin
  alter publication supabase_realtime add table public.portail_profiles, public.portail_app_prefs, public.portail_api_keys;
exception when duplicate_object then null; end $$;

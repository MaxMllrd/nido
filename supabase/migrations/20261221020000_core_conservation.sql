-- Nido Core, S9 : durées de conservation des journaux, réglables par l'admin.
-- Minimisation RGPD : les traces de connexion et d'usage ne sont pas gardées indéfiniment.
-- Une purge tourne chaque nuit (pg_cron, gratuit sur Supabase) ; sans pg_cron, rien n'est purgé
-- et l'admin peut lancer la purge à la main. Aucune donnée personnelle de contenu n'est visée :
-- seulement des journaux techniques, et seulement au-delà de la durée choisie.

create table if not exists public.core_conservation (
  cible text primary key,
  jours int not null check (jours between 30 and 3650),
  description text not null,
  modifie_le timestamptz not null default now()
);
alter table public.core_conservation enable row level security;
drop policy if exists "durees lisibles" on public.core_conservation;
-- Lisible par tout utilisateur connecté : chacun peut savoir combien de temps ses traces sont gardées.
create policy "durees lisibles" on public.core_conservation for select to authenticated using (true);
grant select on public.core_conservation to authenticated;

insert into public.core_conservation (cible, jours, description) values
  ('portail_sessions', 90, 'Connexions au portail (appareil, adresse IP, durée)'),
  ('portail_app_usage', 180, 'Temps passé dans chaque appli'),
  ('core_journal', 365, 'Historique de sécurité de ton compte (partages, groupes, exports)'),
  ('portail_admin_journal', 730, 'Journal des actions d''administration'),
  ('portail_annonces', 90, 'Annonces expirées (après leur date de fin)')
on conflict (cible) do nothing;

-- Purge : supprime ce qui dépasse la durée de chaque cible. Renvoie le nombre de lignes par cible.
create or replace function public.core_appliquer_conservation() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  j int;
  n int;
  bilan jsonb := '{}'::jsonb;
begin
  select jours into j from public.core_conservation where cible = 'portail_sessions';
  delete from public.portail_sessions where coalesce(ended_at, last_seen_at, started_at) < now() - make_interval(days => j);
  get diagnostics n = row_count; bilan := bilan || jsonb_build_object('portail_sessions', n);

  select jours into j from public.core_conservation where cible = 'portail_app_usage';
  delete from public.portail_app_usage where coalesce(fin, debut) < now() - make_interval(days => j);
  get diagnostics n = row_count; bilan := bilan || jsonb_build_object('portail_app_usage', n);

  select jours into j from public.core_conservation where cible = 'core_journal';
  delete from public.core_journal where cree_le < now() - make_interval(days => j);
  get diagnostics n = row_count; bilan := bilan || jsonb_build_object('core_journal', n);

  select jours into j from public.core_conservation where cible = 'portail_admin_journal';
  delete from public.portail_admin_journal where cree_le < now() - make_interval(days => j);
  get diagnostics n = row_count; bilan := bilan || jsonb_build_object('portail_admin_journal', n);

  select jours into j from public.core_conservation where cible = 'portail_annonces';
  delete from public.portail_annonces where expire_le is not null and expire_le < now() - make_interval(days => j);
  get diagnostics n = row_count; bilan := bilan || jsonb_build_object('portail_annonces', n);

  return bilan;
end $$;
revoke all on function public.core_appliquer_conservation() from public, anon, authenticated;

-- Réglage par l'admin (double authentification exigée par portail_is_admin), tracé dans son journal.
create or replace function public.core_regler_conservation(p_cible text, p_jours int) returns void
  language plpgsql security definer set search_path = '' as $$
declare avant int;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''admin'; end if;
  select jours into avant from public.core_conservation where cible = p_cible for update;
  if avant is null then raise exception 'cible inconnue : %', p_cible; end if;
  if p_jours is null or p_jours not between 30 and 3650 then raise exception 'durée entre 30 et 3650 jours'; end if;
  update public.core_conservation set jours = p_jours, modifie_le = now() where cible = p_cible;
  insert into public.portail_admin_journal (admin_id, action, details)
  values (auth.uid(), 'conservation', jsonb_build_object('cible', p_cible, 'avant', avant, 'apres', p_jours));
end $$;
revoke all on function public.core_regler_conservation(text, int) from public, anon;
grant execute on function public.core_regler_conservation(text, int) to authenticated;

-- Purge à la main par l'admin (utile sans pg_cron).
create or replace function public.core_purger_maintenant() returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare bilan jsonb;
begin
  if not public.portail_is_admin() then raise exception 'réservé à l''admin'; end if;
  bilan := public.core_appliquer_conservation();
  insert into public.portail_admin_journal (admin_id, action, details) values (auth.uid(), 'purge', bilan);
  return bilan;
end $$;
revoke all on function public.core_purger_maintenant() from public, anon;
grant execute on function public.core_purger_maintenant() to authenticated;

-- Purge chaque nuit à 3 h 30 UTC, si pg_cron est disponible (Supabase : oui ; base de test : non).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('nido-conservation', '30 3 * * *', 'select public.core_appliquer_conservation()');
  end if;
end $$;

-- Index pour que la purge ne parcoure pas toute la table.
create index if not exists core_journal_date on public.core_journal (cree_le);

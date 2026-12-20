-- Sécurisation, étape 1 de l'audit Nido Core (voir docs/nido-core/audit.md).
-- Aucune donnée supprimée ni modifiée : seulement des droits resserrés.

-- S4. Progression Parley : chacun ne lit plus que la sienne (aucun écran ne lit celle des autres).
--     Les profils Parley restent lisibles par les connectés : le classement « duo » de l'accueil
--     s'en sert. Ils seront limités aux membres d'un même groupe avec les groupes de Nido Core.
drop policy if exists "parley skills read" on public.parley_skill_progress;
create policy "parley skills read own" on public.parley_skill_progress for select to authenticated
  using ((select auth.uid()) = user_id);

-- S11. Fonctions de déclencheurs : appelées par la base seulement, jamais par l'API.
revoke all on function public.portail_suggestion_auteur() from public, anon, authenticated;
revoke all on function public.portail_touch() from public, anon, authenticated;

-- Droits par défaut de Supabase sur le schéma public : les tables d'administration sans policy
-- n'ont pas à être accessibles en écriture par l'API même si RLS les protège déjà.
revoke insert, update, delete, truncate, references, trigger on public.portail_admins, public.portail_bans from anon, authenticated;

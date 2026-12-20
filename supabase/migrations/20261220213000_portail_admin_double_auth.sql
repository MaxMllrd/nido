-- Administration réservée aux sessions avec double authentification (aal2).
-- Un mot de passe volé ne suffit plus pour administrer : il faut aussi le code TOTP.
-- portail_is_admin() est utilisée par toutes les fonctions admin et par les policies
-- (« … ou admin ») : la règle s'applique partout d'un coup.

create or replace function public.portail_is_admin() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.portail_admins where user_id = (select auth.uid()))
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2'
$$;

-- Ce que le portail affiche : le compte est-il admin, et la session peut-elle administrer ?
create or replace function public.portail_admin_statut() returns jsonb
  language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'membre', exists (select 1 from public.portail_admins where user_id = (select auth.uid())),
    'ok', public.portail_is_admin())
$$;
revoke all on function public.portail_admin_statut() from public, anon;
grant execute on function public.portail_admin_statut() to authenticated;

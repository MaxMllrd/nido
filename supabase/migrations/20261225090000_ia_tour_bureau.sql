-- Le vrai OpenCode de la tour : sa porte reçoit, comme pour un chantier, un passe de deux heures et l'ordre des agents.
-- C'est l'OpenCode de l'admin (un seul aujourd'hui, le plus ancien sinon), donc ses clés et ses réglages. Aucune clé ne sort d'ici.
create function public.ia_tour_bureau(p_jeton text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare qui uuid;
begin
  perform public.ia_tour_exiger(p_jeton);
  select user_id into qui from public.portail_admins order by created_at limit 1;
  if qui is null then raise exception 'pas d''admin'; end if;
  return public.ia_tour_equipe(qui) || jsonb_build_object('passe', public.ia_tour_passe(qui, null));
end $$;
revoke all on function public.ia_tour_bureau(text) from public, anon, authenticated, service_role;
grant execute on function public.ia_tour_bureau(text) to anon;

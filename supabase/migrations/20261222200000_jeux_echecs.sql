-- Nido Jeux : les échecs à deux sont enregistrés comme les autres parties.
-- C'est un duel : ils ne comptent pas pour « Duo de choc » ni « Touche-à-tout », qui récompensent la coopération.
-- Les parties contre l'ordinateur restent sur l'appareil. À appliquer APRÈS 20261222190000_jeux_coop.
create or replace function public.jeux_terminer(p_salon uuid, p_manche uuid, p_jeu text, p_niveau int, p_gagne boolean,
  p_etoiles int, p_score int, p_duree int) returns boolean
  language plpgsql security definer set search_path = '' as $$
declare moi uuid := auth.uid(); s public.jeux_salons; qui uuid; codes text[] := array['jeux_premiere']; c text; n int;
begin
  if not public.jeux_acces(p_salon) then raise exception 'salon introuvable'; end if;
  select * into s from public.jeux_salons where id = p_salon;
  if s.user_id <> moi then raise exception 'seul l''hôte enregistre le résultat'; end if;
  if p_jeu not in ('desamorceur', 'moities', 'fil', 'portails', 'interrupteurs', 'cuisine', 'miroir', 'guide', 'construis', 'quiz', 'echecs') then
    raise exception 'jeu inconnu';
  end if;
  if (select count(*) from public.jeux_resultats where salon = p_salon and cree_le > now() - interval '1 day') >= 500 then
    raise exception 'trop de parties aujourd''hui';
  end if;
  -- La même manche envoyée deux fois (coupure réseau) ne compte qu'une fois.
  insert into public.jeux_resultats (id, salon, user_id, jeu, niveau, gagne, etoiles, score, duree_s)
  values (p_manche, p_salon, moi, p_jeu, p_niveau, p_gagne, case when p_gagne then p_etoiles else 0 end, p_score, p_duree)
  on conflict (id) do nothing;
  if not found then return false; end if;

  select count(*) into n from public.jeux_resultats where salon = p_salon and gagne and jeu <> 'echecs';
  if n >= 10 then codes := codes || 'jeux_dix'::text; end if;
  -- Trois étoiles au Désamorceur = aucune erreur et du temps d'avance ; au quiz = au moins 8 accords.
  if p_gagne and p_etoiles = 3 and p_jeu = 'desamorceur' then codes := codes || 'jeux_bombe'::text; end if;
  if p_gagne and p_etoiles = 3 and p_jeu = 'quiz' then codes := codes || 'jeux_ames'::text; end if;
  if p_gagne and p_jeu in ('portails', 'fil')
     and (select count(distinct niveau) from public.jeux_resultats where salon = p_salon and jeu = p_jeu and gagne) >= 6 then
    codes := codes || ('jeux_' || p_jeu);
  end if;
  if (select count(distinct jeu) from public.jeux_resultats where salon = p_salon and gagne and jeu <> 'echecs') >= 10 then codes := codes || 'jeux_tous'::text; end if;
  foreach qui in array array[s.user_id, s.invite] loop
    foreach c in array codes loop
      perform public.social_attribuer(qui, c, jsonb_build_object('salon', p_salon));
    end loop;
  end loop;
  return true;
end $$;

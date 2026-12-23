-- Supabase refuse, pour tout appel venu de l'extérieur, un UPDATE sans WHERE (extension safeupdate du rôle authenticator).
-- « update public.ia_tour set signe_le = now() » bloquait donc la tour. Même ligne, avec sa condition, dans les trois fonctions.
do $$ declare f regprocedure; avant text; begin
  foreach f in array array[
    'public.ia_tour_prendre(text, text, boolean)', 'public.ia_tour_ecrire(text, uuid, text, text, jsonb, text)',
    'public.ia_tour_avancer(text, uuid, text, text)']::regprocedure[] loop
    avant := pg_get_functiondef(f);
    if position('set signe_le = now();' in avant) = 0 then raise exception 'ligne introuvable dans %', f; end if;
    execute replace(avant, 'set signe_le = now();', 'set signe_le = now() where id;');
  end loop;
end $$;

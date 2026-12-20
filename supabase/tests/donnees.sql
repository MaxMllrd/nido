-- Trois comptes : alice et bob (utilisateurs), max (admin), et une ligne de chaque donnée par personne.
insert into test.personnes values
  ('alice', '00000000-0000-0000-0000-00000000000a'),
  ('bob',   '00000000-0000-0000-0000-00000000000b'),
  ('max',   '00000000-0000-0000-0000-00000000000f');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes;
insert into public.portail_admins (user_id) values (test.id('max'));

insert into public.portail_profiles (user_id, prenom) select id, initcap(nom) from test.personnes;
insert into public.portail_app_prefs (user_id, app_id, masquee) select id, 'mecanique', true from test.personnes;
insert into public.portail_sessions (id, user_id, ip) select gen_random_uuid(), id, '10.0.0.' || length(nom) from test.personnes;
insert into public.portail_app_usage (session_id, user_id, app_id) select s.id, s.user_id, 'anglais' from public.portail_sessions s;
insert into diay.projects (id, user_id, data, updated_at) select 'projet-' || nom, id, '{}', now() from test.personnes;
insert into diay.workshops (user_id, data, updated_at) select id, '{}', now() from test.personnes;
insert into public.autodiag_docs (user_id, name, data, updated_at) select id, 'garage.json', '{}', now() from test.personnes;
insert into public.parley_profiles (id, display_name) select id, nom from test.personnes;
insert into public.parley_games (user_id, game_type, level) select id, 'saboteur', 'B1' from test.personnes;
insert into public.parley_lexicon (user_id, term, translation_fr) select id, 'clue', 'indice' from test.personnes;
insert into public.parley_skill_progress (user_id, skill) select id, 'grammar' from test.personnes;
insert into public.parley_placement_tests (user_id, answers, result_level) select id, '{}', 'B1' from test.personnes;

-- Clés API : rangées par la fonction, comme le fait le portail.
do $$ declare p record; begin
  for p in select * from test.personnes loop
    perform set_config('request.jwt.claim.sub', p.id::text, true);
    perform public.portail_set_api_key('gemini', 'cle-secrete-de-' || p.nom);
    insert into public.portail_suggestions (message) values ('Idée de ' || p.nom);  -- auteur fixé par le déclencheur
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

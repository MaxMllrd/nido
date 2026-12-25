-- Suivi du temps en ligne (connexion → déconnexion / inactivité) et fonctions admin associées.
\set ON_ERROR_STOP on

reset role;
insert into test.personnes values ('dora', '00000000-0000-0000-0000-00000000000d') on conflict do nothing;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'dora@exemple.test') on conflict do nothing;
insert into public.portail_admins (user_id) select test.id('max') on conflict do nothing;
insert into auth.users (id, email) select test.id('max'), 'max@exemple.test' on conflict do nothing;
insert into public.portail_apps (id, nom, atelier, adresse) values ('appa', 'Appli A', 'test', '/a/'), ('appb', 'Appli B', 'test', '/b/')
on conflict do nothing;

-- 1. Battements continus : une seule connexion, durée = écart réel.
select test.en_tant_que('dora');
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', null, 'web', 'Mac · Safari');
reset role;
update public.portail_sessions set started_at = now() - interval '60 seconds', last_seen_at = now() - interval '30 seconds'
 where onglet = '11111111-1111-1111-1111-111111111111';
select test.en_tant_que('dora');
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', 'appa');
select test.egal((select count(*) from public.portail_sessions where onglet = '11111111-1111-1111-1111-111111111111'), 1::bigint, 'battements rapprochés : une seule connexion');
select test.egal((select secondes between 59 and 61 from public.portail_sessions_calc where onglet = '11111111-1111-1111-1111-111111111111'), true, 'durée en cours = maintenant - début');

-- 2. Silence de plus de 90 s (onglet caché, appareil en veille) : close au dernier signe, nouvelle connexion ensuite.
reset role;
update public.portail_sessions set started_at = now() - interval '2 hours', last_seen_at = now() - interval '110 minutes'
 where onglet = '11111111-1111-1111-1111-111111111111';
update public.portail_app_usage set debut = now() - interval '115 minutes', fin = now() - interval '110 minutes'
 where user_id = test.id('dora');
select test.en_tant_que('dora');
select test.egal((select secondes from public.portail_sessions_calc where onglet = '11111111-1111-1111-1111-111111111111'), 600, 'connexion éteinte : 10 min (pas 2 h)');
select test.egal((select en_ligne from public.portail_sessions_calc where onglet = '11111111-1111-1111-1111-111111111111'), false, 'connexion éteinte hors ligne');
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', 'appa');
select test.egal((select count(*) from public.portail_sessions where onglet = '11111111-1111-1111-1111-111111111111'), 2::bigint, 'retour après silence : nouvelle connexion');
select test.egal((select fin_raison from public.portail_sessions where onglet = '11111111-1111-1111-1111-111111111111' and ended_at is not null), 'inactivite', 'ancienne close pour inactivité');
select test.egal((select extract(epoch from ended_at - started_at)::int from public.portail_sessions
                  where onglet = '11111111-1111-1111-1111-111111111111' and ended_at is not null), 600, 'close à son dernier signe');
select test.egal((select count(*) from public.portail_app_usage where user_id = test.id('dora') and app_id = 'appa'), 2::bigint, 'usage après silence : nouvelle ligne');
select test.egal((select secondes from public.portail_usage_calc where user_id = test.id('dora') order by debut limit 1), 300, 'usage ancien : 5 min réelles, pas d''arrondi');

-- 3. Changement d'appli : l'ancienne close au moment du changement, la nouvelle commence.
reset role;
update public.portail_app_usage set debut = now() - interval '40 seconds', fin = now() - interval '20 seconds'
 where user_id = test.id('dora') and not cloture;
select test.en_tant_que('dora');
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', 'appb');
select test.egal((select count(*) from public.portail_app_usage where user_id = test.id('dora') and not cloture), 1::bigint, 'une seule appli en cours');
select test.egal((select app_id from public.portail_app_usage where user_id = test.id('dora') and not cloture), 'appb', 'appli en cours = B');
select test.egal((select secondes between 39 and 41 from public.portail_usage_calc where user_id = test.id('dora') and app_id = 'appa' and cloture order by debut desc limit 1), true, 'A close au changement (40 s)');
-- Retour à l'accueil : B close, aucune appli en cours, et l'accueil ne prolonge rien.
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', null);
select public.portail_heartbeat('11111111-1111-1111-1111-111111111111', null);
select test.egal((select count(*) from public.portail_app_usage where user_id = test.id('dora') and not cloture), 0::bigint, 'accueil : aucune appli en cours');

-- 4. Pause pour inactivité : close à la dernière action, pas au moment du constat.
reset role;
update public.portail_sessions set started_at = now() - interval '20 minutes', last_seen_at = now() - interval '10 seconds'
 where onglet = '11111111-1111-1111-1111-111111111111' and ended_at is null;
select test.en_tant_que('dora');
select public.portail_presence_pause('11111111-1111-1111-1111-111111111111', 'inactivite', 300);
select test.egal((select extract(epoch from ended_at - started_at)::int / 60 from public.portail_sessions
                  where onglet = '11111111-1111-1111-1111-111111111111' order by started_at desc limit 1), 15, 'inactif depuis 5 min : 15 min comptées sur 20');
select test.egal((select fin_raison from public.portail_sessions where onglet = '11111111-1111-1111-1111-111111111111' order by started_at desc limit 1), 'inactivite', 'raison inactivité');

-- 5. Changement de page dans l'onglet : sortie (fermeture) puis battement < 20 s = même connexion.
select public.portail_heartbeat('22222222-2222-2222-2222-222222222222', 'appa');
select public.portail_presence_pause('22222222-2222-2222-2222-222222222222', 'fermeture');
select public.portail_heartbeat('22222222-2222-2222-2222-222222222222', 'appa');
select test.egal((select count(*) from public.portail_sessions where onglet = '22222222-2222-2222-2222-222222222222'), 1::bigint, 'navigation : connexion reprise');
select test.egal((select count(*) from public.portail_app_usage where session_id = (select id from public.portail_sessions where onglet = '22222222-2222-2222-2222-222222222222')), 1::bigint, 'navigation : même usage d''appli');
-- Onglet caché : close tout de suite.
select public.portail_presence_pause('22222222-2222-2222-2222-222222222222', 'cache');
select test.egal((select fin_raison from public.portail_sessions where onglet = '22222222-2222-2222-2222-222222222222'), 'cache', 'onglet caché : close');
select public.portail_heartbeat('22222222-2222-2222-2222-222222222222', 'appa');
select test.egal((select count(*) from public.portail_sessions where onglet = '22222222-2222-2222-2222-222222222222'), 2::bigint, 'retour au premier plan : nouvelle connexion');

-- 6. Déconnexion.
select public.portail_end_session('22222222-2222-2222-2222-222222222222');
select test.egal((select count(*) from public.portail_sessions where onglet = '22222222-2222-2222-2222-222222222222' and fin_raison = 'deconnexion'), 1::bigint, 'déconnexion close');

-- 7. Personne ne pause ni ne lit la connexion d'un autre.
select public.portail_heartbeat('33333333-3333-3333-3333-333333333333', null);
select test.en_tant_que('alice');
select public.portail_presence_pause('33333333-3333-3333-3333-333333333333', 'cache');
select public.portail_end_session('33333333-3333-3333-3333-333333333333');
reset role;
select test.egal((select ended_at is null from public.portail_sessions where onglet = '33333333-3333-3333-3333-333333333333'), true, 'pause d''un autre sans effet');
select test.en_tant_que('alice');
select test.egal((select count(*) from public.portail_sessions_calc where user_id = test.id('dora')), 0::bigint, 'vue : connexions des autres invisibles');
select test.refuse($$select public.portail_admin_analytics(30)$$, 'analytics réservé à l''admin');
select test.refuse($$select public.portail_admin_export(test.id('dora'))$$, 'export réservé à l''admin');
select test.refuse($$select public.portail_admin_note(test.id('dora'), 'x')$$, 'notes réservées à l''admin');
select test.refuse($$select public.portail_admin_app_modifier('appa', '{"actif": false}')$$, 'catalogue réservé à l''admin');
select test.refuse($$select public.portail_fermer_inactives()$$, 'ménage interdit aux utilisateurs');
select test.en_tant_que(null);
select test.refuse($$select * from public.portail_sessions_calc$$, 'vue interdite aux anonymes');

-- 8. Admin.
select test.en_tant_que('max', 'ferme');
select test.refuse($$select public.portail_admin_analytics(30)$$, 'analytics sans double auth refusé');
select test.en_tant_que('max', 'aal2');
select test.egal((select (public.portail_admin_analytics(30) -> 'kpi' ->> 'connexions')::int >= 5), true, 'analytics : connexions comptées');
select test.egal((select jsonb_array_length(public.portail_admin_analytics(7) -> 'par_jour') between 7 and 8), true, 'analytics : une ligne par jour');
select test.egal((select (public.portail_admin_analytics(30, test.id('dora')) -> 'kpi' ->> 'utilisateurs_actifs')::int), 1, 'analytics filtré par utilisateur');
select test.egal((select jsonb_typeof(public.portail_admin_analytics(30) -> 'contenus')), 'array', 'analytics : contenus');
select public.portail_admin_note(test.id('dora'), 'Testeuse');
select test.egal((select public.portail_admin_user(test.id('dora')) -> 'note' ->> 'note'), 'Testeuse', 'note enregistrée');
select public.portail_admin_action(test.id('dora'), 'renommer', '{"prenom": "Dora", "nom": "Explo"}');
select test.egal((select x ->> 'nom' from jsonb_array_elements(public.portail_admin_users()) x where x ->> 'id' = test.id('dora')::text), 'Dora Explo', 'renommée');
select public.portail_admin_action(test.id('dora'), 'masquer_app', '{"app_id": "appa"}');
reset role;
select test.egal((select masquee from public.portail_app_prefs where user_id = test.id('dora') and app_id = 'appa'), true, 'appli masquée pour elle');
select test.en_tant_que('max', 'aal2');
select public.portail_admin_app_modifier('appb', '{"nom": "Appli Bis", "actif": false}');
select test.egal((select x->>'nom' || (x->>'actif') from jsonb_array_elements(public.portail_admin_apps()) x where x->>'id' = 'appb'), 'Appli Bisfalse', 'appli modifiée (visible dans le catalogue admin)');
select test.egal((select jsonb_array_length(public.portail_admin_export(test.id('dora')) -> 'connexions') >= 4), true, 'export complet');
select public.portail_admin_fermer_session((select id from public.portail_sessions where onglet = '33333333-3333-3333-3333-333333333333'));
select test.egal((select fin_raison from public.portail_sessions where onglet = '33333333-3333-3333-3333-333333333333'), 'admin', 'connexion close par l''admin');
select test.egal((select count(*) from public.portail_admin_journal where action in ('export', 'renommer', 'appli_modifiee', 'fermer_connexion')), 4::bigint, 'actions tracées');
select test.refuse($$select public.portail_admin_action(test.id('max'), 'reinitialiser_double_auth')$$, 'pas sur son propre compte');
reset role;
select test.egal(public.portail_fermer_inactives() >= 0, true, 'ménage exécutable');
\echo 'Tous les tests du suivi sont passés.'

-- Tests des durées de conservation (S9). Lancé en dernier (ordre alphabétique).
\set ON_ERROR_STOP on

-- Données vieillies (en superutilisateur, comme le ferait le temps).
reset role;
-- Les comptes des tests précédents ont été supprimés : une nouvelle utilisatrice, claire.
insert into test.personnes values ('claire', '00000000-0000-0000-0000-00000000000c');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000c', 'claire@exemple.test');
select test.id('claire') as alice \gset
insert into public.portail_sessions (id, user_id, started_at, last_seen_at, ended_at)
values (gen_random_uuid(), :'alice', now() - interval '200 days', now() - interval '200 days', now() - interval '199 days'),
       (gen_random_uuid(), :'alice', now() - interval '10 days', now() - interval '10 days', null);
insert into public.core_journal (user_id, action, cree_le)
values (:'alice', 'ancien', now() - interval '400 days'), (:'alice', 'recent', now() - interval '1 day');

select test.en_tant_que('claire');
select test.egal((select count(*) from public.core_conservation), 5::bigint, 'durées lisibles par tous');
select test.refuse($$select public.core_appliquer_conservation()$$, 'purge directe refusée à un utilisateur');
select test.refuse($$select public.core_purger_maintenant()$$, 'purge à la main réservée à l''admin');
select test.refuse($$select public.core_regler_conservation('core_journal', 30)$$, 'réglage réservé à l''admin');
select test.egal(test.lignes($$update public.core_conservation set jours = 30$$), 0, 'écriture directe sans effet (RLS)');

select test.en_tant_que('max', 'ferme');
select test.refuse($$select public.core_purger_maintenant()$$, 'admin sans double authentification refusé');

select test.en_tant_que('max', 'aal2');
select test.refuse($$select public.core_regler_conservation('core_journal', 5)$$, 'durée trop courte refusée');
select test.refuse($$select public.core_regler_conservation('auth.users', 90)$$, 'cible inconnue refusée');
select public.core_regler_conservation('portail_sessions', 120);
select test.egal((select jours from public.core_conservation where cible = 'portail_sessions'), 120, 'durée modifiée');
select test.egal((public.core_purger_maintenant() ->> 'portail_sessions')::int, 1, 'session de 199 jours purgée');

reset role;
select test.egal((select count(*) from public.portail_sessions where user_id = :'alice' and started_at > now() - interval '30 days'), 1::bigint, 'session récente gardée');
select test.egal((select count(*) from public.core_journal where user_id = :'alice' and action = 'ancien'), 0::bigint, 'journal de plus d''un an purgé');
select test.egal((select count(*) from public.core_journal where user_id = :'alice' and action = 'recent'), 1::bigint, 'journal récent gardé');
select test.egal((select count(*) from public.portail_admin_journal where action in ('conservation', 'purge')), 2::bigint, 'réglage et purge tracés');
\echo 'Tous les tests de conservation sont passés.'

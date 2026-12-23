-- Tests de Nido Jeux : qui peut jouer avec qui, accès au salon et au canal privé, sauvegarde, résultats, trophées.
-- Comptes propres à ce fichier : gina et hugo (amis), ines (inconnue).
\set ON_ERROR_STOP on
insert into test.personnes values
  ('gina', '00000000-0000-0000-0000-0000000000a1'), ('hugo', '00000000-0000-0000-0000-0000000000a2'), ('ines', '00000000-0000-0000-0000-0000000000a3');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom in ('gina', 'hugo', 'ines');
insert into public.portail_profiles (user_id, prenom) select id, initcap(nom) from test.personnes where nom in ('gina', 'hugo', 'ines');
insert into public.social_amities (user_id, destinataire, statut) values (test.id('gina'), test.id('hugo'), 'acceptee');

-- 1. Gina invite Hugo ; elle ne peut pas inviter une inconnue.
select test.en_tant_que('gina');
select test.egal((select string_agg(nom, ',') from public.jeux_partenaires()), 'Hugo', 'gina ne peut jouer qu''avec hugo');
select test.refuse($$select public.jeux_ouvrir(test.id('ines'))$$, 'jouer avec une inconnue');
select test.refuse($$select public.jeux_ouvrir(test.id('gina'))$$, 'jouer avec soi-même');
select public.jeux_ouvrir(test.id('hugo'), 'fil') as salon \gset
select test.egal(public.jeux_acces_canal('jeux:' || :'salon'), true, 'gina accède au canal du salon');
select test.egal(public.jeux_acces_canal('jeux:nimporte'), false, 'canal mal formé refusé sans erreur');
select test.egal(public.jeux_acces_canal('autre:' || :'salon'), false, 'canal d''un autre service refusé');
select test.refuse(format($$update public.jeux_salons set etat = '{}' where id = %L$$, :'salon'), 'écriture directe du salon');
select test.refuse($$insert into public.jeux_salons (user_id, invite) values (test.id('gina'), test.id('ines'))$$, 'création directe d''un salon');
reset role;

-- 2. Hugo voit l'invitation ; répondre rouvre le même salon et l'efface.
select test.en_tant_que('hugo');
select test.egal((select invitation from public.jeux_partenaires() where nom = 'Gina'), true, 'hugo voit l''invitation');
select test.egal(public.jeux_ouvrir(test.id('gina')), :'salon'::uuid, 'un seul salon par paire');
select test.egal((select invitation from public.jeux_partenaires() where nom = 'Gina'), false, 'invitation acceptée');
select test.egal((public.jeux_salon(:'salon') ->> 'hote')::boolean, false, 'hugo est l''invité');
select test.egal(public.jeux_sauver(:'salon', 99, 'fil', '{"v": 99}'), false, 'l''invité ne range pas la partie');
select test.refuse(format($$select public.jeux_terminer(%L, gen_random_uuid(), 'fil', 0, true, 3, 10, 10)$$, :'salon'), 'l''invité n''enregistre pas de résultat');
reset role;

-- 3. Ines ne voit rien et n'entre pas.
select test.en_tant_que('ines');
select test.egal((select count(*) from public.jeux_salons), 0::bigint, 'salon invisible pour ines');
select test.egal(public.jeux_acces_canal('jeux:' || :'salon'), false, 'ines n''accède pas au canal');
select test.refuse(format($$select public.jeux_salon(%L)$$, :'salon'), 'ines ne lit pas le salon');
select test.refuse(format($$select public.jeux_sauver(%L, 5, 'fil', '{}')$$, :'salon'), 'ines ne range rien');
select test.refuse(format($$select public.jeux_invitation_vue(%L)$$, :'salon'), 'ines ne touche pas à l''invitation');
select test.egal((select count(*) from public.jeux_bilan(:'salon')), 0::bigint, 'ines ne voit pas les scores');
-- Les policies du canal, telles que Realtime les évalue.
select set_config('realtime.topic', 'jeux:' || :'salon', false);
select test.refuse($$insert into realtime.messages (topic, extension) values ('x', 'broadcast')$$, 'ines n''émet pas dans le canal');
reset role;
select test.en_tant_que('hugo');
insert into realtime.messages (topic, extension) values ('x', 'broadcast');
select test.egal((select count(*) from realtime.messages), 1::bigint, 'hugo émet et écoute dans le canal');
reset role;
select test.en_tant_que('ines');
select test.egal((select count(*) from realtime.messages), 0::bigint, 'ines n''entend rien');
reset role;

-- 4. Sauvegarde : la version la plus récente gagne.
select test.en_tant_que('gina');
select test.egal(public.jeux_sauver(:'salon', 10, 'fil', '{"v": 10}'), true, 'l''hôte range la partie');
select test.egal(public.jeux_sauver(:'salon', 9, 'fil', '{"v": 9}'), false, 'une version plus ancienne est ignorée');
select test.egal((public.jeux_salon(:'salon') -> 'etat' ->> 'v'), '10', 'la partie relue est la bonne');

-- 5. Résultats et trophées pour les deux.
select '00000000-0000-0000-0000-00000000aa01' as manche \gset
select test.egal(public.jeux_terminer(:'salon', :'manche', 'desamorceur', 0, true, 3, 200, 60), true, 'résultat enregistré');
select test.egal(public.jeux_terminer(:'salon', :'manche', 'desamorceur', 0, true, 3, 200, 60), false, 'la même manche ne compte qu''une fois');
select test.refuse(format($$select public.jeux_terminer(%L, gen_random_uuid(), 'poker', 0, true, 3, 10, 10)$$, :'salon'), 'jeu inconnu');
select public.jeux_terminer(:'salon', gen_random_uuid(), 'fil', i, true, 2, 10, 30) from generate_series(0, 5) i;
select test.egal((select count(*) from public.social_trophees_obtenus where code in ('jeux_premiere', 'jeux_bombe', 'jeux_fil')), 6::bigint, 'trois trophées pour chacun des deux');
select test.egal((select count(*) from public.social_trophees_obtenus where code in ('jeux_dix', 'jeux_portails', 'jeux_tous')), 0::bigint, 'pas de trophée non mérité');
select public.jeux_terminer(:'salon', gen_random_uuid(), 'echecs', 0, true, 0, 1, 300) from generate_series(1, 12);
select test.egal((select victoires from public.jeux_bilan(:'salon') where jeu = 'echecs'), 12, 'échecs enregistrés');
select test.egal((select count(*) from public.social_trophees_obtenus where code in ('jeux_dix', 'jeux_tous')), 0::bigint, 'les échecs ne comptent pas pour les trophées de coopération');
select test.egal((select etoiles from public.jeux_bilan(:'salon') where jeu = 'desamorceur'), 3, 'meilleur score du duo');
reset role;

-- 6. Blocage : plus d'accès, dans les deux sens.
select test.en_tant_que('hugo');
select public.social_bloquer(test.id('gina'));
reset role;
select test.en_tant_que('gina');
select test.egal(public.jeux_acces_canal('jeux:' || :'salon'), false, 'blocage : canal fermé');
select test.refuse($$select public.jeux_ouvrir(test.id('hugo'))$$, 'blocage : plus d''invitation');
select test.egal((select count(*) from public.jeux_partenaires()), 0::bigint, 'blocage : plus dans la liste');
reset role;
select test.en_tant_que(null);
select test.refuse($$select public.jeux_partenaires()$$, 'anonyme : rien');
reset role;

delete from realtime.messages;
delete from auth.users where id in (select id from test.personnes where nom in ('gina', 'hugo', 'ines'));
select test.egal((select count(*) from public.jeux_salons), 0::bigint, 'comptes supprimés : salons effacés');

\echo Tous les tests de Nido Jeux sont passés.

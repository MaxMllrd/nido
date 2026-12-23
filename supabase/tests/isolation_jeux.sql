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

-- 5 bis. Questions du duo : les deux lisent, seul l'auteur retire, personne d'autre ne voit rien.
select test.en_tant_que('gina');
select public.jeux_question_ajouter(:'salon', '  Où est-ce que … rêve   de partir ? ', array[' Japon ', 'Islande', '']) as question \gset
select test.egal((select question || '|' || array_to_string(reponses, ',') from public.jeux_questions), 'Où est-ce que … rêve de partir ?|Japon,Islande', 'question nettoyée');
select test.refuse(format($$select public.jeux_question_ajouter(%L, 'Café ou thé ?', array['Café'])$$, :'salon'), 'une seule réponse');
select test.refuse(format($$select public.jeux_question_ajouter(%L, 'Café ou thé ?', array['Café', 'café'])$$, :'salon'), 'réponses identiques');
select test.refuse(format($$select public.jeux_question_ajouter(%L, 'Lettre ?', array['a', 'b', 'c', 'd', 'e'])$$, :'salon'), 'cinq réponses');
select test.refuse(format($$select public.jeux_question_ajouter(%L, repeat('a', 161), array['a', 'b'])$$, :'salon'), 'question trop longue');
select test.refuse(format($$insert into public.jeux_questions (salon, user_id, question, reponses) values (%L, test.id('gina'), 'Direct ?', array['a', 'b'])$$, :'salon'), 'écriture directe d''une question');
reset role;
select test.en_tant_que('hugo');
select test.egal((public.jeux_questions_lire(:'salon') -> 0 ->> 'mienne')::boolean, false, 'hugo lit la question de gina');
select test.egal(public.jeux_question_retirer(:'question'), false, 'hugo ne retire pas la question de gina');
select test.refuse(format($$delete from public.jeux_questions where id = %L$$, :'question'), 'suppression directe');
reset role;
select test.en_tant_que('ines');
select test.egal((select count(*) from public.jeux_questions), 0::bigint, 'questions invisibles pour ines');
select test.refuse(format($$select public.jeux_questions_lire(%L)$$, :'salon'), 'ines ne lit pas les questions');
select test.refuse(format($$select public.jeux_question_ajouter(%L, 'Coucou ?', array['a', 'b'])$$, :'salon'), 'ines n''écrit pas de question');
reset role;
insert into public.jeux_questions (salon, user_id, question, reponses) select :'salon', test.id('hugo'), 'Question ' || i, array['a', 'b'] from generate_series(1, 199) i;
select test.en_tant_que('gina');
select test.refuse(format($$select public.jeux_question_ajouter(%L, 'La 201e ?', array['a', 'b'])$$, :'salon'), 'plus de 200 questions');
select test.egal(public.jeux_question_retirer(:'question'), true, 'gina retire la sienne');
reset role;

-- 5 ter. Notre nid : un seul monde par duo, une seule suite possible, un album qui reste.
select test.en_tant_que('gina');
select test.egal(public.jeux_monde_lire(:'salon'), null::jsonb, 'pas encore de foyer');
select test.egal(public.jeux_monde_sauver(:'salon', '{"sid":1,"n":10,"lignee":[],"minute":500,"album":[{"k":1,"m":480,"e":"🏡","x":"Gina s’installe."}]}'), true, 'gina range le foyer');
select test.egal(public.jeux_monde_sauver(:'salon', '{"sid":1,"n":9,"lignee":[],"album":[]}'), false, 'une version plus ancienne est refusée');
select test.egal(public.jeux_monde_sauver(:'salon', '{"sid":7,"n":99,"lignee":[],"album":[]}'), false, 'un foyer neuf n''écrase pas l''ancien');
select test.refuse(format($$select public.jeux_monde_sauver(%L, '{"sid":"a","n":1,"lignee":[],"album":[]}')$$, :'salon'), 'sauvegarde illisible');
select test.refuse(format($$select public.jeux_monde_sauver(%L, null)$$, :'salon'), 'sauvegarde vide');
select test.refuse(format($$select public.jeux_monde_sauver(%L, jsonb_build_object('sid', 1, 'n', 11, 'lignee', '[]'::jsonb, 'album', '[]'::jsonb, 'x', (select string_agg(md5(i::text), '') from generate_series(1, 9000) i)))$$, :'salon'), 'sauvegarde trop lourde');
select test.refuse(format($$update public.jeux_mondes set etat = '{}' where salon = %L$$, :'salon'), 'écriture directe du foyer');
select test.refuse(format($$insert into public.jeux_souvenirs (salon, k, minute, emoji, texte) values (%L, 9, 1, 'a', 'b')$$, :'salon'), 'écriture directe d''un souvenir');
reset role;
select test.en_tant_que('hugo');
select test.egal((select nom || '|' || minute from public.jeux_mondes_lister()), (select nom from public.jeux_partenaires() where user_id = test.id('gina')) || '|500', 'hugo retrouve le foyer');
select test.egal(public.jeux_monde_sauver(:'salon', '{"sid":2,"n":15,"lignee":[{"s":1,"n":9}],"album":[]}'), false, 'une suite partie trop tôt est refusée');
select test.egal(public.jeux_monde_sauver(:'salon', '{"sid":2,"n":15,"lignee":[{"s":1,"n":12}],"minute":600,"album":[{"k":1,"m":0,"e":"❌","x":"Réécrit"},{"k":2,"m":590,"e":"💘","x":"En couple."}]}'), true, 'hugo prend la suite');
select test.egal((select string_agg(texte, '|' order by k) from public.jeux_souvenirs), 'Gina s’installe.|En couple.', 'l''album s''allonge sans se réécrire');
select test.egal((select veille ->> 'minute' from public.jeux_mondes), '500', 'copie de la veille gardée');
reset role;
select test.en_tant_que('ines');
select test.egal((select count(*) from public.jeux_mondes) + (select count(*) from public.jeux_souvenirs) + (select count(*) from public.jeux_mondes_lister()), 0::bigint, 'foyer invisible pour ines');
select test.refuse(format($$select public.jeux_monde_lire(%L)$$, :'salon'), 'ines ne lit pas le foyer');
select test.refuse(format($$select public.jeux_monde_sauver(%L, '{"sid":2,"n":99,"lignee":[],"album":[]}')$$, :'salon'), 'ines n''écrit pas le foyer');
reset role;

-- 6. Blocage : plus d'accès, dans les deux sens.
select test.en_tant_que('hugo');
select public.social_bloquer(test.id('gina'));
reset role;
select test.en_tant_que('gina');
select test.egal(public.jeux_acces_canal('jeux:' || :'salon'), false, 'blocage : canal fermé');
select test.refuse($$select public.jeux_ouvrir(test.id('hugo'))$$, 'blocage : plus d''invitation');
select test.egal((select count(*) from public.jeux_partenaires()), 0::bigint, 'blocage : plus dans la liste');
select test.egal((select count(*) from public.jeux_questions), 0::bigint, 'blocage : questions invisibles');
select test.egal((select count(*) from public.jeux_mondes) + (select count(*) from public.jeux_mondes_lister()), 0::bigint, 'blocage : foyer invisible');
reset role;
select test.en_tant_que(null);
select test.refuse($$select public.jeux_partenaires()$$, 'anonyme : rien');
select test.refuse($$select count(*) from public.jeux_questions$$, 'anonyme : aucune question');
select test.refuse($$select public.jeux_mondes_lister()$$, 'anonyme : aucun foyer');
reset role;

delete from realtime.messages;
delete from auth.users where id in (select id from test.personnes where nom in ('gina', 'hugo', 'ines'));
select test.egal((select count(*) from public.jeux_salons), 0::bigint, 'comptes supprimés : salons effacés');
select test.egal((select count(*) from public.jeux_questions), 0::bigint, 'comptes supprimés : questions effacées');
select test.egal((select count(*) from public.jeux_mondes) + (select count(*) from public.jeux_souvenirs), 0::bigint, 'comptes supprimés : foyer et souvenirs effacés');

\echo Tous les tests de Nido Jeux sont passés.

-- Tests de Nido IA : une conversation n'est lisible que par sa personne, les questions sont comptées.
\set ON_ERROR_STOP on

insert into test.personnes values ('ilda', '00000000-0000-0000-0000-0000000e1001'), ('joris', '00000000-0000-0000-0000-0000000e1002');
insert into auth.users (id, email) values (test.id('ilda'), 'ilda@exemple.test'), (test.id('joris'), 'joris@exemple.test');
select test.id('ilda') as ilda, test.id('joris') as joris \gset

-- 1. Poser une question, recevoir une réponse.
select test.en_tant_que('ilda');
select public.ia_demander_tour(null, E'  Une idée\n de repas ?  ') as conv \gset
select test.egal((select titre from public.ia_conversations), 'Une idée de repas ?', 'conversation créée, titrée par la question');
select test.egal((select auteur || ':' || texte from public.ia_messages), E'moi:Une idée\n de repas ?', 'question gardée avant la réponse');
select test.refuse(format('select public.ia_demander_tour(%L, null)', :'conv'), 'une seule réponse à la fois');
select public.ia_arreter_tour(:'conv');
select test.egal((select statut from public.ia_reponses), 'echec', 'question retirée de la file avant que la tour ne la prenne');
select test.egal(public.ia_demander_tour(:'conv', null), :'conv'::uuid, 'redemander la réponse n''ajoute pas de question');
select test.refuse(format($$insert into public.ia_messages (conversation_id, auteur, texte) values (%L, 'ia', 'x')$$, :'conv'), 'écrire soi-même une réponse');
reset role;
delete from public.ia_reponses;
insert into public.ia_messages (conversation_id, user_id, auteur, texte, agent, passages) values (:'conv', :'ilda', 'ia', 'Des pâtes.', 'mistral', '[{"agent":"gemini","raison":"quota"}]');
select test.en_tant_que('ilda');
select test.egal((select count(*) from public.ia_messages), 2::bigint, 'réponse gardée');
select test.refuse(format('select public.ia_demander_tour(%L, null)', :'conv'), 'rien à redemander quand la réponse est là');
select test.refuse(format('select public.ia_demander_tour(%L, %L)', :'conv', '   '), 'question vide');
select test.refuse($$update public.ia_messages set texte = 'x'$$, 'réécrire un message');
select test.refuse(format($$insert into public.ia_messages (conversation_id, user_id, auteur, texte) values (%L, %L, 'ia', 'x')$$, :'conv', :'joris'), 'écrire au nom d''un autre');
select test.refuse($$select * from public.ia_compteur$$, 'lire ou changer le compteur');
insert into public.ia_reglages (agents) values ('[{"id":"mistral","actif":true}]');
reset role;

-- 2. Rien n'est visible par une autre personne.
select test.en_tant_que('joris');
select test.egal((select count(*) from public.ia_conversations) + (select count(*) from public.ia_messages) + (select count(*) from public.ia_reglages), 0::bigint, 'conversations, messages et réglages invisibles');
select test.refuse(format('select public.ia_demander_tour(%L, %L)', :'conv', 'coucou'), 'écrire dans la conversation d''une autre personne');
select test.refuse(format($$insert into public.ia_messages (conversation_id, auteur, texte) values (%L, 'ia', 'x')$$, :'conv'), 'y glisser une fausse réponse');
select test.egal(test.lignes($$delete from public.ia_conversations$$), 0, 'effacer celles des autres');
select test.egal((select count(*) from public.portail_apps where id = 'ia'), 0::bigint, 'appli cachée tant qu''elle n''est pas activée');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.ia_messages$$, 'anonyme : rien');
select test.refuse($$select public.ia_demander_tour(null, 'x')$$, 'anonyme : aucune question');
reset role;

-- 3. Limite du jour, appli bloquée par l'admin, effacement.
update public.ia_compteur set nombre = 200 where user_id = :'ilda';
insert into public.portail_app_blocks (user_id, app_id) values (:'joris', 'ia');
select test.en_tant_que('ilda');
select test.refuse(format('select public.ia_demander_tour(%L, %L)', :'conv', 'encore'), 'limite du jour');
select test.refuse($$select public.ia_demander(null, 'x')$$, 'contourner la file');
select test.egal(test.lignes($$delete from public.ia_conversations$$), 1, 'effacer sa conversation');
select test.egal((select count(*) from public.ia_messages), 0::bigint, 'ses messages partent avec');
select test.refuse($$select public.ia_demander_tour(null, 'encore')$$, 'effacer ne remet pas le compteur à zéro');
reset role;
select test.en_tant_que('joris');
select test.refuse($$select public.ia_demander_tour(null, 'coucou')$$, 'appli bloquée par l''admin');
reset role;
delete from auth.users where id in (:'ilda', :'joris');
select test.egal((select count(*) from public.ia_compteur) + (select count(*) from public.ia_reglages), 0::bigint, 'compte supprimé : tout est effacé');

\echo Tous les tests de Nido IA sont passés.

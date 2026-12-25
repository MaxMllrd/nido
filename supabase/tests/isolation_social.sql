-- Tests Nido Social : code ami, demandes, refus silencieux, blocage, messages, signalements, trophées.
-- Deux comptes neufs, sam et tom (sans groupe commun), plus max (admin).
\set ON_ERROR_STOP on
insert into test.personnes values ('sam', '00000000-0000-0000-0000-000000000051'), ('tom', '00000000-0000-0000-0000-000000000052');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom in ('sam', 'tom');
insert into public.portail_profiles (user_id, prenom) select id, initcap(nom) from test.personnes where nom in ('sam', 'tom');

-- 0. Personne n'est trouvable sans code : aucune table lisible ne liste les autres.
select test.en_tant_que('sam');
select public.social_mon_profil() ->> 'code' as code_sam \gset
select test.egal((select count(*) from public.social_profils), 1::bigint, 'sam ne voit que son propre profil social');
select test.refuse($$insert into public.social_amities (user_id, destinataire) values (test.id('sam'), test.id('tom'))$$, 'écriture directe interdite');
select test.refuse($$select public.social_demander_a(test.id('tom'))$$, 'demande sans code ni groupe : fonction interne fermée');
select test.refuse($$select public.social_demander_membre(test.id('max'))$$, 'demande directe à quelqu''un hors de mes groupes');
reset role;

-- 1. Tom demande sam par son code (format libre), sam voit la demande.
select test.en_tant_que('tom');
select public.social_mon_profil() ->> 'code' as code_tom \gset
select test.egal(public.social_demander_par_code('ZZZZ-ZZZZ'), false, 'code inconnu : introuvable');
select public.social_demander_par_code(lower(replace(:'code_sam', '-', ' ')));
select test.egal((select etat from public.social_mes_relations() where user_id = test.id('sam')), 'envoyee', 'tom voit sa demande envoyée');
select test.refuse(format($$select public.social_envoyer(%L, 'coucou')$$, test.id('sam')), 'pas de message avant d''être amis');
reset role;

select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.social_amities), 0::bigint, 'max ne voit pas la demande des autres');
select test.egal((select count(*) from public.social_mes_relations()), 0::bigint, 'max n''a aucune relation');
reset role;

-- 2. Sam refuse : tom n'en sait rien et ne peut pas redemander en boucle.
select test.en_tant_que('sam');
select test.egal((select etat from public.social_mes_relations() where user_id = test.id('tom')), 'recue', 'sam voit la demande reçue');
select public.social_repondre((select amitie from public.social_mes_relations() where user_id = test.id('tom')), false);
select test.egal((select count(*) from public.social_mes_relations()), 0::bigint, 'demande refusée disparue chez sam');
reset role;
select test.en_tant_que('tom');
select test.egal((select etat from public.social_mes_relations() where user_id = test.id('sam')), 'envoyee', 'refus silencieux : tom voit toujours « envoyée »');
select public.social_retirer(test.id('sam'));
select test.egal((select count(*) from public.social_mes_relations()), 0::bigint, 'tom peut effacer sa demande de son écran');
select public.social_demander_par_code(:'code_sam');
select test.egal((select count(*) from public.social_amities where statut = 'en_attente'), 0::bigint, 'redemander ne relance pas une demande refusée');
reset role;

-- 3. Sam change d'avis et demande tom : amis. Messages en direct.
select test.en_tant_que('sam');
select public.social_demander_par_code(:'code_tom');
select test.egal((select etat from public.social_mes_relations() where user_id = test.id('tom')), 'ami', 'tom attendait encore : sam et tom deviennent amis');
select test.egal((select count(*) from public.social_trophees_obtenus where code = 'premier_ami'), 2::bigint, 'trophée premier ami pour les deux (chacun voit celui de l''autre)');
select public.social_envoyer(test.id('tom'), '  Salut Tom !  ') as m1 \gset
select test.refuse(format($$select public.social_envoyer(%L, '')$$, test.id('tom')), 'message vide refusé');
select test.refuse(format($$select public.social_envoyer(%L, repeat('a', 2001))$$, test.id('tom')), 'message trop long refusé');
select test.refuse(format($$select public.social_envoyer(%L, 'hello')$$, test.id('max')), 'pas de message à un non-ami');
select test.refuse(format($$update public.social_messages set texte = 'modifié' where id = %s$$, :'m1'), 'modifier un message directement');
select test.egal((select code from public.social_trophees_obtenus where user_id = test.id('sam') and code = 'premier_message'), 'premier_message', 'trophée premier message');
reset role;

select test.en_tant_que('tom');
select test.egal((select texte from public.social_messages where id = :'m1'), 'Salut Tom !', 'tom lit le message (espaces retirés)');
select test.egal((select non_lus from public.social_mes_relations() where user_id = test.id('sam')), 1, 'un message non lu');
select test.egal(public.social_marquer_lus(test.id('sam')), 1, 'tom marque le message lu');
select test.refuse(format($$select public.social_effacer_message(%s)$$, :'m1'), 'tom ne peut pas effacer le message d''sam');
select test.egal((select count(*) from public.social_trophees_de(test.id('sam')) where obtenu_le is not null) >= 2, true, 'tom voit les trophées de son amie');
reset role;

select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.social_messages), 0::bigint, 'max (même admin) ne lit pas les messages');
select test.egal((select count(*) from public.social_trophees_obtenus where user_id = test.id('sam')), 0::bigint, 'trophées invisibles hors amis');
select test.egal((select count(*) from public.social_trophees_de(test.id('sam'))), 0::bigint, 'trophées d''un non-ami : rien');
reset role;

-- 4. Tom signale et bloque sam : tout est coupé, dans les deux sens.
select test.en_tant_que('tom');
select public.social_signaler(test.id('sam'), 'spam', 'Test', :'m1'::bigint) as sig \gset
select test.egal((select count(*) from public.social_mes_relations()), 0::bigint, 'plus d''amitié après blocage');
select test.egal((select count(*) from public.social_messages), 0::bigint, 'tom ne voit plus les messages de la personne bloquée');
select test.egal((select count(*) from public.social_mes_blocages()), 1::bigint, 'tom voit sa liste de blocages');
select test.refuse($$select * from public.social_signalements$$, 'pas de lecture directe des signalements');
select test.refuse($$select * from public.social_admin_signalements()$$, 'liste admin refusée à tom');
reset role;

select test.en_tant_que('sam');
select test.refuse(format($$select public.social_envoyer(%L, 'tu es là ?')$$, test.id('tom')), 'la personne bloquée ne peut plus écrire');
select test.refuse(format($$select public.social_demander_par_code(%L)$$, :'code_tom'), 'la personne bloquée ne peut plus demander');
select test.egal((select count(*) from public.social_blocages), 0::bigint, 'sam ne voit pas qu''elle est bloquée');
reset role;

select test.en_tant_que('max', 'ferme');
select test.refuse($$select * from public.social_admin_signalements()$$, 'admin sans double authentification refusé');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal((select texte_message from public.social_admin_signalements() where id = :'sig'), 'Salut Tom !', 'l''admin voit le message signalé');
select public.social_admin_traiter(:'sig');
select test.egal((select statut from public.social_admin_signalements() where id = :'sig'), 'traite', 'signalement traité');
reset role;

select test.en_tant_que('tom');
select public.social_debloquer(test.id('sam'));
select test.egal((select count(*) from public.social_messages), 1::bigint, 'après déblocage, l''historique revient');
reset role;

-- 5. Code ami : demandes fermées = même réponse qu'un code inconnu ; nouveau code.
select test.en_tant_que('sam');
select public.social_regler(false);
reset role;
select test.en_tant_que('max');
select test.egal(public.social_demander_par_code(:'code_sam'), false, 'demandes fermées : même réponse qu''un code inconnu');
reset role;
select test.en_tant_que('sam');
select public.social_regler(true);
select public.social_nouveau_code() as nouveau \gset
select test.egal(:'nouveau' <> :'code_sam', true, 'nouveau code généré');
reset role;
select test.en_tant_que('max');
select test.egal(public.social_demander_par_code(:'code_sam'), false, 'l''ancien code ne marche plus');
-- Deviner des codes : bloqué après 10 essais ratés en une heure.
select count(*) from generate_series(1, 8) i where not public.social_demander_par_code('AAAA-AAA' || i);
select test.refuse(format($$select public.social_demander_par_code(%L)$$, :'nouveau'), 'trop d''essais : même un bon code est refusé');
reset role;

-- 6. Trophées Parley : le serveur recompte les questions et vérifie le coupable dans le scénario.
select test.en_tant_que(null);
select test.refuse($$insert into public.social_trophees_obtenus (user_id, code) values (test.id('sam'), 'parley_moins_5')$$, 'anonyme : aucun accès aux trophées');
select test.refuse($$select public.social_mon_profil()$$, 'anonyme : pas de code ami');
reset role;
select test.en_tant_que('sam');
select test.refuse($$insert into public.social_trophees_obtenus (user_id, code) values (test.id('sam'), 'parley_moins_5')$$, 'attribuer un trophée soi-même');
insert into public.parley_games (user_id, game_type, level, scenario, messages, state) values
  (test.id('sam'), 'interrogation', 'B1',
   '{"suspects":[{"id":"s1","is_culprit":false},{"id":"s2","is_culprit":true}]}',
   (select jsonb_agg(jsonb_build_object('role', case when i % 2 = 0 then 'user' else 'ai' end, 'text', 'x')) from generate_series(0, 13) i),
   '{"accused":"s1"}');
update public.parley_games set status = 'finished' where user_id = test.id('sam') and state ->> 'accused' = 's1';
select test.egal((select count(*) from public.social_trophees_obtenus where user_id = test.id('sam') and code like 'parley_%'), 1::bigint, 'mauvais suspect : seulement « première enquête »');
insert into public.parley_games (user_id, game_type, level, scenario, messages, state) values
  (test.id('sam'), 'interrogation', 'B1',
   '{"suspects":[{"id":"s1","is_culprit":false},{"id":"s2","is_culprit":true}]}',
   (select jsonb_agg(jsonb_build_object('role', case when i % 2 = 0 then 'user' else 'ai' end, 'text', 'x')) from generate_series(0, 15) i),
   '{"accused":"s2","correct":true}');
update public.parley_games set status = 'finished' where user_id = test.id('sam') and state ->> 'accused' = 's2';
select test.egal((select string_agg(code, ',' order by code) from public.social_trophees_obtenus where user_id = test.id('sam') and code like 'parley_%'),
  'parley_coupable,parley_moins_10,parley_premiere_enquete', '8 questions, bon suspect : fin limier (mais pas Sherlock)');
insert into public.parley_games (user_id, game_type, level, scenario, messages, state, status) values
  (test.id('sam'), 'interrogation', 'B1', '{"suspects":[{"id":"s1","is_culprit":true}]}', '[{"role":"user"}]', '{"accused":"s1"}', 'active');
update public.parley_games set state = '{"accused":"s1"}' where user_id = test.id('sam') and status = 'active';
select test.egal((select count(*) from public.social_trophees_obtenus where user_id = test.id('sam') and code = 'parley_moins_5'), 0::bigint, 'partie non terminée : pas de trophée');
reset role;
\echo 'Tous les tests de Nido Social sont passés.'

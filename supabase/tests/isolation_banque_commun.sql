-- Tests du coffre commun de Nido Banque : on n'entre qu'avec un code, une fois, et on ne voit que les coffres dont on est membre.
-- Comptes propres à ce fichier : paula, quentin et rosa.
\set ON_ERROR_STOP on
insert into test.personnes values ('paula', '00000000-0000-0000-0000-000000bc0001'),
  ('quentin', '00000000-0000-0000-0000-000000bc0002'), ('rosa', '00000000-0000-0000-0000-000000bc0003');
insert into auth.users (id, email) select id, prenom || '@exemple.test' from (values ('paula', test.id('paula')), ('quentin', test.id('quentin')), ('rosa', test.id('rosa'))) v(prenom, id);
select '00000000-0000-0000-0000-00000000c0c1' as commun, '00000000-0000-0000-0000-00000000c0b1' as bloc,
  encode(sha256('preuve-1'), 'hex') as emp1, encode(sha256('preuve-2'), 'hex') as emp2, encode(sha256('preuve-3'), 'hex') as emp3 \gset

-- 1. Sans double authentification, ou sans passer par les fonctions : rien.
select test.en_tant_que('paula');
select test.refuse(format('select public.banque_commun_creer(%L)', :'commun'), 'aal1 : créer un coffre commun');
select test.refuse($$select * from public.banque_commun_invitation('preuve-1')$$, 'aal1 : lire une invitation');
reset role;
select test.en_tant_que('paula', 'aal2');
select public.banque_commun_creer(:'commun');
select test.refuse(format('insert into public.banque_communs_membres values (%L, %L)', :'commun', test.id('rosa')), 'ajouter un membre à la main');
select test.refuse('select * from public.banque_communs_invitations', 'lire les invitations directement');
select test.refuse('select * from public.banque_communs', 'lire les coffres communs directement');
insert into public.banque_communs_blocs (id, commun_id, donnees) values (:'bloc', :'commun', 'QUJD');
select test.refuse(format($$insert into public.banque_communs_blocs (id, commun_id, donnees) values (gen_random_uuid(), %L, '{"a":1}')$$, :'commun'), 'du texte en clair est refusé');
select public.banque_commun_inviter(:'commun', :'emp1', '{"cle":"x"}') is not null as invite \gset
reset role;

-- 2. Une autre personne : rien sans le bon code.
select test.en_tant_que('rosa', 'aal2');
select test.egal((select count(*) from public.banque_communs_blocs), 0::bigint, 'blocs du commun invisibles');
select test.egal((select count(*) from public.banque_communs_membres), 0::bigint, 'membres invisibles');
select test.egal(test.lignes('delete from public.banque_communs_blocs'), 0, 'effacer les blocs du commun');
select test.refuse(format($$insert into public.banque_communs_blocs (id, commun_id, donnees) values (gen_random_uuid(), %L, 'QUJD')$$, :'commun'), 'écrire dans le commun');
select test.refuse(format($$select public.banque_commun_inviter(%L, %L, '{}')$$, :'commun', :'emp2'), 'inviter sans être membre');
select test.refuse(format('select public.banque_commun_annuler(%L)', :'commun'), 'annuler une invitation sans être membre');
select test.refuse($$select public.banque_commun_rejoindre('au hasard')$$, 'rejoindre avec un mauvais code');
select test.refuse(format('select public.banque_commun_rejoindre(%L)', :'emp1'), 'rejoindre avec l''empreinte au lieu du code');
select test.refuse(format('select public.banque_commun_creer(%L)', :'commun'), 'reprendre l''identifiant d''un coffre existant');
reset role;

-- 3. Avec le code : lire ne consomme pas, rejoindre une seule fois.
select test.en_tant_que('quentin', 'aal2');
select test.egal((select commun_id from public.banque_commun_invitation('preuve-1')), :'commun'::uuid, 'invitation lue avec le code');
select test.egal(public.banque_commun_rejoindre('preuve-1'), :'commun'::uuid, 'rejoindre avec le code');
select test.egal((select count(*) from public.banque_communs_membres), 2::bigint, 'deux membres');
select test.egal((select donnees from public.banque_communs_blocs), 'QUJD', 'blocs lisibles par le deuxième membre');
select test.egal(test.lignes(format($$update public.banque_communs_blocs set donnees = 'REVG', revision = 2 where id = %L and revision = 1$$, :'bloc')), 1, 'écrire dans le commun');
select test.refuse(format($$update public.banque_communs_blocs set revision = 1 where id = %L$$, :'bloc'), 'revenir à une vieille révision');
reset role;
select test.en_tant_que('quentin');
select test.egal((select count(*) from public.banque_communs_blocs), 0::bigint, 'aal1 : blocs du commun invisibles');
reset role;
select test.en_tant_que('rosa', 'aal2');
select test.refuse($$select public.banque_commun_rejoindre('preuve-1')$$, 'un code ne sert qu''une fois');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.banque_communs_blocs), 0::bigint, 'administrateur : blocs du commun invisibles');
reset role;
select test.en_tant_que(null);
select test.refuse('select count(*) from public.banque_communs_blocs', 'anonyme : aucun accès');
select test.refuse($$select public.banque_commun_rejoindre('preuve-1')$$, 'anonyme : rejoindre');
reset role;

-- 4. Invitation remplacée, annulée, expirée.
select test.en_tant_que('paula', 'aal2');
select public.banque_commun_inviter(:'commun', :'emp1', '{}') is not null as a, public.banque_commun_inviter(:'commun', :'emp2', '{}') is not null as b \gset
reset role;
select test.en_tant_que('rosa', 'aal2');
select test.egal((select count(*) from public.banque_commun_invitation('preuve-1')), 0::bigint, 'une nouvelle invitation remplace l''ancienne');
reset role;
update public.banque_communs_invitations set expire_le = now() - interval '1 second';
select test.en_tant_que('rosa', 'aal2');
select test.refuse($$select public.banque_commun_rejoindre('preuve-2')$$, 'invitation expirée');
reset role;

-- 5. Départs : l'invitation tombe, puis le coffre s'efface avec le dernier membre.
select test.en_tant_que('quentin', 'aal2');
select public.banque_commun_inviter(:'commun', :'emp3', '{}') is not null as c \gset
select public.banque_commun_quitter(:'commun');
select test.egal((select count(*) from public.banque_communs_blocs), 0::bigint, 'parti : plus rien de visible');
select test.refuse($$select public.banque_commun_rejoindre('preuve-3')$$, 'parti : ne revient pas avec sa propre invitation');
reset role;
select test.egal((select count(*) from public.banque_communs_blocs), 1::bigint, 'le coffre reste pour l''autre');
delete from auth.users where id = test.id('paula');
select test.egal((select count(*) from public.banque_communs) + (select count(*) from public.banque_communs_blocs), 0::bigint, 'dernier membre supprimé : coffre effacé');

-- 6. Plafond de trois coffres.
select test.en_tant_que('rosa', 'aal2');
select public.banque_commun_creer(gen_random_uuid()) from generate_series(1, 3);
select test.refuse('select public.banque_commun_creer(gen_random_uuid())', 'trois coffres communs au plus');
reset role;
delete from auth.users where id in (test.id('quentin'), test.id('rosa'));
select test.egal((select count(*) from public.banque_communs), 0::bigint, 'comptes supprimés : coffres effacés');

\echo Tous les tests du coffre commun sont passés.

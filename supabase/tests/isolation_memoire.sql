\set ON_ERROR_STOP on
-- Tests de Nido Mémoire : coffre et blocs privés, double authentification exigée, révisions en ordre.
-- Comptes propres à ce fichier : nora et omar.
insert into test.personnes values
  ('nora', '00000000-0000-0000-0000-000000ea0001'), ('omar', '00000000-0000-0000-0000-000000ea0002');
insert into auth.users (id, email) values (test.id('nora'), 'nora@exemple.test'), (test.id('omar'), 'omar@exemple.test');
select test.id('nora') as nora, test.id('omar') as omar, repeat('A', 43) || '=' as sel,
  '00000000-0000-0000-0000-00000000e0b1' as bloc \gset

-- 1. Sans double authentification : rien.
select test.en_tant_que('nora');
select test.refuse(format($$insert into public.memoire_coffres (sel_prf, enveloppes) values (%L, '[{}]')$$, :'sel'), 'aal1 : créer un coffre');
reset role;

-- 2. Avec : un coffre, des blocs.
select test.en_tant_que('nora', 'aal2');
insert into public.memoire_coffres (sel_prf, enveloppes) values (:'sel', '[{}]');
select test.refuse(format($$insert into public.memoire_coffres (sel_prf, enveloppes) values (%L, '[{}]')$$, :'sel'), 'un seul coffre par personne');
insert into public.memoire_blocs (id, donnees) values (:'bloc', 'QUJD');
select test.egal((select user_id from public.memoire_blocs where id = :'bloc'), :'nora'::uuid, 'bloc rattaché à la personne connectée');
select test.refuse($$insert into public.memoire_blocs (id, donnees) values (gen_random_uuid(), '{"montant": 12}')$$, 'du texte en clair est refusé');
select test.refuse($$insert into public.memoire_blocs (id, revision, donnees) values (gen_random_uuid(), 5, 'QUJD')$$, 'un bloc commence à la révision 1');
select test.egal(test.lignes(format($$update public.memoire_blocs set donnees = 'REVG', revision = 2 where id = %L and revision = 1$$, :'bloc')), 1, 'révision suivante');
select test.egal(test.lignes(format($$update public.memoire_blocs set donnees = 'R0hJ', revision = 2 where id = %L and revision = 1$$, :'bloc')), 0, 'écriture périmée sans effet');
select test.refuse(format($$update public.memoire_blocs set revision = 1 where id = %L$$, :'bloc'), 'revenir à une vieille révision');
select test.refuse(format($$update public.memoire_blocs set user_id = %L, revision = 3 where id = %L$$, :'omar', :'bloc'), 'donner son bloc à quelqu''un d''autre');
select test.refuse($$update public.memoire_coffres set enveloppes = '[]', revision = 2$$, 'un coffre garde au moins une enveloppe');
reset role;

-- 3. La même personne sans double authentification, puis une autre personne, puis un anonyme.
select test.en_tant_que('nora');
select test.egal((select count(*) from public.memoire_blocs), 0::bigint, 'aal1 : blocs invisibles');
select test.egal(test.lignes('delete from public.memoire_coffres'), 0, 'aal1 : effacer le coffre');
reset role;
select test.en_tant_que('omar', 'aal2');
select test.egal((select count(*) from public.memoire_coffres), 0::bigint, 'coffre invisible pour un autre');
select test.egal((select count(*) from public.memoire_blocs), 0::bigint, 'blocs invisibles pour un autre');
select test.egal(test.lignes($$update public.memoire_blocs set donnees = 'QQ==', revision = revision + 1$$), 0, 'modifier les blocs d''un autre');
select test.refuse('delete from public.memoire_blocs', 'un bloc ne se supprime pas');
select test.refuse(format($$insert into public.memoire_blocs (id, user_id, donnees) values (gen_random_uuid(), %L, 'QUJD')$$, :'nora'), 'ajouter un bloc chez un autre');
select test.refuse($$insert into public.memoire_blocs (id, donnees) values (gen_random_uuid(), 'QUJD')$$, 'un bloc sans coffre');
reset role;
-- L'administrateur de Nido n'a pas plus de droits qu'un autre.
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.memoire_blocs), 0::bigint, 'administrateur : blocs invisibles');
reset role;
select test.en_tant_que(null);
select test.refuse('select count(*) from public.memoire_coffres', 'anonyme : aucun accès');
reset role;

-- 4. Plafond, effacement du coffre et suppression du compte.
insert into public.memoire_blocs (id, user_id, donnees) select gen_random_uuid(), :'nora', 'QUJD' from generate_series(1, 4999);
select test.en_tant_que('nora', 'aal2');
select test.refuse($$insert into public.memoire_blocs (id, donnees) values (gen_random_uuid(), 'QUJD')$$, 'plafond de 5000 notes');
select test.egal(test.lignes('delete from public.memoire_coffres'), 1, 'effacer son coffre');
select test.egal((select count(*) from public.memoire_blocs), 0::bigint, 'coffre effacé : blocs effacés');
insert into public.memoire_coffres (sel_prf, enveloppes) values (:'sel', '[{}]');
reset role;
delete from auth.users where id in (:'nora', :'omar');
select test.egal((select count(*) from public.memoire_coffres), 0::bigint, 'compte supprimé : coffre effacé');

\echo Tous les tests de Nido Mémoire sont passés.
-- Tests du coffre commun de Nido Mémoire : on n'entre qu'avec un code, une fois, et on ne voit que les coffres dont on est membre.
-- Comptes propres à ce fichier : pia, quinn et romy.
insert into test.personnes values ('pia', '00000000-0000-0000-0000-000000ec0001'),
  ('quinn', '00000000-0000-0000-0000-000000ec0002'), ('romy', '00000000-0000-0000-0000-000000ec0003');
insert into auth.users (id, email) select id, prenom || '@exemple.test' from (values ('pia', test.id('pia')), ('quinn', test.id('quinn')), ('romy', test.id('romy'))) v(prenom, id);
select '00000000-0000-0000-0000-00000000e0c1' as commun, '00000000-0000-0000-0000-00000000e0b2' as bloc,
  encode(sha256('preuve-1'), 'hex') as emp1, encode(sha256('preuve-2'), 'hex') as emp2, encode(sha256('preuve-3'), 'hex') as emp3 \gset

-- 1. Sans double authentification, ou sans passer par les fonctions : rien.
select test.en_tant_que('pia');
select test.refuse(format('select public.memoire_commun_creer(%L)', :'commun'), 'aal1 : créer un coffre commun');
select test.refuse($$select * from public.memoire_commun_invitation('preuve-1')$$, 'aal1 : lire une invitation');
reset role;
select test.en_tant_que('pia', 'aal2');
select public.memoire_commun_creer(:'commun');
select test.refuse(format('insert into public.memoire_communs_membres values (%L, %L)', :'commun', test.id('romy')), 'ajouter un membre à la main');
select test.refuse('select * from public.memoire_communs_invitations', 'lire les invitations directement');
select test.refuse('select * from public.memoire_communs', 'lire les coffres communs directement');
insert into public.memoire_communs_blocs (id, commun_id, donnees) values (:'bloc', :'commun', 'QUJD');
select test.refuse(format($$insert into public.memoire_communs_blocs (id, commun_id, donnees) values (gen_random_uuid(), %L, '{"a":1}')$$, :'commun'), 'du texte en clair est refusé');
select public.memoire_commun_inviter(:'commun', :'emp1', '{"cle":"x"}') is not null as invite \gset
reset role;

-- 2. Une autre personne : rien sans le bon code.
select test.en_tant_que('romy', 'aal2');
select test.egal((select count(*) from public.memoire_communs_blocs), 0::bigint, 'blocs du commun invisibles');
select test.egal((select count(*) from public.memoire_communs_membres), 0::bigint, 'membres invisibles');
select test.refuse('delete from public.memoire_communs_blocs', 'un bloc commun ne se supprime pas');
select test.egal(test.lignes($$update public.memoire_communs_blocs set donnees = 'QQ==', revision = revision + 1$$), 0, 'modifier les blocs du commun sans être membre');
select test.refuse(format($$insert into public.memoire_communs_blocs (id, commun_id, donnees) values (gen_random_uuid(), %L, 'QUJD')$$, :'commun'), 'écrire dans le commun');
select test.refuse(format($$select public.memoire_commun_inviter(%L, %L, '{}')$$, :'commun', :'emp2'), 'inviter sans être membre');
select test.refuse(format('select public.memoire_commun_annuler(%L)', :'commun'), 'annuler une invitation sans être membre');
select test.refuse($$select public.memoire_commun_rejoindre('au hasard')$$, 'rejoindre avec un mauvais code');
select test.refuse(format('select public.memoire_commun_rejoindre(%L)', :'emp1'), 'rejoindre avec l''empreinte au lieu du code');
select test.refuse(format('select public.memoire_commun_creer(%L)', :'commun'), 'reprendre l''identifiant d''un coffre existant');
reset role;

-- 3. Avec le code : lire ne consomme pas, rejoindre une seule fois.
select test.en_tant_que('quinn', 'aal2');
select test.egal((select commun_id from public.memoire_commun_invitation('preuve-1')), :'commun'::uuid, 'invitation lue avec le code');
select test.egal(public.memoire_commun_rejoindre('preuve-1'), :'commun'::uuid, 'rejoindre avec le code');
select test.egal((select count(*) from public.memoire_communs_membres), 2::bigint, 'deux membres');
select test.egal((select donnees from public.memoire_communs_blocs), 'QUJD', 'blocs lisibles par le deuxième membre');
select test.egal(test.lignes(format($$update public.memoire_communs_blocs set donnees = 'REVG', revision = 2 where id = %L and revision = 1$$, :'bloc')), 1, 'écrire dans le commun');
select test.refuse(format($$update public.memoire_communs_blocs set revision = 1 where id = %L$$, :'bloc'), 'revenir à une vieille révision');
reset role;
select test.en_tant_que('quinn');
select test.egal((select count(*) from public.memoire_communs_blocs), 0::bigint, 'aal1 : blocs du commun invisibles');
reset role;
select test.en_tant_que('romy', 'aal2');
select test.refuse($$select public.memoire_commun_rejoindre('preuve-1')$$, 'un code ne sert qu''une fois');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.memoire_communs_blocs), 0::bigint, 'administrateur : blocs du commun invisibles');
reset role;
select test.en_tant_que(null);
select test.refuse('select count(*) from public.memoire_communs_blocs', 'anonyme : aucun accès');
select test.refuse($$select public.memoire_commun_rejoindre('preuve-1')$$, 'anonyme : rejoindre');
reset role;

-- 4. Invitation remplacée, annulée, expirée.
select test.en_tant_que('pia', 'aal2');
select public.memoire_commun_inviter(:'commun', :'emp1', '{}') is not null as a, public.memoire_commun_inviter(:'commun', :'emp2', '{}') is not null as b \gset
reset role;
select test.en_tant_que('romy', 'aal2');
select test.egal((select count(*) from public.memoire_commun_invitation('preuve-1')), 0::bigint, 'une nouvelle invitation remplace l''ancienne');
reset role;
update public.memoire_communs_invitations set expire_le = now() - interval '1 second';
select test.en_tant_que('romy', 'aal2');
select test.refuse($$select public.memoire_commun_rejoindre('preuve-2')$$, 'invitation expirée');
reset role;

-- 5. Départs : l'invitation tombe, puis le coffre s'efface avec le dernier membre.
select test.en_tant_que('quinn', 'aal2');
select public.memoire_commun_inviter(:'commun', :'emp3', '{}') is not null as c \gset
select public.memoire_commun_quitter(:'commun');
select test.egal((select count(*) from public.memoire_communs_blocs), 0::bigint, 'parti : plus rien de visible');
select test.refuse($$select public.memoire_commun_rejoindre('preuve-3')$$, 'parti : ne revient pas avec sa propre invitation');
reset role;
select test.egal((select count(*) from public.memoire_communs_blocs), 1::bigint, 'le coffre reste pour l''autre');
delete from auth.users where id = test.id('pia');
select test.egal((select count(*) from public.memoire_communs) + (select count(*) from public.memoire_communs_blocs), 0::bigint, 'dernier membre supprimé : coffre effacé');

-- 6. Plafond de trois coffres.
select test.en_tant_que('romy', 'aal2');
select public.memoire_commun_creer(gen_random_uuid()) from generate_series(1, 3);
select test.refuse('select public.memoire_commun_creer(gen_random_uuid())', 'trois bases communes au plus');
reset role;
delete from auth.users where id in (test.id('quinn'), test.id('romy'));
select test.egal((select count(*) from public.memoire_communs), 0::bigint, 'comptes supprimés : coffres effacés');

-- 7. Place : 30 Mo par base, en ajoutant comme en modifiant.
insert into test.personnes values ('sacha', '00000000-0000-0000-0000-000000ec0004');
insert into auth.users (id, email) values (test.id('sacha'), 'sacha@exemple.test');
select test.en_tant_que('sacha', 'aal2');
insert into public.memoire_coffres (sel_prf, enveloppes) values (repeat('A', 43) || '=', '[{}]');
insert into public.memoire_blocs (id, donnees) select gen_random_uuid(), repeat('QUJD', 100000) from generate_series(1, 75);
select test.refuse($$insert into public.memoire_blocs (id, donnees) values (gen_random_uuid(), 'QUJD')$$, 'base de 30 Mo pleine : ajout refusé');
select test.egal(test.lignes($$update public.memoire_blocs set donnees = 'QUJD', revision = 2 where id = (select min(id::text)::uuid from public.memoire_blocs)$$), 1, 'base pleine : raccourcir une note reste possible');
select test.refuse($$insert into public.memoire_blocs (id, donnees) values (gen_random_uuid(), repeat('QUJD', 100001))$$, 'note trop longue refusée');
select test.refuse('select public.memoire_verifier_place(1, 1)', 'fonction interne : pas d''appel direct');
reset role;
delete from auth.users where id = test.id('sacha');

\echo Tous les tests des bases communes sont passés.

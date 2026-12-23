-- Tests de Nido Banque : coffre et blocs privés, double authentification exigée, révisions en ordre.
-- Comptes propres à ce fichier : nadia et oscar.
\set ON_ERROR_STOP on
insert into test.personnes values
  ('nadia', '00000000-0000-0000-0000-000000ba0001'), ('oscar', '00000000-0000-0000-0000-000000ba0002');
insert into auth.users (id, email) values (test.id('nadia'), 'nadia@exemple.test'), (test.id('oscar'), 'oscar@exemple.test');
select test.id('nadia') as nadia, test.id('oscar') as oscar, repeat('A', 43) || '=' as sel,
  '00000000-0000-0000-0000-00000000b0b1' as bloc \gset

-- 1. Sans double authentification : rien.
select test.en_tant_que('nadia');
select test.refuse(format($$insert into public.banque_coffres (sel_prf, enveloppes) values (%L, '[{}]')$$, :'sel'), 'aal1 : créer un coffre');
reset role;

-- 2. Avec : un coffre, des blocs.
select test.en_tant_que('nadia', 'aal2');
insert into public.banque_coffres (sel_prf, enveloppes) values (:'sel', '[{}]');
select test.refuse(format($$insert into public.banque_coffres (sel_prf, enveloppes) values (%L, '[{}]')$$, :'sel'), 'un seul coffre par personne');
insert into public.banque_blocs (id, donnees) values (:'bloc', 'QUJD');
select test.egal((select user_id from public.banque_blocs where id = :'bloc'), :'nadia'::uuid, 'bloc rattaché à la personne connectée');
select test.refuse($$insert into public.banque_blocs (id, donnees) values (gen_random_uuid(), '{"montant": 12}')$$, 'du texte en clair est refusé');
select test.refuse($$insert into public.banque_blocs (id, revision, donnees) values (gen_random_uuid(), 5, 'QUJD')$$, 'un bloc commence à la révision 1');
select test.egal(test.lignes(format($$update public.banque_blocs set donnees = 'REVG', revision = 2 where id = %L and revision = 1$$, :'bloc')), 1, 'révision suivante');
select test.egal(test.lignes(format($$update public.banque_blocs set donnees = 'R0hJ', revision = 2 where id = %L and revision = 1$$, :'bloc')), 0, 'écriture périmée sans effet');
select test.refuse(format($$update public.banque_blocs set revision = 1 where id = %L$$, :'bloc'), 'revenir à une vieille révision');
select test.refuse(format($$update public.banque_blocs set user_id = %L, revision = 3 where id = %L$$, :'oscar', :'bloc'), 'donner son bloc à quelqu''un d''autre');
select test.refuse($$update public.banque_coffres set enveloppes = '[]', revision = 2$$, 'un coffre garde au moins une enveloppe');
reset role;

-- 3. La même personne sans double authentification, puis une autre personne, puis un anonyme.
select test.en_tant_que('nadia');
select test.egal((select count(*) from public.banque_blocs), 0::bigint, 'aal1 : blocs invisibles');
select test.egal(test.lignes('delete from public.banque_coffres'), 0, 'aal1 : effacer le coffre');
reset role;
select test.en_tant_que('oscar', 'aal2');
select test.egal((select count(*) from public.banque_coffres), 0::bigint, 'coffre invisible pour un autre');
select test.egal((select count(*) from public.banque_blocs), 0::bigint, 'blocs invisibles pour un autre');
select test.egal(test.lignes($$update public.banque_blocs set donnees = 'QQ==', revision = revision + 1$$), 0, 'modifier les blocs d''un autre');
select test.egal(test.lignes('delete from public.banque_blocs'), 0, 'effacer les blocs d''un autre');
select test.refuse(format($$insert into public.banque_blocs (id, user_id, donnees) values (gen_random_uuid(), %L, 'QUJD')$$, :'nadia'), 'ajouter un bloc chez un autre');
select test.refuse($$insert into public.banque_blocs (id, donnees) values (gen_random_uuid(), 'QUJD')$$, 'un bloc sans coffre');
reset role;
-- L'administrateur de Nido n'a pas plus de droits qu'un autre.
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.banque_blocs), 0::bigint, 'administrateur : blocs invisibles');
reset role;
select test.en_tant_que(null);
select test.refuse('select count(*) from public.banque_coffres', 'anonyme : aucun accès');
reset role;

-- 4. Plafond, effacement du coffre et suppression du compte.
insert into public.banque_blocs (id, user_id, donnees) select gen_random_uuid(), :'nadia', 'QUJD' from generate_series(1, 999);
select test.en_tant_que('nadia', 'aal2');
select test.refuse($$insert into public.banque_blocs (id, donnees) values (gen_random_uuid(), 'QUJD')$$, 'plafond de 1000 blocs');
select test.egal(test.lignes('delete from public.banque_coffres'), 1, 'effacer son coffre');
select test.egal((select count(*) from public.banque_blocs), 0::bigint, 'coffre effacé : blocs effacés');
insert into public.banque_coffres (sel_prf, enveloppes) values (:'sel', '[{}]');
reset role;
delete from auth.users where id in (:'nadia', :'oscar');
select test.egal((select count(*) from public.banque_coffres), 0::bigint, 'compte supprimé : coffre effacé');

\echo Tous les tests de Nido Banque sont passés.

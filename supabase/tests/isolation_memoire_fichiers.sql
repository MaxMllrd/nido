\set ON_ERROR_STOP on
-- Documents de Nido Mémoire (serveur de la maison) : privés, ou à la base commune ; jamais modifiés.
-- Comptes propres à ce fichier : tara et ugo.
\ir ../../apps/memoire/serveur/fichiers.sql
insert into test.personnes values ('tara', '00000000-0000-0000-0000-000000ed0001'), ('ugo', '00000000-0000-0000-0000-000000ed0002');
insert into auth.users (id, email) values (test.id('tara'), 'tara@exemple.test'), (test.id('ugo'), 'ugo@exemple.test');
select test.id('tara') as tara, '00000000-0000-0000-0000-00000000f001' as f, '00000000-0000-0000-0000-00000000f002' as f2, '00000000-0000-0000-0000-00000000e0d1' as commun \gset

select test.en_tant_que('tara', 'aal2');
insert into public.memoire_coffres (sel_prf, enveloppes) values (repeat('A', 43) || '=', '[{}]');
insert into public.memoire_fichiers (id, numero, user_id, donnees) values (:'f', 0, :'tara', 'QUJD'), (:'f', 1, :'tara', 'REVG');
select test.refuse(format($$insert into public.memoire_fichiers (id, numero, user_id, donnees) values (gen_random_uuid(), 0, %L, '<b>')$$, :'tara'), 'document en clair refusé');
select test.refuse($$insert into public.memoire_fichiers (id, numero, donnees) values (gen_random_uuid(), 0, 'QUJD')$$, 'document sans propriétaire');
select test.refuse($$update public.memoire_fichiers set donnees = 'QUJD'$$, 'un document ne se modifie pas');
select public.memoire_commun_creer(:'commun');
select public.memoire_fichier_copier(:'f', :'f2', :'commun');
select test.egal((select string_agg(donnees, '' order by numero) from public.memoire_fichiers where commun_id = :'commun'), 'QUJDREVG', 'document recopié dans la commune');
reset role;

select test.en_tant_que('tara');
select test.egal((select count(*) from public.memoire_fichiers), 0::bigint, 'aal1 : documents invisibles');
reset role;
select test.en_tant_que('ugo', 'aal2');
insert into public.memoire_coffres (sel_prf, enveloppes) values (repeat('A', 43) || '=', '[{}]');
select test.egal((select count(*) from public.memoire_fichiers), 0::bigint, 'documents d''un autre invisibles');
select test.egal(test.lignes('delete from public.memoire_fichiers'), 0, 'effacer les documents d''un autre');
select test.refuse(format('select public.memoire_fichier_copier(%L, gen_random_uuid(), null)', :'f'), 'recopier le document d''un autre');
select test.refuse(format($$insert into public.memoire_fichiers (id, numero, user_id, donnees) values (gen_random_uuid(), 0, %L, 'QUJD')$$, :'tara'), 'déposer chez un autre');
select test.refuse(format($$insert into public.memoire_fichiers (id, numero, commun_id, donnees) values (gen_random_uuid(), 0, %L, 'QUJD')$$, :'commun'), 'déposer dans une commune sans en être membre');
reset role;
select test.en_tant_que(null);
select test.refuse('select count(*) from public.memoire_fichiers', 'anonyme : aucun document');
reset role;

select test.en_tant_que('tara', 'aal2');
select test.egal(test.lignes(format('delete from public.memoire_fichiers where id = %L', :'f')), 2, 'effacer son document');
select public.memoire_commun_quitter(:'commun');
reset role;
select test.egal((select count(*) from public.memoire_fichiers), 0::bigint, 'commune vide : documents effacés');
delete from auth.users where id in (:'tara', test.id('ugo'));

\echo Tous les tests des documents de Nido Mémoire sont passés.

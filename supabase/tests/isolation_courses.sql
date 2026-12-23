-- Tests de Nido Courses : la mémoire d'une liste (habituels, magasins) est à une personne ou à un groupe, jamais aux autres.
-- Comptes propres à ce fichier : anouk, basile, cyril (lecteur) et delia (hors du groupe).
\set ON_ERROR_STOP on

insert into test.personnes values
  ('anouk',  '00000000-0000-0000-0000-0000000d1001'), ('basile', '00000000-0000-0000-0000-0000000d1002'),
  ('cyril',  '00000000-0000-0000-0000-0000000d1003'), ('delia',  '00000000-0000-0000-0000-0000000d1004');
insert into auth.users (id, email) values
  (test.id('anouk'), 'anouk@exemple.test'), (test.id('basile'), 'basile@exemple.test'),
  (test.id('cyril'), 'cyril@exemple.test'), (test.id('delia'), 'delia@exemple.test');
select test.id('anouk') as anouk, test.id('basile') as basile, test.id('cyril') as cyril, test.id('delia') as delia \gset
insert into public.core_groupes (nom, type, cree_par) values ('Foyer', 'couple', :'anouk') returning id as g \gset
insert into public.core_membres (groupe_id, user_id, role) values
  (:'g', :'anouk', 'proprietaire'), (:'g', :'basile', 'membre'), (:'g', :'cyril', 'lecteur');

-- 1. Mémoire perso.
select test.en_tant_que('anouk');
insert into public.courses_memoire (user_id, habituels, version) values (:'anouk', '[{"cle": "lait", "nom": "Lait"}]', 42);
select test.egal((select version from public.courses_memoire), 1, 'version tenue par le serveur');
select test.refuse(format($$insert into public.courses_memoire (user_id) values (%L)$$, :'anouk'), 'une seule mémoire par personne');
select test.refuse(format($$insert into public.courses_memoire (user_id) values (%L)$$, :'delia'), 'créer la mémoire de quelqu''un d''autre');
select test.refuse(format($$insert into public.courses_memoire (user_id, groupe_id) values (%L, %L)$$, :'anouk', :'g'), 'à une personne OU à un groupe');
select test.refuse($$insert into public.courses_memoire (habituels) values ('[]')$$, 'toujours à quelqu''un');
select test.refuse($$update public.courses_memoire set magasins = '{}'$$, 'les magasins sont une liste');
update public.courses_memoire set user_id = :'delia', magasin_actif = 'x';
select test.egal((select count(*) from public.courses_memoire where user_id = :'anouk' and magasin_actif = 'x' and version = 2), 1::bigint, 'le propriétaire ne change pas, version + 1');
reset role;
select test.en_tant_que('basile');
select test.egal((select count(*) from public.courses_memoire), 0::bigint, 'mémoire perso invisible, même dans le même groupe');
select test.egal(test.lignes($$update public.courses_memoire set habituels = '[]'$$), 0, 'modifier la mémoire de anouk');

-- 2. Mémoire du foyer.
insert into public.courses_memoire (groupe_id, magasins) values (:'g', '[{"id": "m", "nom": "Supermarché"}]');
select test.refuse(format($$insert into public.courses_memoire (groupe_id) values (%L)$$, :'g'), 'une seule mémoire par groupe');
reset role;
select test.en_tant_que('anouk');
select test.egal(test.lignes(format($$update public.courses_memoire set magasin_actif = 'm' where groupe_id = %L and version = 1$$, :'g')), 1, 'un membre modifie la mémoire du foyer');
select test.egal(test.lignes(format($$update public.courses_memoire set magasin_actif = null where groupe_id = %L and version = 1$$, :'g')), 0, 'une ancienne version n''écrase rien');
reset role;
select test.en_tant_que('cyril');
select test.egal((select count(*) from public.courses_memoire), 1::bigint, 'un lecteur du groupe lit la mémoire du foyer');
select test.egal(test.lignes($$update public.courses_memoire set magasins = '[]'$$), 0, 'un lecteur ne la modifie pas');
reset role;
select test.en_tant_que('delia');
select test.egal((select count(*) from public.courses_memoire), 0::bigint, 'invisible hors du groupe');
select test.refuse(format($$insert into public.courses_memoire (groupe_id) values (%L)$$, :'g'), 'écrire pour un groupe dont on n''est pas membre');
select test.egal((select count(*) from public.portail_apps where id = 'courses'), 0::bigint, 'appli cachée tant qu''elle n''est pas activée');
reset role;
select test.en_tant_que('basile');
select test.egal(test.lignes($$delete from public.courses_memoire$$), 0, 'un simple membre ne supprime pas la mémoire du foyer');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.courses_memoire$$, 'anonyme : rien');
reset role;

-- 3. Groupe ou compte supprimé : la mémoire part avec.
delete from public.core_groupes where id = :'g';
select test.egal((select count(*) from public.courses_memoire where groupe_id is not null), 0::bigint, 'groupe supprimé : mémoire effacée');
delete from auth.users where id in (:'anouk', :'basile', :'cyril', :'delia');
select test.egal((select count(*) from public.courses_memoire), 0::bigint, 'compte supprimé : mémoire effacée');

\echo Tous les tests de Nido Courses sont passés.

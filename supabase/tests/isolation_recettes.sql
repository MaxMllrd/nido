-- Tests de Nido Recettes : une fiche est privée, son propriétaire ne change pas, et on ne peut rattacher
-- que ses propres documents. Comptes propres à ce fichier : emma et farid.
\set ON_ERROR_STOP on

insert into test.personnes values
  ('emma',  '00000000-0000-0000-0000-0000000000f1'),
  ('farid', '00000000-0000-0000-0000-0000000000f2'),
  ('gael',  '00000000-0000-0000-0000-0000000000f3'),
  ('iris',  '00000000-0000-0000-0000-0000000000f4');
insert into auth.users (id, email) values
  (test.id('emma'), 'emma@exemple.test'), (test.id('farid'), 'farid@exemple.test'),
  (test.id('gael'), 'gael@exemple.test'), (test.id('iris'), 'iris@exemple.test');
select test.id('emma') as emma, test.id('farid') as farid, test.id('gael') as gael, test.id('iris') as iris \gset
-- Un document à chacun (inséré par le serveur, comme le ferait core_document_ajouter).
insert into public.core_documents (proprietaire, titre, chemin, mime, taille)
  values (:'emma', 'Pâtes.pdf', :'emma' || '/a.pdf', 'application/pdf', 1000) returning id as doc_emma \gset
insert into public.core_documents (proprietaire, titre, chemin, mime, taille)
  values (:'farid', 'Secret.pdf', :'farid' || '/b.pdf', 'application/pdf', 1000) returning id as doc_farid \gset

-- 1. Emma enregistre une recette.
select test.en_tant_que('emma');
insert into public.recettes_fiches (lien, titre, auteur, contenu)
  values ('https://www.tiktok.com/@chef/video/7312345678901234567', 'Pâtes au citron', 'Chef', '{"ingredients": []}')
  returning id as r \gset
select test.egal((select user_id from public.recettes_fiches where id = :'r'), :'emma'::uuid, 'propriétaire fixé à la personne connectée');
select test.refuse(format($$insert into public.recettes_fiches (user_id, lien, titre, contenu) values (%L, 'https://www.tiktok.com/@a/video/1', 'Pirate', '{}')$$, :'farid'),
  'enregistrer une fiche au nom de quelqu''un d''autre');
select test.refuse($$insert into public.recettes_fiches (lien, titre, contenu) values ('http://www.marmiton.org/x', 'Pas https', '{}')$$, 'seulement des liens https');
select test.refuse($$insert into public.recettes_fiches (lien, titre, contenu) values ('javascript:alert(1)', 'Pirate', '{}')$$, 'pas de faux liens');
insert into public.recettes_fiches (lien, titre, contenu) values ('https://www.marmiton.org/recettes/quiche.aspx', 'Quiche', '{}');
insert into public.recettes_fiches (lien, titre, contenu) values ('https://youtube.com/shorts/dQw4w9WgXcQ', 'Short', '{}');
select test.refuse($$insert into public.recettes_fiches (lien, titre, contenu) values ('https://www.tiktok.com/@a/video/2', '  ', '{}')$$, 'un titre est obligatoire');
select test.refuse($$insert into public.recettes_fiches (lien, titre, contenu) values ('https://www.tiktok.com/@chef/video/7312345678901234567', 'Doublon', '{}')$$,
  'une seule fiche par vidéo et par personne');
select test.refuse(format($$update public.recettes_fiches set photo = 'data:image/svg+xml;base64,PHN2Zz4=' where id = %L$$, :'r'), 'photo : seulement du JPEG');
update public.recettes_fiches set photo = 'data:image/jpeg;base64,/9j/4AAQ' where id = :'r';
select test.egal((select photo from public.recettes_fiches where id = :'r'), 'data:image/jpeg;base64,/9j/4AAQ', 'photo JPEG acceptée');
update public.recettes_fiches set user_id = :'farid' where id = :'r';
select test.egal((select count(*) from public.recettes_fiches where id = :'r' and user_id = :'emma'), 1::bigint, 'le propriétaire ne peut pas être changé');
-- 2. Rattacher un document : le sien oui, celui d'un autre non.
update public.recettes_fiches set document_id = :'doc_emma' where id = :'r';
select test.egal((select document_id from public.recettes_fiches where id = :'r'), :'doc_emma'::uuid, 'rattacher son propre PDF');
select test.refuse(format($$update public.recettes_fiches set document_id = %L where id = %L$$, :'doc_farid', :'r'), 'rattacher le document d''un autre');
reset role;

-- 3. Farid ne voit rien et ne peut ni modifier ni effacer.
select test.en_tant_que('farid');
select test.egal((select count(*) from public.recettes_fiches), 0::bigint, 'fiche invisible pour un autre utilisateur');
select test.egal(test.lignes(format($$update public.recettes_fiches set titre = 'Pirate' where id = %L$$, :'r')), 0, 'modifier la fiche d''emma');
select test.egal(test.lignes(format($$delete from public.recettes_fiches where id = %L$$, :'r')), 0, 'effacer la fiche d''emma');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.recettes_fiches$$, 'anonyme : aucune fiche');
reset role;

-- 4. Liste de courses : une par personne, privée.
select test.en_tant_que('emma');
insert into public.recettes_courses (selection, coches) values (format('[{"fiche": "%s", "personnes": 4}]', :'r')::jsonb, '["oignon"]');
select test.egal((select user_id from public.recettes_courses), :'emma'::uuid, 'liste rattachée à la personne connectée');
select test.refuse($$insert into public.recettes_courses (selection) values ('[]')$$, 'une seule liste par personne');
select test.refuse($$update public.recettes_courses set selection = '{}'$$, 'la sélection est une liste');
select test.refuse(format($$insert into public.recettes_courses (user_id) values (%L)$$, :'farid'), 'créer la liste de quelqu''un d''autre');
reset role;
select test.en_tant_que('farid');
select test.egal((select count(*) from public.recettes_courses), 0::bigint, 'liste invisible pour un autre utilisateur');
select test.egal(test.lignes($$update public.recettes_courses set coches = '[]'$$), 0, 'modifier la liste d''emma');
reset role;

-- 4 bis. Liste de courses du foyer : emma (propriétaire) et farid (membre) la partagent, iris (lectrice) la lit,
-- gael (hors du groupe) ne voit rien.
reset role;
insert into public.core_groupes (nom, type, cree_par) values ('Foyer', 'couple', :'emma') returning id as g \gset
insert into public.core_membres (groupe_id, user_id, role) values
  (:'g', :'emma', 'proprietaire'), (:'g', :'farid', 'membre'), (:'g', :'iris', 'lecteur');
select test.en_tant_que('farid');
insert into public.recettes_courses_groupe (groupe_id, selection, version)
  values (:'g', '[{"fiche": "x", "personnes": 2, "titre": "Quiche", "ingredients": [{"nom": "œufs", "quantite": "3"}]}]', 99);
select test.egal((select version from public.recettes_courses_groupe), 1, 'version tenue par le serveur');
select test.egal((select modifie_par from public.recettes_courses_groupe), :'farid'::uuid, 'auteur de la modification tenu par le serveur');
reset role;
select test.en_tant_que('emma');
select test.egal(test.lignes(format($$update public.recettes_courses_groupe set coches = '["oeuf"]' where groupe_id = %L and version = 1$$, :'g')), 1, 'un membre modifie la liste du foyer');
select test.egal(test.lignes(format($$update public.recettes_courses_groupe set coches = '[]' where groupe_id = %L and version = 1$$, :'g')), 0,
  'une écriture partie d''une ancienne version ne passe pas (rien n''est écrasé)');
select test.egal((select version from public.recettes_courses_groupe), 2, 'version + 1 à chaque modification');
select test.refuse(format($$insert into public.recettes_courses_groupe (groupe_id) values (%L)$$, :'g'), 'une seule liste par groupe');
reset role;
select test.en_tant_que('iris');
select test.egal((select count(*) from public.recettes_courses_groupe), 1::bigint, 'un lecteur du groupe voit la liste');
select test.egal(test.lignes($$update public.recettes_courses_groupe set coches = '[]'$$), 0, 'un lecteur ne modifie pas la liste');
reset role;
select test.en_tant_que('gael');
select test.egal((select count(*) from public.recettes_courses_groupe), 0::bigint, 'liste du foyer invisible hors du groupe');
select test.egal(test.lignes($$update public.recettes_courses_groupe set coches = '[]'$$), 0, 'modifier la liste d''un autre foyer');
select test.refuse(format($$insert into public.recettes_courses_groupe (groupe_id) values (gen_random_uuid())$$), 'créer une liste pour un groupe dont on n''est pas membre');
reset role;
select test.en_tant_que('farid');
select test.egal(test.lignes($$delete from public.recettes_courses_groupe$$), 0, 'un simple membre ne supprime pas la liste');
reset role;
delete from public.core_groupes where id = :'g';
select test.egal((select count(*) from public.recettes_courses_groupe), 0::bigint, 'groupe supprimé : liste effacée');

-- 5. Document supprimé : la fiche reste, sans lien. Compte supprimé : tout part.
delete from public.core_documents where id = :'doc_emma';
select test.egal((select document_id from public.recettes_fiches where id = :'r'), null::uuid, 'document supprimé : fiche gardée sans lien');
delete from auth.users where id in (:'emma', :'farid', :'gael', :'iris');
select test.egal((select count(*) from public.recettes_fiches), 0::bigint, 'compte supprimé : fiches effacées');
select test.egal((select count(*) from public.recettes_courses), 0::bigint, 'compte supprimé : liste effacée');

\echo Tous les tests de Nido Recettes sont passés.

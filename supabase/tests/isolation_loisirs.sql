-- Tests de Nido Loisirs : une balade est privée, se partage avec un groupe en lecture seule, et cesse
-- d'être partagée quand elle part à la corbeille. Comptes propres à ce fichier : camille et david.
\set ON_ERROR_STOP on

insert into test.personnes values
  ('camille', '00000000-0000-0000-0000-0000000000e1'),
  ('david',  '00000000-0000-0000-0000-0000000000e2');
insert into auth.users (id, email) values
  (test.id('camille'), 'camille@exemple.test'), (test.id('david'), 'david@exemple.test');
select test.id('camille') as camille, test.id('david') as david \gset

-- 1. Camille enregistre une balade.
select test.en_tant_que('camille');
insert into public.loisirs_itineraires (nom, trace, distance_m) values ('Boucle du Vercors', '[[5.5,45.1],[5.6,45.2]]', 120000)
  returning id as b \gset
select test.egal((select user_id from public.loisirs_itineraires where id = :'b'), :'camille'::uuid, 'propriétaire fixé à la personne connectée');
select test.refuse(format($$insert into public.loisirs_itineraires (user_id, nom, trace) values (%L, 'Pirate', '[[0,0],[1,1]]')$$, :'david'),
  'enregistrer une balade au nom de quelqu''un d''autre');
select test.refuse($$insert into public.loisirs_itineraires (nom, trace) values ('Vide', '[]')$$, 'un tracé a au moins deux points');
select test.refuse($$insert into public.loisirs_itineraires (nom, trace) values ('   ', '[[0,0],[1,1]]')$$, 'un nom est obligatoire');
update public.loisirs_itineraires set user_id = :'david' where id = :'b';
select test.egal((select count(*) from public.loisirs_itineraires where id = :'b' and user_id = :'camille'), 1::bigint,
  'le propriétaire ne peut pas être changé');
reset role;

-- 2. David ne la voit pas et ne peut ni la modifier ni l'effacer.
select test.en_tant_que('david');
select test.egal((select count(*) from public.loisirs_itineraires), 0::bigint, 'balade invisible pour un autre utilisateur');
select test.egal(test.lignes(format($$update public.loisirs_itineraires set nom = 'Pirate' where id = %L$$, :'b')), 0, 'modifier la balade de camille');
select test.egal(test.lignes(format($$delete from public.loisirs_itineraires where id = %L$$, :'b')), 0, 'effacer la balade de camille');
select test.refuse(format($$select public.core_partager('loisirs_itineraire', %L, null, %L)$$, :'b', :'david'), 'partager une balade qui n''est pas à soi');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.loisirs_itineraires$$, 'anonyme : aucune balade');
reset role;

-- 3. Camille crée le groupe « Motards », y invite david : être membre ne montre rien.
select test.en_tant_que('camille');
select public.core_creer_groupe('Motards', 'motards') as g \gset
select public.core_inviter(:'g', 'david@exemple.test') as inv \gset
insert into public.loisirs_itineraires (nom, trace) values ('Balade privée', '[[5,45],[5.1,45.1]]') returning id as privee \gset
reset role;
select test.en_tant_que('david');
select public.core_repondre_invitation(:'inv', true);
select test.egal((select count(*) from public.loisirs_itineraires), 0::bigint, 'être dans le groupe ne montre aucune balade');
reset role;

-- 4. Camille partage UNE balade avec le groupe : david la lit, sans pouvoir la modifier, et ne voit pas l'autre.
select test.en_tant_que('camille');
select public.core_partager('loisirs_itineraire', :'b', :'g') as p \gset
reset role;
select test.en_tant_que('david');
select test.egal((select count(*) from public.loisirs_itineraires), 1::bigint, 'seule la balade partagée est visible');
select test.egal((select nom from public.loisirs_itineraires where id = :'b'), 'Boucle du Vercors', 'la balade partagée est lisible');
select test.egal(test.lignes(format($$update public.loisirs_itineraires set nom = 'Pirate' where id = %L$$, :'b')), 0, 'balade partagée en lecture seule');
select test.egal(test.lignes(format($$delete from public.loisirs_itineraires where id = %L$$, :'b')), 0, 'balade partagée non effaçable');
reset role;

-- 5. Corbeille : la balade n'est plus partagée ; la remettre ne rouvre pas le partage.
select test.en_tant_que('camille');
update public.loisirs_itineraires set supprime_le = now() where id = :'b';
reset role;
select test.egal((select count(*) from public.core_partages where ressource_type = 'loisirs_itineraire'), 0::bigint, 'corbeille : partage retiré');
select test.en_tant_que('camille');
update public.loisirs_itineraires set supprime_le = null where id = :'b';
reset role;
select test.en_tant_que('david');
select test.egal((select count(*) from public.loisirs_itineraires), 0::bigint, 'restaurée, elle reste privée');
reset role;

-- 6. Partage puis effacement définitif : plus de partage orphelin.
select test.en_tant_que('camille');
select public.core_partager('loisirs_itineraire', :'privee', :'g');
delete from public.loisirs_itineraires where id = :'privee';
reset role;
select test.egal((select count(*) from public.core_partages where ressource_type = 'loisirs_itineraire'), 0::bigint, 'effacée : partage retiré');

-- 7. Les balades partent avec le compte.
delete from auth.users where id in (:'camille', :'david');
select test.egal((select count(*) from public.loisirs_itineraires), 0::bigint, 'compte supprimé : balades effacées');

\echo Tous les tests de Nido Loisirs sont passés.

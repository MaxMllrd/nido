-- Tests Homy : un foyer n'est visible que par sa propriétaire et les membres du groupe avec qui elle le partage.
-- Comptes propres à ce fichier (les tests précédents suppriment alice et bob).
\set ON_ERROR_STOP on

insert into test.personnes values
  ('lea',    '00000000-0000-0000-0000-0000000000c1'),
  ('partenaire',  '00000000-0000-0000-0000-0000000000c2'),
  ('intrus', '00000000-0000-0000-0000-0000000000c3');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom in ('lea', 'partenaire', 'intrus');

-- 1. Léa crée son foyer, une catégorie et une dépense.
select test.en_tant_que('lea');
insert into public.homy_foyers (nom) values ('Chez nous') returning id as f \gset
insert into public.homy_categories (foyer_id, nom, montant) values (:'f', 'Courses', 400) returning id as c \gset
insert into public.homy_depenses (foyer_id, categorie_id, montant, paye_par) values (:'f', :'c', 64.20, test.id('lea'));
select test.refuse(format($$insert into public.homy_foyers (user_id, nom) values (test.id('intrus'), 'faux')$$), 'créer un foyer au nom d''un autre');
select test.refuse(format($$insert into public.homy_depenses (foyer_id, categorie_id, montant, user_id) values (%L, %L, 1, test.id('partenaire'))$$, :'f', :'c'), 'saisir une dépense au nom d''un autre');
select test.refuse(format($$insert into public.homy_depenses (foyer_id, categorie_id, montant) values (%L, %L, -5)$$, :'f', :'c'), 'montant négatif refusé');
select test.refuse(format($$insert into public.homy_categories (foyer_id, nom, portee) values (%L, 'Perso sans titulaire', 'perso')$$, :'f'), 'catégorie perso sans titulaire refusée');
select public.core_creer_groupe('Nous deux', 'couple') as g \gset
select public.core_inviter(:'g', 'partenaire@exemple.test') as inv \gset
reset role;

-- 2. Avant tout partage, même dans le groupe, le partenaire ne voit rien.
select test.en_tant_que('partenaire');
select public.core_repondre_invitation(:'inv', true);
select test.egal((select count(*) from public.homy_foyers), 0::bigint, 'groupe sans partage : foyer invisible');
select test.egal((select count(*) from public.homy_depenses), 0::bigint, 'groupe sans partage : dépenses invisibles');
select test.refuse(format($$insert into public.homy_depenses (foyer_id, categorie_id, montant) values (%L, %L, 10)$$, :'f', :'c'), 'pas d''ajout sans partage');
select test.refuse(format($$select public.core_partager('homy_foyer', %L, %L::uuid, null, 'ecriture')$$, :'f', :'g'), 'on ne partage pas le foyer d''un autre');
reset role;

-- 3. Léa partage le foyer avec le groupe, en écriture.
select test.en_tant_que('lea');
select public.core_partager('homy_foyer', :'f', :'g'::uuid, null, 'ecriture') as p \gset
reset role;

select test.en_tant_que('partenaire');
select test.egal((select count(*) from public.homy_foyers where id = :'f'), 1::bigint, 'partage : foyer visible');
select test.egal((select count(*) from public.homy_depenses where foyer_id = :'f'), 1::bigint, 'partage : dépenses visibles');
insert into public.homy_depenses (foyer_id, categorie_id, montant, paye_par) values (:'f', :'c', 23.50, test.id('partenaire'));
insert into public.homy_categories (foyer_id, nom, portee, personne, genre, montant, jour)
  values (:'f', 'Téléphone', 'perso', test.id('partenaire'), 'fixe', 19.99, 5);
select test.egal(test.lignes(format($$update public.homy_categories set montant = 450 where id = %L$$, :'c')), 1, 'partage : budget modifiable');
insert into public.homy_reels (foyer_id, categorie_id, mois, montant) values (:'f', :'c', '2026-12-01', 92);
select test.refuse(format($$insert into public.homy_reels (foyer_id, categorie_id, mois, montant) values (%L, %L, '2026-12-15', 1)$$, :'f', :'c'), 'réel : le mois commence le 1er');
select test.egal(test.lignes(format($$update public.homy_foyers set nom = 'À moi' where id = %L$$, :'f')), 0, 'seule la propriétaire renomme le foyer');
select test.egal(test.lignes(format($$delete from public.homy_foyers where id = %L$$, :'f')), 0, 'seule la propriétaire supprime le foyer');
select test.refuse(format($$update public.homy_depenses set user_id = test.id('lea') where foyer_id = %L$$, :'f'), 'l''auteur d''une dépense ne se change pas');
reset role;

-- 4. Une personne extérieure ne voit et ne touche rien.
select test.en_tant_que('intrus');
select test.egal((select count(*) from public.homy_foyers), 0::bigint, 'intrus : aucun foyer');
select test.egal((select count(*) from public.homy_categories), 0::bigint, 'intrus : aucune catégorie');
select test.egal((select count(*) from public.homy_depenses), 0::bigint, 'intrus : aucune dépense');
select test.egal((select count(*) from public.homy_reels), 0::bigint, 'intrus : aucun vrai montant');
select test.refuse(format($$insert into public.homy_reels (foyer_id, categorie_id, mois, montant) values (%L, %L, '2026-11-01', 1)$$, :'f', :'c'), 'intrus : pas de vrai montant');
select test.egal(test.lignes($$update public.homy_depenses set montant = 1$$), 0, 'intrus : rien à modifier');
select test.egal(test.lignes($$delete from public.homy_categories$$), 0, 'intrus : rien à supprimer');
select test.refuse(format($$insert into public.homy_depenses (foyer_id, categorie_id, montant) values (%L, %L, 10)$$, :'f', :'c'), 'intrus : pas d''ajout');
insert into public.homy_foyers (nom) values ('Le mien') returning id as fi \gset
select test.refuse(format($$insert into public.homy_depenses (foyer_id, categorie_id, montant) values (%L, %L, 10)$$, :'fi', :'c'), 'catégorie d''un autre foyer refusée');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.homy_depenses$$, 'anonyme : aucun accès');
reset role;

-- 5. Révocation : le partenaire perd l'accès tout de suite.
select test.en_tant_que('lea');
select test.egal((select count(*) from public.homy_depenses where foyer_id = :'f'), 2::bigint, 'léa voit les deux dépenses');
select public.core_revoquer_partage(:'p');
reset role;
select test.en_tant_que('partenaire');
select test.egal((select count(*) from public.homy_depenses), 0::bigint, 'révocation : plus rien de visible');
select test.egal((select count(*) from public.homy_reels), 0::bigint, 'révocation : vrais montants invisibles');
reset role;

\echo 'Tous les tests de Homy sont passés.'

-- Tests du carnet de lieux commun (core_lieux) et des arrêts des balades. Comptes propres à ce fichier : elise et fabien.
\set ON_ERROR_STOP on

insert into test.personnes values
  ('elise',  '00000000-0000-0000-0000-0000000000d1'),
  ('fabien', '00000000-0000-0000-0000-0000000000d2');
insert into auth.users (id, email) values
  (test.id('elise'), 'elise@exemple.test'), (test.id('fabien'), 'fabien@exemple.test');
select test.id('elise') as elise, test.id('fabien') as fabien \gset

-- 1. Élise garde une station-service : elle lui appartient, une seule fois par lieu OpenStreetMap.
select test.en_tant_que('elise');
insert into public.core_lieux (nom, categorie, lon, lat, osm_id, infos)
  values ('Total Access', 'essence', 2.7, 48.9, 'node/123', '{"horaires": "24/7"}') returning id as l \gset
select test.egal((select user_id from public.core_lieux where id = :'l'), :'elise'::uuid, 'propriétaire fixé à la personne connectée');
select test.refuse($$insert into public.core_lieux (nom, categorie, lon, lat, osm_id) values ('Doublon', 'essence', 2.7, 48.9, 'node/123')$$,
  'le même lieu OpenStreetMap n''est pas rangé deux fois');
insert into public.core_lieux (nom, categorie, lon, lat, osm_id) values ('Total Access', 'essence', 2.7, 48.9, 'node/123')
  on conflict (user_id, osm_id) do update set favori = true;
select test.egal((select favori from public.core_lieux where id = :'l'), true, 'ranger à nouveau le même lieu met la ligne à jour');
select test.refuse($$insert into public.core_lieux (nom, categorie, lon, lat) values ('Lune', 'resto', 2, 95)$$, 'latitude impossible');
select test.refuse($$insert into public.core_lieux (nom, categorie, lon, lat) values ('Bizarre', 'casino', 2, 48)$$, 'catégorie inconnue');
select test.refuse($$insert into public.core_lieux (nom, lon, lat, osm_id) values ('Injection', 2, 48, 'node/1;drop')$$, 'identifiant OpenStreetMap mal formé');
select test.refuse(format($$insert into public.core_lieux (user_id, nom, lon, lat) values (%L, 'Pirate', 2, 48)$$, :'fabien'),
  'ranger un lieu au nom de quelqu''un d''autre');
update public.core_lieux set user_id = :'fabien' where id = :'l';
select test.egal((select count(*) from public.core_lieux where id = :'l' and user_id = :'elise'), 1::bigint, 'le propriétaire ne peut pas être changé');
reset role;

-- 2. Fabien ne voit ni ne touche le carnet d'Élise ; l'anonyme n'a rien.
select test.en_tant_que('fabien');
select test.egal((select count(*) from public.core_lieux), 0::bigint, 'carnet invisible pour un autre utilisateur');
select test.egal(test.lignes(format($$update public.core_lieux set nom = 'Pirate' where id = %L$$, :'l')), 0, 'modifier le lieu d''élise');
select test.egal(test.lignes(format($$delete from public.core_lieux where id = %L$$, :'l')), 0, 'effacer le lieu d''élise');
insert into public.core_lieux (nom, categorie, lon, lat, osm_id) values ('Total Access', 'essence', 2.7, 48.9, 'node/123');
select test.egal((select count(*) from public.core_lieux), 1::bigint, 'chacun peut ranger le même lieu dans son propre carnet');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from public.core_lieux$$, 'anonyme : aucun lieu');
reset role;

-- 3. Les arrêts d'une balade suivent la balade, y compris quand elle est partagée.
select test.en_tant_que('elise');
insert into public.loisirs_itineraires (nom, trace, arrets)
  values ('Boucle avec pause', '[[2.6,48.8],[2.8,49]]', '[{"nom": "Total Access", "categorie": "essence", "lon": 2.7, "lat": 48.9}]') returning id as b \gset
select test.egal((select jsonb_array_length(arrets) from public.loisirs_itineraires where id = :'b'), 1, 'arrêts enregistrés avec la balade');
select test.refuse(format($$update public.loisirs_itineraires set arrets = %L where id = %L$$,
  (select jsonb_agg(jsonb_build_object('nom', 'a' || i, 'lon', 2, 'lat', 48)) from generate_series(1, 31) i), :'b'), '30 arrêts au maximum');
select test.refuse(format($$update public.loisirs_itineraires set arrets = '{"nom": "x"}' where id = %L$$, :'b'), 'les arrêts sont une liste');
select public.core_creer_groupe('Copains', 'amis') as g \gset
select public.core_inviter(:'g', 'fabien@exemple.test') as inv \gset
reset role;
select test.en_tant_que('fabien');
select public.core_repondre_invitation(:'inv', true);
reset role;
select test.en_tant_que('elise');
select public.core_partager('loisirs_itineraire', :'b', :'g');
reset role;
select test.en_tant_que('fabien');
select test.egal((select arrets->0->>'nom' from public.loisirs_itineraires where id = :'b'), 'Total Access', 'balade partagée : les arrêts sont visibles');
select test.egal(test.lignes(format($$update public.loisirs_itineraires set arrets = '[]' where id = %L$$, :'b')), 0, 'balade partagée : arrêts en lecture seule');
select test.egal((select count(*) from public.core_lieux where user_id = :'elise'), 0::bigint, 'le carnet d''élise reste privé');
reset role;

-- 4. Le carnet part avec le compte.
delete from auth.users where id in (:'elise', :'fabien');
select test.egal((select count(*) from public.core_lieux), 0::bigint, 'compte supprimé : lieux effacés');

\echo Tous les tests du carnet de lieux sont passés.

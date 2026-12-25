-- Onglet Serveur : qui voit quoi, liste fermée d'ordres, alerte d'allumage inattendu.
\set ON_ERROR_STOP on
insert into test.personnes values ('s_ana', '00000000-0000-0000-0000-00005e17e001'), ('s_ben', '00000000-0000-0000-0000-00005e17e002');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom in ('s_ana', 's_ben');
-- 0. Personne n'a d'accès au départ ; l'admin sans double authentification non plus.
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue(), null::jsonb, 'sans accès : l''onglet ne donne rien');
select test.refuse($$select public.serveur_demander('eteindre')$$, 'sans accès : aucun ordre');
select test.refuse($$select * from public.serveur_tour$$, 'table de la tour illisible');
select test.refuse($$select * from public.serveur_ordres$$, 'table des ordres illisible');
select test.refuse($$select public.serveur_code()$$, 'un utilisateur ne relie pas de tour');
select test.refuse($$select public.serveur_prise_config()$$, 'clé de la prise illisible');
select test.refuse($$select public.serveur_battement('x', 'b', now())$$, 'un compte ne se fait pas passer pour la tour');
reset role;
select test.en_tant_que('max', 'ferme');
select test.egal(public.serveur_vue(), null::jsonb, 'admin sans double auth : rien');
select test.refuse($$select public.serveur_code()$$, 'admin sans double auth : pas de code');
reset role;
select test.en_tant_que(null);
select test.refuse($$select public.serveur_vue()$$, 'un visiteur ne voit rien');
select test.refuse($$select public.serveur_battement('faux', 'b', now())$$, 'faux jeton refusé');
select test.refuse($$select public.serveur_relier('AAAA-BBBB-CCCC')$$, 'faux code refusé');
reset role;

-- 1. Installation : le code sert une seule fois.
select test.en_tant_que('max', 'aal2');
select test.egal(public.serveur_vue() ->> 'situation', 'non_reliee', 'pas encore de tour');
select public.serveur_code() as code \gset
select public.serveur_acces_donner(test.id('s_ana'), true);
reset role;
select test.en_tant_que(null);
select public.serveur_relier(lower(:'code')) as jeton \gset
select test.refuse(format($$select public.serveur_relier(%L)$$, :'code'), 'code déjà utilisé refusé');
select test.egal(public.serveur_battement(:'jeton', 'boot1', now() - interval '3 hours', '{"cpu":{"pourcent":12},"memoire":{"pourcent":40},"temperature":45,"reseau":[{"adresses":["192.0.2.1"]}]}') ->> 'alerte', null::text, 'première liaison : pas d''alerte');
reset role;
select test.egal((select jeton_hash <> :'jeton' from public.serveur_tour), true, 'le jeton n''est pas gardé en clair');

-- 2. Accès simple : l'essentiel, et rien d'autre.
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue() ->> 'situation', 'allumee', 'accès simple : voit la tour allumée');
select test.egal((select string_agg(k, ',' order by k) from jsonb_object_keys(public.serveur_vue()) k), 'acces,alertes,canal,depuis,en_cours,prise,situation', 'accès simple : aucune donnée technique');
select test.refuse($$select public.serveur_demander('maj_installer')$$, 'accès simple : pas de mise à jour');
select test.refuse($$select public.serveur_demander('journaux', 'ssh')$$, 'accès simple : pas de journaux');
select test.refuse($$select public.serveur_mesures_lire(24)$$, 'accès simple : pas de mesures');
select test.refuse($$select public.serveur_base()$$, 'accès simple : pas la base');
select test.refuse($$select public.serveur_resultat(1)$$, 'accès simple : pas les résultats');
select test.refuse($$select public.serveur_acces_donner(test.id('s_ben'), true)$$, 'accès simple : ne donne pas d''accès');
select test.refuse($$select public.serveur_prise('shelly-1-eu.shelly.cloud', 'abcdef123456', repeat('a', 40))$$, 'accès simple : ne règle pas la prise');
select test.refuse($$select public.serveur_demander('allumer')$$, 'allumer refusé : déjà allumée');
select test.refuse($$select public.serveur_demander('rm -rf')$$, 'action hors liste refusée');
select public.serveur_demander('eteindre', null, now() + interval '2 hours') as prog \gset
select test.egal(jsonb_array_length(public.serveur_vue() -> 'en_cours'), 1, 'extinction programmée visible');
select public.serveur_annuler(:prog);
select test.egal(jsonb_array_length(public.serveur_vue() -> 'en_cours'), 0, 'extinction annulée');
reset role;

-- 3. L'admin voit tout ; un ordre part une seule fois.
select test.en_tant_que('max', 'aal2');
select test.egal((public.serveur_vue() #>> '{etat,temperature}'), '45', 'l''admin voit l''état complet');
select test.refuse($$select public.serveur_demander('journaux', '../../etc; id')$$, 'cible piégée refusée');
select public.serveur_demander('journaux', 'ssh') as j \gset
select test.egal(jsonb_array_length(public.serveur_mesures_lire(24)), 1, 'une mesure gardée');
select test.egal((public.serveur_base() ->> 'comptes')::int > 0, true, 'l''admin voit la taille de la base');
reset role;
select test.en_tant_que(null);
select test.egal(public.serveur_battement(:'jeton', 'boot1', now()) #>> '{ordres,0,cible}', 'ssh', 'la tour reçoit l''ordre');
select test.egal(jsonb_array_length(public.serveur_battement(:'jeton', 'boot1', now(), null, jsonb_build_array(jsonb_build_object('id', :j, 'ok', true, 'texte', 'lignes'))) -> 'ordres'), 0, 'l''ordre ne part qu''une fois');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal(public.serveur_resultat(:j) ->> 'resultat', 'lignes', 'l''admin lit le résultat');
reset role;

-- 4. Extinction par Alice, puis allumage sans demande : alerte.
select test.en_tant_que('s_ana');
select public.serveur_demander('eteindre');
reset role;
select test.en_tant_que(null);
select test.egal(public.serveur_battement(:'jeton', 'boot1', now()) #>> '{ordres,0,action}', 'eteindre', 'la tour reçoit l''extinction');
select public.serveur_arret(:'jeton', 'arret');
reset role;
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue() ->> 'situation', 'eteinte', 'tour éteinte');
select test.refuse($$select public.serveur_demander('eteindre')$$, 'éteinte : pas d''ordre en attente pour le prochain démarrage');
select test.refuse($$select public.serveur_demander('allumer')$$, 'allumer refusé sans prise');
reset role;
select test.en_tant_que(null);
select public.serveur_battement(:'jeton', 'boot2', now()) as r \gset
select test.egal((:'r'::jsonb #>> '{alerte,canal}') like 'nido-tour-%', true, 'allumage sans demande : alerte à envoyer');
select test.egal(public.serveur_battement(:'jeton', 'boot2', now(), null, '[]', (:'r'::jsonb #>> '{alerte,id}')::bigint) ->> 'alerte', null::text, 'alerte envoyée une seule fois');
reset role;
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue() #>> '{alertes,0,texte}' like '%sans demande depuis Nido%', true, 'alice voit l''alerte');
select public.serveur_alerte_vue((public.serveur_vue() #>> '{alertes,0,id}')::bigint);
select test.egal(jsonb_array_length(public.serveur_vue() -> 'alertes'), 0, 'alerte vue par alice');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal(jsonb_array_length(public.serveur_vue() -> 'alertes'), 1, 'max la voit encore');
reset role;

-- 5. Avec la prise : allumage demandé, pas d'alerte, et la demande n'excuse qu'un seul démarrage.
select test.en_tant_que('max', 'aal2');
select test.refuse($$select public.serveur_prise('exemple.test', 'abcdef123456', repeat('a', 40))$$, 'autre serveur que Shelly refusé');
select public.serveur_prise('https://shelly-1-eu.shelly.cloud/', 'ABCDEF123456', repeat('k', 40));
select test.egal(public.serveur_vue()::text like '%kkkkkkkk%', false, 'la clé de la prise ne ressort pas');
reset role;
update public.serveur_tour set dernier_signe = now() - interval '10 minutes';
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue() ->> 'situation', 'injoignable', 'silence sans arrêt annoncé : injoignable');
select public.serveur_demander('allumer');
select test.egal(public.serveur_vue() ->> 'situation', 'demarre', 'la tour démarre');
select test.refuse($$select public.serveur_demander('allumer')$$, 'pas deux allumages de suite');
reset role;
select test.en_tant_que(null);
select test.egal(public.serveur_battement(:'jeton', 'boot3', now()) ->> 'alerte', null::text, 'allumage demandé : pas d''alerte');
select test.egal(public.serveur_battement(:'jeton', 'boot4', now()) ->> 'alerte' is not null, true, 'démarrage suivant sans demande : alerte');
-- Redémarrage depuis Nido, puis redémarrage lancé sur la tour : pas d'alerte.
reset role;
update public.serveur_evenements set alerte_envoyee_le = now();
select test.en_tant_que('s_ana');
select public.serveur_demander('redemarrer');
reset role;
select test.en_tant_que(null);
select public.serveur_battement(:'jeton', 'boot4', now());
select public.serveur_arret(:'jeton', 'redemarrage');
select test.egal(public.serveur_battement(:'jeton', 'boot5', now()) ->> 'alerte', null::text, 'redémarrage demandé : pas d''alerte');
select public.serveur_arret(:'jeton', 'redemarrage');
select test.egal(public.serveur_battement(:'jeton', 'boot6', now()) ->> 'alerte', null::text, 'redémarrage local : pas d''alerte');
reset role;

-- 6. Un ordre pris trop tard n'est pas exécuté ; retirer un accès coupe tout.
insert into public.serveur_ordres (action, cree_le, pas_avant) values ('eteindre', now() - interval '10 minutes', now() - interval '10 minutes');
select test.en_tant_que(null);
select test.egal(jsonb_array_length(public.serveur_battement(:'jeton', 'boot6', now()) -> 'ordres'), 0, 'ordre périmé jamais exécuté');
reset role;
select test.en_tant_que('max', 'aal2');
select public.serveur_acces_donner(test.id('s_ana'), false);
select public.serveur_prise_retirer();
select public.serveur_delier();
reset role;
select test.en_tant_que('s_ana');
select test.egal(public.serveur_vue(), null::jsonb, 'accès retiré : plus rien');
reset role;
select test.en_tant_que(null);
select test.refuse(format($$select public.serveur_battement(%L, 'boot6', now())$$, :'jeton'), 'lien coupé : jeton refusé');
reset role;
select test.egal((select count(*) from vault.secrets where name = 'serveur_prise'), 0::bigint, 'clé de la prise effacée');
select 'Serveur : tests passés' as fin;

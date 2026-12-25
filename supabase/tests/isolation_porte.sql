-- Porte blindée : sans la porte (clé de l'appareil ou code frais), un mot de passe seul n'ouvre rien.
\set ON_ERROR_STOP on
insert into test.personnes values ('p_ana', '00000000-0000-0000-0000-000000000091'), ('p_ben', '00000000-0000-0000-0000-000000000092');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000091', 'ana@exemple.test'), ('00000000-0000-0000-0000-000000000092', 'ben@exemple.test');

-- 1. La garde de l'API.
select test.en_tant_que('p_ana', 'ferme');
select set_config('request.path', '/core_documents', false);
select test.refuse($$select public.nido_porte_garde()$$, 'porte fermée : l''API refuse les tables');
select set_config('request.path', '/rpc/core_exporter_mes_donnees', false);
select test.refuse($$select public.nido_porte_garde()$$, 'porte fermée : l''API refuse les fonctions');
select set_config('request.path', '/rpc/core_supprimer_mon_compte', false);
select test.refuse($$select public.nido_porte_garde()$$, 'porte fermée : supprimer le compte refusé');
select set_config('request.path', '/rpc/nido_porte_etat', false);
select public.nido_porte_garde();
select test.egal(true, true, 'porte fermée : l''écran de la porte reste joignable');
select set_config('request.path', '/homy_foyers', false);
select public.nido_porte_garde();
select test.egal(true, true, 'Homy hors périmètre (à décider avec Léa)');
reset role;
select test.en_tant_que(null);
select set_config('request.path', '/rpc/portail_statut', false);
select public.nido_porte_garde();
select test.egal(true, true, 'visiteur anonyme : la garde ne s''en mêle pas');
reset role;
select test.en_tant_que('p_ana');
select set_config('request.path', '/core_documents', false);
select public.nido_porte_garde();
select test.egal(true, true, 'porte passée : l''API laisse passer');
select set_config('request.path', '', false);
reset role;

-- 2. La règle restrictive sur les tables (et donc le temps réel).
select test.en_tant_que('max');
select count(*) as projets_max from diay.projects \gset
reset role;
select test.en_tant_que('max', 'ferme');
select test.egal((select count(*) from diay.projects), 0::bigint, 'porte fermée : ses propres projets invisibles');
select test.egal(public.portail_is_admin(), false, 'porte fermée : pas admin');
select test.refuse($$insert into public.portail_suggestions (message) values ('x')$$, 'porte fermée : aucune écriture');
reset role;
select test.en_tant_que('max');
select test.egal((select count(*) from diay.projects), :'projets_max'::bigint, 'porte passée : ses projets visibles');
select test.egal(public.portail_is_admin(), true, 'porte passée : admin');
reset role;

-- 3. Ouvrir avec un code de double authentification frais.
select test.en_tant_que('p_ana', 'ferme');
select test.refuse($$select public.nido_porte_ouvrir_par_code()$$, 'mot de passe seul : pas d''ouverture par code');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('aal', 'aal2', 'amr', jsonb_build_array(jsonb_build_object('method', 'totp',
     'timestamp', extract(epoch from now() - interval '2 hours')))))::text, false);
select test.refuse($$select public.nido_porte_ouvrir_par_code()$$, 'code saisi il y a 2 h : refusé');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb
  || jsonb_build_object('amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())))))::text, false);
select test.egal(public.nido_porte_ouvrir_par_code() > now(), true, 'code frais : porte ouverte');
select test.egal(public.nido_porte_passee(), true, 'porte passée après le code');
select test.egal(public.nido_porte_prolonger() > now(), true, 'activité : la porte reste ouverte');
select public.nido_porte_fermer();
select test.egal(public.nido_porte_passee(), false, 'fermer : porte refermée');
select test.egal(public.nido_porte_prolonger(), null::timestamptz, 'porte fermée : l''activité ne la rouvre pas');
reset role;

-- 4. Fermeture seule après le délai.
select test.en_tant_que('p_ana');
reset role;
update public.nido_porte set ouverte_jusqua = now() - interval '1 second' where session_id = test.session('p_ana');
select test.en_tant_que('p_ana', 'garder');
select test.egal(public.nido_porte_passee(), false, 'délai dépassé : porte refermée');
reset role;

-- 5. Appareils : un appareil en attente n'ouvre rien ; approbations.
insert into public.nido_appareils (id, user_id, nom, credential_id, cle_publique, etat) values
  ('00000000-0000-0000-0000-0000000009a1', test.id('p_ana'), 'iPhone d''Alice', 'cred-alice', 'cle', 'en_attente'),
  ('00000000-0000-0000-0000-0000000009b1', test.id('p_ben'), 'PC de Bob', 'cred-bob', 'cle', 'en_attente');
delete from public.nido_porte where session_id = test.session('p_ana');
insert into public.nido_porte (session_id, user_id, appareil_id, methode, ouverte_jusqua)
values (test.session('p_ana'), test.id('p_ana'), '00000000-0000-0000-0000-0000000009a1', 'cle', now() + interval '5 minutes');
select test.en_tant_que('p_ana', 'garder');
select test.egal(public.nido_porte_passee(), false, 'appareil en attente : porte fermée');
select test.refuse($$select public.nido_appareil_approuver('00000000-0000-0000-0000-0000000009a1')$$, 'un appareil en attente ne s''approuve pas lui-même');
select test.refuse($$select cle_publique from public.nido_appareils$$, 'clé publique illisible depuis l''appli');
select test.egal((select count(*) from public.nido_appareils), 1::bigint, 'on voit seulement ses appareils');
reset role;
select test.en_tant_que('p_ben');
select test.refuse($$select public.nido_appareil_approuver('00000000-0000-0000-0000-0000000009a1')$$, 'approuver l''appareil d''un autre : refusé');
select test.refuse($$select public.nido_appareil_retirer('00000000-0000-0000-0000-0000000009a1')$$, 'retirer l''appareil d''un autre : refusé');
reset role;
select test.en_tant_que('p_ana');   -- porte ouverte par code sur un autre écran
select public.nido_appareil_approuver('00000000-0000-0000-0000-0000000009a1');
reset role;
delete from public.nido_porte where session_id = test.session('p_ana');
insert into public.nido_porte (session_id, user_id, appareil_id, methode, ouverte_jusqua)
values (test.session('p_ana'), test.id('p_ana'), '00000000-0000-0000-0000-0000000009a1', 'cle', now() + interval '5 minutes');
select test.en_tant_que('p_ana', 'garder');
select test.egal(public.nido_porte_passee(), true, 'appareil approuvé : porte ouverte avec sa clé');
reset role;
select test.en_tant_que('max');
select test.egal(jsonb_array_length(public.portail_admin_appareils()), 1, 'admin : voit l''appareil en attente de Bob');
select public.nido_appareil_approuver('00000000-0000-0000-0000-0000000009b1');
reset role;
select test.egal((select etat from public.nido_appareils where id = '00000000-0000-0000-0000-0000000009b1'), 'approuve', 'admin : premier appareil approuvé');
select test.egal((select count(*) from public.portail_admin_journal where action = 'approuver_appareil'), 1::bigint, 'approbation par l''admin journalisée');
select test.en_tant_que('p_ana');
select public.nido_appareil_retirer('00000000-0000-0000-0000-0000000009a1');
reset role;
select test.egal((select count(*) from public.nido_porte where appareil_id = '00000000-0000-0000-0000-0000000009a1'), 0::bigint, 'appareil retiré : ses portes se ferment');

-- 6. Réglage du délai.
select test.en_tant_que('p_ana');
select public.nido_porte_regler(10);
select test.egal(public.nido_porte_delai(), 10, 'délai réglé à 10 minutes');
select test.refuse($$select public.nido_porte_regler(0)$$, 'délai nul refusé');
reset role;
select test.en_tant_que('p_ana', 'ferme');
select test.refuse($$select public.nido_porte_regler(60)$$, 'porte fermée : pas de réglage');
reset role;

-- 7. Fichiers du stockage « documents ».
insert into storage.objects (bucket_id, name, owner) values ('documents', test.id('p_ana') || '/porte.pdf', test.id('p_ana'));
select test.en_tant_que('p_ana', 'ferme');
select test.egal((select count(*) from storage.objects where name like '%/porte.pdf'), 0::bigint, 'porte fermée : fichiers invisibles');
reset role;
delete from storage.objects where name like '%/porte.pdf';
select test.egal(true, true, 'porte : tests passés');

-- Nido IA sur la tour : la file de travail, les passes, et l'atelier de code réservé à l'admin.
\set ON_ERROR_STOP on
insert into test.personnes values ('lison', '00000000-0000-0000-0000-0000000e1003');
insert into auth.users (id, email) values (test.id('lison'), 'lison@exemple.test');
select test.id('lison') as lison, test.id('max') as max \gset
update public.serveur_tour set jeton_hash = public.serveur_hash('jeton-tour'), reliee_le = now();
insert into public.portail_api_keys (user_id, fournisseur, apercu, secret_id) select test.id('lison'), 'gemini', '…abcd', vault.create_secret('cle-gemini-lison', 'test-ia-gemini');

-- 1. La discussion, de la question à la réponse.
select test.en_tant_que('lison');
select test.egal(public.ia_tour_allumee(), false, 'tour éteinte : l''appli le sait');
select public.ia_demander_tour(null, 'Coucou') as conv \gset
select test.refuse($$select public.ia_tour_prendre('jeton-tour', 'discussion')$$, 'une personne ne prend pas le travail de la tour');
select test.refuse($$select public.ia_tour_cle('x', 'gemini')$$, 'une personne ne demande pas de clé');
select test.refuse($$select public.ia_tour_bureau('jeton-tour')$$, 'une personne ne demande pas le passe d''OpenCode');
select test.refuse($$select * from public.ia_passes$$, 'passes illisibles');
reset role;
select test.en_tant_que(null);
select test.refuse($$select public.ia_tour_prendre('faux', 'discussion')$$, 'faux jeton refusé');
select test.refuse($$select public.ia_tour_ecrire('faux', '00000000-0000-0000-0000-000000000000', 'x', 'x', '[]')$$, 'faux jeton : aucune réponse');
select test.refuse($$select public.ia_tour_bureau('faux')$$, 'faux jeton : pas de passe pour OpenCode');
select public.ia_tour_bureau('jeton-tour') as bureau \gset
select test.egal(length(:'bureau'::jsonb ->> 'passe'), 64, 'le vrai OpenCode reçoit un passe, pas une clé');
select public.ia_tour_prendre('jeton-tour', 'discussion') as t \gset
select test.egal((:'t'::jsonb ->> 'personne')::uuid, :'lison'::uuid, 'la tour reçoit la question');
select test.egal(:'t'::jsonb -> 'cles', '["gemini"]'::jsonb, 'le nom du fournisseur, pas la clé');
select test.egal(position('cle-gemini' in :'t'), 0, 'aucune clé d''IA ne part sur la tour');
select test.egal(public.ia_tour_prendre('jeton-tour', 'discussion'), null::jsonb, 'une question ne part qu''une fois');
select test.egal(public.ia_tour_ecrire('jeton-tour', :'conv', 'Bon', 'gemini', '[]'), false, 'réponse partielle');
select test.refuse(format('select public.ia_tour_cle(%L, %L)', :'t'::jsonb ->> 'passe', 'gemini'), 'même la tour ne lit pas la clé');
reset role;
select test.egal(public.ia_tour_cle(:'t'::jsonb ->> 'passe', 'gemini'), 'cle-gemini-lison', 'l''Edge Function échange le passe');
select test.refuse(format('select public.ia_tour_cle(%L, %L)', :'t'::jsonb ->> 'passe', 'anthropic'), 'agent payant pas allumé');
select test.refuse($$select public.ia_tour_cle(repeat('0', 64), 'gemini')$$, 'passe inventé');
update public.ia_passes set expire_le = now() - interval '1 second';
select test.refuse(format('select public.ia_tour_cle(%L, %L)', :'t'::jsonb ->> 'passe', 'gemini'), 'passe expiré');
select test.en_tant_que('lison');
select test.egal(public.ia_tour_allumee(), true, 'tour allumée');
select test.egal((select texte from public.ia_reponses), 'Bon', 'la réponse s''écrit sous ses yeux');
select public.ia_arreter_tour(:'conv');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.ia_reponses), 0::bigint, 'réponse invisible pour un autre, même admin');
reset role;
select test.en_tant_que(null);
select test.egal(public.ia_tour_ecrire('jeton-tour', :'conv', 'Bonjour !', 'gemini', '[]', 'fini'), true, 'la tour apprend qu''on l''arrête');
reset role;
select test.egal((select texte from public.ia_messages where auteur = 'ia' and conversation_id = :'conv'), 'Bonjour !', 'ce qui est écrit est gardé');
select test.egal((select count(*) from public.ia_reponses), 0::bigint, 'plus rien en cours');

-- 2. L'atelier : admin avec double authentification, et jamais Homy.
select test.en_tant_que('lison');
select test.refuse($$select public.ia_chantier_ouvrir('jeux', 'x')$$, 'atelier fermé aux autres');
reset role;
select test.en_tant_que('max');
select test.refuse($$select public.ia_chantier_ouvrir('jeux', 'x')$$, 'admin sans double auth : refusé');
reset role;
select test.en_tant_que('max', 'aal2');
select test.refuse($$select public.ia_chantier_ouvrir('homy', 'x')$$, 'Homy refusée');
select public.ia_chantier_ouvrir('jeux', 'Ajoute un bouton') as ch \gset
select test.refuse(format('select public.ia_chantier_geste(%L, %L)', :'ch', 'valider'), 'rien à valider avant le travail');
select test.refuse($$update public.ia_chantiers set refus = '[]'$$, 'le périmètre ne se contourne pas');
reset role;
select test.en_tant_que('lison');
select test.egal((select count(*) from public.ia_chantiers) + (select count(*) from public.ia_chantier_messages), 0::bigint, 'chantiers invisibles aux autres');
reset role;
select test.en_tant_que(null);
select public.ia_tour_prendre('jeton-tour', 'code') as c \gset
select test.egal(:'c'::jsonb ->> 'geste', 'travailler', 'la tour reçoit le chantier');
select test.egal(public.ia_tour_avancer('jeton-tour', :'ch', 'Lit README.md', 'gemini'), false, 'étape');
select public.ia_tour_rendre('jeton-tour', :'ch', 'pret', '{"texte":"Fait.","de":"ia","agent":"gemini","fichiers":[{"chemin":"apps/homy/x","etat":"A"}],"refus":[{"chemin":"apps/homy/x","raison":"hors"}],"diff":"+x"}');
reset role;
select test.egal((select count(*) from public.ia_passes where chantier_id = :'ch'), 0::bigint, 'le passe meurt avec le travail');
select test.en_tant_que('max', 'aal2');
select test.refuse(format('select public.ia_chantier_geste(%L, %L)', :'ch', 'valider'), 'hors périmètre : impossible à valider');
select public.ia_chantier_dire(:'ch', 'Retire ce fichier');
reset role;
select test.en_tant_que(null);
select public.ia_tour_prendre('jeton-tour', 'code') as c \gset
select test.egal(jsonb_array_length(:'c'::jsonb -> 'messages'), 3, 'toute la conversation suit');
select public.ia_tour_rendre('jeton-tour', :'ch', 'pause', '{"texte":"Plus de quota."}');
select test.egal(public.ia_tour_prendre('jeton-tour', 'code'), null::jsonb, 'en pause, il attend');
reset role;
update public.ia_chantiers set reprendre_le = now();
select test.en_tant_que(null);
select test.egal(public.ia_tour_prendre('jeton-tour', 'code') ->> 'geste', 'travailler', 'il reprend tout seul');
select public.ia_tour_rendre('jeton-tour', :'ch', 'pret', '{"texte":"Fait.","de":"ia","fichiers":[{"chemin":"apps/jeux/x","etat":"A"}],"refus":[],"diff":"+x"}');
reset role;
select test.en_tant_que('max', 'aal2');
select public.ia_chantier_geste(:'ch', 'valider');
reset role;
select test.en_tant_que(null);
select test.egal(public.ia_tour_prendre('jeton-tour', 'code') ->> 'geste', 'envoyer', 'validé : la tour envoie');
select test.refuse(format($$select public.ia_tour_rendre('jeton-tour', %L, 'envoye', '{"pr_url":"https://exemple.test/piege"}')$$, :'ch'), 'adresse de PR inventée');
select public.ia_tour_rendre('jeton-tour', :'ch', 'envoye', '{"pr_url":"https://github.com/Nido-LM/nido/pull/1"}');
reset role;
select test.en_tant_que('max', 'aal2');
select public.ia_chantier_ouvrir('jeux', 'Autre') as ch2 \gset
reset role;
update public.ia_chantiers set statut = 'pause', sur_la_tour = true, reprendre_le = now() + interval '30 minutes' where id = :'ch2';
select test.en_tant_que('max', 'aal2');
select public.ia_chantier_geste(:'ch2', 'jeter');
reset role;
select test.en_tant_que(null);
select test.egal(public.ia_tour_prendre('jeton-tour', 'code') ->> 'geste', 'effacer', 'jeté pendant une pause : effacé sans attendre');
select public.ia_tour_rendre('jeton-tour', :'ch2', 'efface', '{}');
reset role;
select test.en_tant_que('max', 'aal2');
select public.ia_chantier_geste(:'ch', 'jeter');
reset role;
select test.en_tant_que(null);
select test.egal(public.ia_tour_prendre('jeton-tour', 'code') ->> 'geste', 'effacer', 'jeté : la tour efface');
select public.ia_tour_rendre('jeton-tour', :'ch', 'efface', '{}');
reset role;
select test.egal((select count(*) from public.ia_chantiers) + (select count(*) from public.ia_chantier_messages), 0::bigint, 'plus aucune trace');
-- Remis comme avant pour les autres tests.
update public.serveur_tour set jeton_hash = null, reliee_le = null;
update public.ia_tour set signe_le = null;
delete from public.ia_passes;
delete from auth.users where id = :'lison';
delete from test.personnes where nom = 'lison';

-- Supabase refuse un UPDATE ou un DELETE sans WHERE dans un appel venu de l'extérieur (safeupdate), PostgreSQL seul l'accepte :
-- on le vérifie donc dans le texte de toutes les fonctions de Nido.
select test.egal((select string_agg(distinct p.proname, ', ') from pg_proc p,
    regexp_matches(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\m(?:update\s+public\.\w+(?:\s+\w+)?\s+set|delete\s+from\s+public\.)[^;]*;', 'gi') m
  where p.pronamespace = 'public'::regnamespace and m[1] !~* '\mwhere\M'), null::text, 'aucune mise à jour sans condition');
\echo Tous les tests de Nido IA sur la tour sont passés.

-- Tests d'isolation : un utilisateur ne voit et ne modifie que ses propres données,
-- un anonyme ne voit rien, seul l'admin administre. Toute erreur arrête le script.
\set ON_ERROR_STOP on

-- 1. Lecture : alice ne voit que ses lignes, dans toutes les tables personnelles.
select test.en_tant_que('alice');
select test.egal((select count(*) from public.portail_profiles where user_id <> test.id('alice')), 0::bigint, 'profils des autres invisibles');
select test.egal((select count(*) from public.portail_profiles), 1::bigint, 'son propre profil visible');
select test.egal((select count(*) from public.portail_app_prefs where user_id <> test.id('alice')), 0::bigint, 'préférences d''applis des autres invisibles');
select test.egal((select count(*) from public.portail_suggestions where user_id <> test.id('alice')), 0::bigint, 'suggestions des autres invisibles');
select test.egal((select count(*) from public.portail_api_keys where user_id <> test.id('alice')), 0::bigint, 'clés API des autres invisibles');
select test.egal((select count(*) from public.portail_sessions where user_id <> test.id('alice')), 0::bigint, 'connexions (et IP) des autres invisibles');
select test.egal((select count(*) from public.portail_app_usage where user_id <> test.id('alice')), 0::bigint, 'usage des applis des autres invisible');
select test.egal((select count(*) from diay.projects where user_id <> test.id('alice')), 0::bigint, 'projets dIAy des autres invisibles');
select test.egal((select count(*) from diay.workshops where user_id <> test.id('alice')), 0::bigint, 'ateliers dIAy des autres invisibles');
select test.egal((select count(*) from public.autodiag_docs where user_id <> test.id('alice')), 0::bigint, 'garage Auto dIAg des autres invisible');
select test.egal((select count(*) from public.parley_games where user_id <> test.id('alice')), 0::bigint, 'parties Parley des autres invisibles');
select test.egal((select count(*) from public.parley_lexicon where user_id <> test.id('alice')), 0::bigint, 'lexique Parley des autres invisible');
select test.egal((select count(*) from public.parley_skill_progress where user_id <> test.id('alice')), 0::bigint, 'progression Parley des autres invisible');
select test.egal((select count(*) from public.parley_placement_tests where user_id <> test.id('alice')), 0::bigint, 'tests de niveau Parley des autres invisibles');
select test.egal((select count(*) from public.parley_profiles where id <> test.id('alice')), 0::bigint, 'profils Parley des autres invisibles hors groupe');
select test.egal((select count(*) from public.portail_admins), 0::bigint, 'liste des admins invisible');
select test.egal((select count(*) from public.portail_bans), 0::bigint, 'bannissements invisibles');
select test.egal((select count(*) from public.portail_admin_journal), 0::bigint, 'journal admin invisible');
select test.refuse('select * from vault.decrypted_secrets', 'coffre (Vault) inaccessible');

-- 2. Clés API : sa clé seulement, et jamais celle d'un autre par la fonction réservée au serveur.
select test.refuse($$select public.portail_get_api_key('gemini')$$, 'sa propre clé illisible depuis le navigateur (S3)');
select test.egal((select apercu from public.portail_api_keys where fournisseur = 'gemini'), 'lice', 'aperçu de sa clé (4 derniers caractères)');
select test.refuse($$select public.portail_get_api_key_for('00000000-0000-0000-0000-00000000000b', 'gemini')$$, 'clé de bob via la fonction serveur');

-- 3. Modification par identifiant (IDOR) : aucune ligne de bob ne bouge.
select test.egal(test.lignes($$update public.portail_profiles set prenom = 'pirate' where user_id = test.id('bob')$$), 0, 'modifier le profil de bob');
select test.egal(test.lignes($$delete from diay.projects where user_id = test.id('bob')$$), 0, 'supprimer les projets de bob');
select test.egal(test.lignes($$update public.autodiag_docs set data = '{}' where user_id = test.id('bob')$$), 0, 'modifier le garage de bob');
select test.egal(test.lignes($$delete from public.parley_lexicon where user_id = test.id('bob')$$), 0, 'supprimer le lexique de bob');
select test.egal(test.lignes($$update public.parley_profiles set xp = 0 where id = test.id('bob')$$), 0, 'modifier l''XP de bob');
select test.refuse($$insert into diay.projects (id, user_id, data, updated_at) values ('intrus', test.id('bob'), '{}', now())$$, 'créer un projet au nom de bob');
select test.refuse($$insert into public.portail_profiles (user_id) values (test.id('bob'))$$, 'créer un profil au nom de bob');
select test.refuse($$update public.portail_profiles set user_id = test.id('bob') where user_id = test.id('alice')$$, 'se donner l''identifiant de bob');
select test.refuse($$insert into public.portail_admins (user_id) values (test.id('alice'))$$, 'se déclarer admin');
select test.refuse($$insert into public.portail_bans (user_id) values (test.id('bob'))$$, 'bannir quelqu''un sans être admin');
select test.egal(test.lignes($$update public.portail_suggestions set lu_at = now() where user_id = test.id('bob')$$), 0, 'marquer lus les messages de bob');

-- 4. Usurpation : une suggestion porte toujours le vrai nom de son auteur.
insert into public.portail_suggestions (user_id, message, auteur_nom, auteur_email) values (test.id('bob'), 'faux message', 'Bob', 'bob@exemple.test');
select test.egal((select user_id from public.portail_suggestions where message = 'faux message'), test.id('alice'), 'auteur forcé à alice');
select test.egal((select auteur_email from public.portail_suggestions where message = 'faux message'), 'alice@exemple.test', 'e-mail d''auteur forcé');

-- 5. Présence : impossible de reprendre la connexion de bob en devinant son identifiant.
select public.portail_heartbeat((select id from public.portail_sessions where user_id = test.id('bob')), 'menuiserie');
reset role;
select test.egal((select app_courante from public.portail_sessions where user_id = test.id('bob')), null::text, 'connexion de bob intacte');
select test.en_tant_que('alice');

-- 6. Fonctions d'administration refusées à un utilisateur.
select test.refuse('select public.portail_admin_users()', 'liste des utilisateurs');
select test.refuse('select public.portail_admin_overview(30)', 'vue d''ensemble admin');
select test.refuse($$select public.portail_admin_user(test.id('bob'))$$, 'détail d''un utilisateur');
select test.refuse($$select public.portail_admin_action(test.id('bob'), 'bannir', '{}')$$, 'bannir bob');
select test.refuse($$select public.portail_admin_action(test.id('alice'), 'promouvoir', '{}')$$, 'se promouvoir admin');
select test.refuse($$select public.portail_admin_ban_ip('1.2.3.4')$$, 'bannir une IP');
select test.refuse($$select public.portail_admin_annonce('t', 'm')$$, 'publier une annonce');
select test.refuse('select public.portail_admin_bans()', 'liste des bannissements');
select test.refuse('select public.portail_suggestion_auteur()', 'appeler un déclencheur par l''API');
select test.egal(public.portail_is_admin(), false, 'alice n''est pas admin');
reset role;

-- 7. Anonyme (non connecté) : rien de personnel.
select test.en_tant_que(null);
select test.egal((select count(*) from public.portail_profiles), 0::bigint, 'profils pour un anonyme');
select test.egal((select count(*) from public.portail_sessions), 0::bigint, 'connexions pour un anonyme');
select test.refuse($$select public.portail_get_api_key('gemini')$$, 'clé API pour un anonyme');
select test.refuse('select public.portail_admin_users()', 'admin pour un anonyme');
select test.refuse('select count(*) from diay.projects', 'projets dIAy pour un anonyme');
select test.egal((select count(*) from public.parley_profiles), 0::bigint, 'profils Parley pour un anonyme');
select test.egal((select count(*) from public.portail_apps), 0::bigint, 'catalogue pour un anonyme');
reset role;

-- 8. Admin sans double authentification : refusé, même avec le bon mot de passe.
select test.en_tant_que('max', 'ferme');
select test.egal(public.portail_is_admin(), false, 'admin sans code : pas admin');
select test.egal(public.portail_admin_statut(), '{"ok": false, "membre": true}'::jsonb, 'admin sans code : statut membre non validé');
select test.refuse('select public.portail_admin_users()', 'admin sans code : liste des utilisateurs');
select test.egal((select count(*) from public.portail_sessions where user_id <> test.id('max')), 0::bigint, 'admin sans code : connexions des autres invisibles');
select test.egal((select count(*) from public.portail_suggestions where user_id <> test.id('max')), 0::bigint, 'admin sans code : messages des autres invisibles');
reset role;
select test.en_tant_que('alice', 'aal2');
select test.egal(public.portail_admin_statut(), '{"ok": false, "membre": false}'::jsonb, 'utilisateur avec code : toujours pas admin');
reset role;

-- 9. Admin avec double authentification : il administre, la révocation s'applique tout de suite.
select test.en_tant_que('max', 'aal2');
select test.egal(public.portail_is_admin(), true, 'max est admin');
select test.egal(jsonb_array_length(public.portail_admin_users()), 3, 'l''admin voit les 3 comptes');
select test.egal((select count(*) from public.portail_suggestions), 4::bigint, 'l''admin voit tous les messages (dont le faux d''alice)');
select public.portail_admin_action(test.id('bob'), 'bloquer_app', '{"app_id": "anglais"}');
select test.refuse($$select public.portail_admin_action(test.id('max'), 'bannir', '{}')$$, 'l''admin ne peut pas se bannir');
reset role;
select test.en_tant_que('bob');
select test.egal((select count(*) from public.portail_apps where id = 'anglais'), 0::bigint, 'appli révoquée invisible pour bob');
select test.egal((select count(*) from public.portail_apps where id = 'mecanique'), 1::bigint, 'les autres applis restent visibles');
reset role;
select test.en_tant_que('max', 'aal2');
select public.portail_admin_action(test.id('bob'), 'bannir', '{"motif": "test"}');
reset role;
select test.egal((select banned_until from auth.users where id = test.id('bob')), 'infinity'::timestamptz, 'bannissement appliqué au compte');
select test.egal((select count(*) from public.portail_admin_journal where action = 'bannir'), 1::bigint, 'bannissement journalisé');
select test.en_tant_que('bob');
select test.egal((public.portail_statut()->>'banni')::boolean, true, 'bob se sait banni');
reset role;

\echo 'Tous les tests d''isolation sont passés.'

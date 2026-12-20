-- Tests Nido Core : groupes, invitations, partages, révocation, export, suppression de compte.
-- Lancé après isolation.sql (alice, bob, max et leurs données existent).
\set ON_ERROR_STOP on

-- 1. Alice crée un groupe et invite Bob.
select test.en_tant_que('alice');
select public.core_creer_groupe('Nous deux', 'couple') as g \gset
select public.core_inviter(:'g', 'BOB@exemple.test') as inv \gset
select test.egal((select count(*) from public.core_membres where groupe_id = :'g'), 1::bigint, 'alice seule membre avant acceptation');
select test.refuse(format($$select public.core_repondre_invitation(%L, true)$$, :'inv'), 'alice ne peut pas accepter à la place de bob');
select test.refuse($$insert into public.core_membres (groupe_id, user_id) values ((select id from public.core_groupes limit 1), test.id('max'))$$, 'ajouter un membre sans invitation');
reset role;

-- 2. Max (hors du groupe) ne voit rien du groupe et ne peut rien y faire.
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.core_groupes where id = :'g'), 0::bigint, 'groupe invisible pour un non-membre (même admin)');
select test.egal((select count(*) from public.core_invitations where groupe_id = :'g'), 0::bigint, 'invitation invisible pour un tiers');
select test.egal((select count(*) from public.core_membres_du_groupe(:'g')), 0::bigint, 'membres invisibles pour un non-membre');
select test.refuse(format($$select public.core_inviter(%L, 'max@exemple.test')$$, :'g'), 'un non-membre ne peut pas s''inviter');
select test.refuse(format($$select public.core_repondre_invitation(%L, true)$$, :'inv'), 'un tiers ne peut pas accepter l''invitation de bob');
reset role;

-- 3. Bob voit l'invitation, l'accepte, voit le groupe et le prénom d'alice (pas son e-mail).
select test.en_tant_que('bob');
select test.egal((select count(*) from public.core_invitations where id = :'inv'), 1::bigint, 'bob voit son invitation');
select public.core_repondre_invitation(:'inv', true);
select test.egal((select count(*) from public.core_groupes where id = :'g'), 1::bigint, 'bob voit le groupe');
select test.egal((select string_agg(nom, ',' order by nom) from public.core_membres_du_groupe(:'g')), 'Alice,Bob', 'prénoms des membres visibles');
select test.refuse(format($$select public.core_inviter(%L, 'max@exemple.test')$$, :'g'), 'un simple membre ne peut pas inviter');
select test.refuse(format($$select public.core_retirer_membre(%L, test.id('alice'))$$, :'g'), 'un membre ne peut pas retirer la propriétaire');
select test.refuse(format($$select public.core_supprimer_groupe(%L)$$, :'g'), 'un membre ne peut pas supprimer le groupe');
-- Être dans le groupe ne partage rien : les projets d'alice restent invisibles.
select test.egal((select count(*) from diay.projects where user_id = test.id('alice')), 0::bigint, 'appartenir au groupe ne partage rien');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('alice')), false, 'aucun droit avant partage');
select test.egal((select count(*) from public.parley_profiles where id = test.id('alice')), 1::bigint, 'Parley : bob voit le profil d''alice (même groupe)');
select test.egal((select count(*) from public.parley_profiles where id = test.id('max')), 0::bigint, 'Parley : pas celui de max (hors groupe)');
reset role;

-- 4. Alice partage UN projet avec le groupe, en lecture.
-- (Deux personnes peuvent avoir un projet au même identifiant : la clé est user_id + id.)
insert into diay.projects (id, user_id, data, updated_at) select 'commun', id, '{}', now() from test.personnes where nom in ('alice', 'bob');
select test.en_tant_que('alice');
select test.egal(public.core_partager('diay_projet', 'commun', :'g'::uuid) is not null, true, 'partager un projet dont l''identifiant existe aussi chez bob');
select public.core_partager('diay_projet', 'projet-alice', :'g'::uuid, null, 'lecture') as p \gset
reset role;
select test.en_tant_que('bob');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('alice')), true, 'bob peut lire le projet partagé');
select test.egal((select count(*) from diay.projects where user_id = test.id('alice')), 2::bigint, 'dIAy : bob voit les 2 projets partagés, pas les autres');
select test.egal(test.lignes($$update diay.projects set data = '{"pirate":true}' where user_id = test.id('alice')$$), 0, 'dIAy : bob ne peut pas modifier un projet partagé');
select test.egal(test.lignes($$delete from diay.projects where user_id = test.id('alice')$$), 0, 'dIAy : bob ne peut pas supprimer un projet partagé');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('alice'), 'ecriture'), false, 'bob ne peut pas le modifier');
select test.egal(public.core_peut('diay_projet', 'autre-projet', test.id('alice')), false, 'les autres projets d''alice restent fermés');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('max')), false, 'changer le propriétaire indiqué ne donne rien');
select test.refuse(format($$select public.core_revoquer_partage(%L)$$, :'p'), 'bob ne peut pas révoquer le partage d''alice');
select test.refuse($$select public.core_partager('diay_projet', 'projet-alice', (select id from public.core_groupes limit 1), null, 'ecriture')$$, 'bob ne peut pas s''octroyer l''écriture sur le partage d''alice');
select test.refuse($$select public.core_partager('diay_projet', 'x', null, test.id('max'))$$, 'partager avec quelqu''un hors de ses groupes');
select test.refuse($$select public.core_partager('diay_projet', 'projet-alice', (select id from public.core_groupes limit 1), null, 'lecture')$$, 'bob ne peut pas partager le projet d''alice');
select test.refuse($$select public.core_partager('diay_projet', 'projet-alice', null, test.id('alice'))$$, 'bob ne peut pas créer de partage sur le projet d''alice, même vers elle');
select test.refuse($$select public.core_partager('type_inconnu', 'x', (select id from public.core_groupes limit 1))$$, 'type de ressource non déclaré refusé');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('alice')), false, 'max (hors groupe) ne peut pas lire');
select test.egal((select count(*) from public.core_partages), 0::bigint, 'partages invisibles pour un tiers');
reset role;

-- 5. Révocation : le droit disparaît tout de suite.
select test.en_tant_que('alice');
select public.core_revoquer_partage(:'p');
reset role;
select test.en_tant_que('bob');
select test.egal(public.core_peut('diay_projet', 'projet-alice', test.id('alice')), false, 'plus de lecture après révocation');
select test.egal((select count(*) from diay.projects where user_id = test.id('alice') and id = 'projet-alice'), 0::bigint, 'dIAy : projet invisible après révocation');
reset role;

-- 6. Retrait d'un membre : il perd le groupe et ce qu'il y avait partagé.
select test.en_tant_que('bob');
select public.core_partager('diay_projet', 'projet-bob', :'g'::uuid) as pb \gset
reset role;
select test.en_tant_que('alice');
select test.egal(public.core_peut('diay_projet', 'projet-bob', test.id('bob')), true, 'alice lit le projet partagé par bob');
select public.core_retirer_membre(:'g', test.id('bob'));
select test.egal(public.core_peut('diay_projet', 'projet-bob', test.id('bob')), false, 'partage de bob retiré avec lui');
reset role;
select test.en_tant_que('bob');
select test.egal((select count(*) from public.core_groupes where id = :'g'), 0::bigint, 'bob ne voit plus le groupe');
reset role;

-- 7. Journal : chacun voit seulement le sien.
select test.en_tant_que('alice');
select test.egal((select count(*) from public.core_journal where user_id <> test.id('alice')), 0::bigint, 'journal des autres invisible');
select test.egal((select count(*) > 3 from public.core_journal), true, 'actions d''alice journalisées');
select test.refuse($$select public.core_journaliser('faux')$$, 'écrire directement dans le journal');

-- 8. Export : toutes mes données, aucune de celles des autres, jamais de secret.
select public.core_exporter_mes_donnees() as ex \gset
select test.egal((:'ex'::jsonb) -> 'compte' ->> 'email', 'alice@exemple.test', 'export : le compte');
select test.egal(jsonb_array_length((:'ex'::jsonb) -> 'diay.projects'), 2, 'export : ses projets dIAy');
select test.egal((:'ex'::jsonb)::text like '%bob%', false, 'export : rien de bob');
select test.egal((:'ex'::jsonb)::text like '%cle-secrete%' or (:'ex'::jsonb)::text like '%secret_id%', false, 'export : aucune clé ni référence au coffre');
reset role;

-- 9. Suppression de compte.
select test.en_tant_que('alice');
select test.refuse($$select public.core_supprimer_mon_compte('oui')$$, 'confirmation exigée');
reset role;
select test.en_tant_que('max', 'aal2');
select test.refuse($$select public.core_supprimer_mon_compte('SUPPRIMER')$$, 'le seul admin ne peut pas supprimer son compte');
reset role;
select test.en_tant_que('bob');
select public.core_supprimer_mon_compte('SUPPRIMER');
reset role;
select test.egal((select count(*) from auth.users where id = test.id('bob')), 0::bigint, 'compte de bob supprimé');
select test.egal((select count(*) from diay.projects where user_id = test.id('bob')), 0::bigint, 'données de bob supprimées');
select test.egal((select count(*) from vault.secrets where name like '%' || test.id('bob') || '%'), 0::bigint, 'clé API de bob effacée du coffre');
select test.egal((select count(*) from diay.projects where user_id = test.id('alice')), 2::bigint, 'données d''alice intactes');

\echo 'Tous les tests Nido Core sont passés.'

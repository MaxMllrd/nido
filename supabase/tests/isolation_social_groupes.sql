-- Tests des discussions de groupe : seuls les membres lisent et écrivent, quitter le groupe coupe l'accès,
-- les non-lus, l'effacement (le sien, ou tout pour qui gère le groupe), le blocage.
-- Trois comptes neufs : zoé et yann (dans le groupe), xena (dehors).
\set ON_ERROR_STOP on
insert into test.personnes values ('zoe', '00000000-0000-0000-0000-000000000071'), ('yann', '00000000-0000-0000-0000-000000000072'),
  ('xena', '00000000-0000-0000-0000-000000000073');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom in ('zoe', 'yann', 'xena');
insert into public.portail_profiles (user_id, prenom) select id, initcap(nom) from test.personnes where nom in ('zoe', 'yann', 'xena');

select test.en_tant_que('zoe');
select public.core_creer_groupe('Les motards', 'motards') as g \gset
reset role;
insert into public.core_membres (groupe_id, user_id) values (:'g', test.id('yann'));

-- 1. Zoe écrit ; yann lit, xena non.
select test.en_tant_que('zoe');
select public.social_groupe_envoyer(:'g', '  On roule dimanche ?  ') as m1 \gset
select test.refuse(format($$select public.social_groupe_envoyer(%L, '   ')$$, :'g'), 'message vide refusé');
select test.refuse(format($$select public.social_groupe_envoyer(%L, repeat('a', 2001))$$, :'g'), 'message trop long refusé');
select test.refuse(format($$insert into public.social_messages_groupe (groupe_id, user_id, texte) values (%L, %L, 'x')$$, :'g', test.id('zoe')), 'écriture directe interdite');
select test.egal((select non_lus from public.social_mes_discussions_groupe() where groupe_id = :'g'), 0, 'ses propres messages ne sont pas des non-lus');
select test.egal((select auteur from public.social_mes_discussions_groupe() where groupe_id = :'g'), 'Toi', 'aperçu : « Toi » pour son propre message');
reset role;

select test.en_tant_que('yann');
select test.egal((select texte from public.social_messages_groupe where id = :'m1'), 'On roule dimanche ?', 'yann lit le message (espaces retirés)');
select test.egal((select non_lus from public.social_mes_discussions_groupe() where groupe_id = :'g'), 1, 'un non-lu pour yann');
select test.egal((select auteur from public.social_mes_discussions_groupe() where groupe_id = :'g'), 'Zoe', 'aperçu avec le prénom de l''auteur');
select test.egal((select membres from public.social_mes_discussions_groupe() where groupe_id = :'g'), 2, 'deux membres');
select test.egal((select nom from public.social_groupe_messages(:'g') where id = :'m1'), 'Zoe', 'messages avec le prénom');
select public.social_groupe_marquer_lu(:'g');
select test.egal((select non_lus from public.social_mes_discussions_groupe() where groupe_id = :'g'), 0, 'marqué lu');
select test.refuse(format($$select public.social_groupe_effacer(%s)$$, :'m1'), 'yann ne peut pas effacer le message de zoé');
select test.egal(test.lignes(format($$update public.social_messages_groupe set texte = 'modifié' where id = %s$$, :'m1')), 0, 'modifier un message directement');
select public.social_groupe_envoyer(:'g', 'Grave, 9h au rond-point') as m2 \gset
reset role;

select test.en_tant_que('xena');
select test.egal((select count(*) from public.social_messages_groupe), 0::bigint, 'xena ne voit aucun message du groupe');
select test.egal((select count(*) from public.social_mes_discussions_groupe()), 0::bigint, 'xena n''a aucune discussion de groupe');
select test.refuse(format($$select public.social_groupe_envoyer(%L, 'coucou')$$, :'g'), 'xena ne peut pas écrire dans le groupe');
select test.refuse(format($$select * from public.social_groupe_messages(%L)$$, :'g'), 'xena ne peut pas lire la discussion');
select test.refuse(format($$select public.social_groupe_marquer_lu(%L)$$, :'g'), 'xena ne peut pas marquer lu');
select test.refuse(format($$select public.social_groupe_effacer(%s)$$, :'m1'), 'xena ne peut rien effacer');
reset role;

select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.social_messages_groupe where groupe_id = :'g'), 0::bigint, 'même l''admin ne lit pas les discussions');
reset role;

-- 2. Blocage : zoé bloque yann, elle ne voit plus ses messages.
select test.en_tant_que('zoe');
select test.egal((select non_lus from public.social_mes_discussions_groupe() where groupe_id = :'g'), 1, 'zoé a le message de yann en non-lu');
select public.social_bloquer(test.id('yann'));
select test.egal((select count(*) from public.social_messages_groupe where id = :'m2'), 0::bigint, 'message d''une personne bloquée caché');
select test.egal((select count(*) from public.social_groupe_messages(:'g') where id = :'m2'), 0::bigint, 'caché aussi dans la liste');
select test.egal((select non_lus from public.social_mes_discussions_groupe() where groupe_id = :'g'), 0, 'et pas compté en non-lu');
select public.social_debloquer(test.id('yann'));
-- Zoe gère le groupe : elle peut effacer le message de yann.
select public.social_groupe_effacer(:'m2');
select test.egal((select count(*) from public.social_messages_groupe where id = :'m2'), 0::bigint, 'la propriétaire du groupe efface un message');
reset role;

-- 3. Hugo est retiré du groupe : plus d'accès.
delete from public.core_membres where groupe_id = :'g' and user_id = test.id('yann');
select test.en_tant_que('yann');
select test.egal((select count(*) from public.social_messages_groupe), 0::bigint, 'retiré du groupe : plus rien de lisible');
select test.refuse(format($$select public.social_groupe_envoyer(%L, 'encore là ?')$$, :'g'), 'retiré du groupe : plus d''écriture');
reset role;

-- 4. Suppression du groupe : la discussion part avec lui.
select test.en_tant_que('zoe');
select public.core_supprimer_groupe(:'g');
reset role;
select test.egal((select count(*) from public.social_messages_groupe where groupe_id = :'g'), 0::bigint, 'groupe supprimé : discussion effacée');
select test.egal((select count(*) from public.social_groupe_lu where groupe_id = :'g'), 0::bigint, 'et les lectures aussi');
\echo 'Tous les tests des discussions de groupe sont passés.'

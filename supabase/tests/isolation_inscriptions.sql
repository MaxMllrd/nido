-- Tests des modes d'inscription : ouvert, validation par l'admin, fermé, adresses autorisées.
-- Les comptes sont créés comme le fait Supabase Auth (insertion dans auth.users).
\set ON_ERROR_STOP on
insert into test.personnes values
  ('i_ines', '00000000-0000-0000-0000-000000000061'), ('i_jade', '00000000-0000-0000-0000-000000000062'),
  ('i_kim', '00000000-0000-0000-0000-000000000063'), ('i_lou', '00000000-0000-0000-0000-000000000064'),
  ('i_noe', '00000000-0000-0000-0000-000000000065');

select md5(string_agg(id::text || coalesce(banned_until::text, '-'), ',' order by id)) as avant from auth.users \gset
-- 0. Par défaut : ouvert, et les comptes existants n'ont pas de demande.
select test.egal(public.portail_inscription_mode(), 'ouvert', 'mode par défaut : ouvert');
select test.egal((select count(*) from public.portail_inscriptions where user_id = test.id('alice')), 0::bigint, 'compte existant : aucune demande créée');
select test.en_tant_que(null);
select test.egal(public.portail_inscription_mode(), 'ouvert', 'un visiteur lit le mode');
select test.refuse($$select public.portail_admin_inscription_mode('ferme')$$, 'un visiteur ne change pas le mode');
reset role;
select test.en_tant_que('alice');
select test.refuse($$select public.portail_admin_inscription_mode('ferme')$$, 'un utilisateur ne change pas le mode');
select test.refuse($$select public.portail_admin_inscriptions()$$, 'un utilisateur ne voit pas les demandes');
select test.egal((select count(*) from public.portail_inscriptions), 0::bigint, 'table des demandes illisible pour un utilisateur');
select test.egal(test.lignes($$update public.portail_inscription_reglage set mode = 'ferme'$$), 0, 'écriture directe du réglage sans effet');
reset role;
select test.en_tant_que('max', 'ferme');
select test.refuse($$select public.portail_admin_inscription_mode('ferme')$$, 'admin sans double auth : refusé');
reset role;

insert into auth.users (id, email) values (test.id('i_ines'), 'i_ines@exemple.test');
select test.egal((select banned_until from auth.users where id = test.id('i_ines')), null::timestamptz, 'mode ouvert : compte libre');
select test.egal((select statut from public.portail_inscriptions where user_id = test.id('i_ines')), 'directe', 'mode ouvert : inscription directe notée');

-- 1. Validation : le compte est créé mais bloqué.
select test.en_tant_que('max', 'aal2');
select public.portail_admin_inscription_mode('validation');
select test.refuse($$select public.portail_admin_inscription_mode('n importe quoi')$$, 'mode inconnu refusé');
reset role;
insert into auth.users (id, email) values (test.id('i_jade'), 'i_jade@exemple.test');
select test.egal((select banned_until from auth.users where id = test.id('i_jade')), 'infinity'::timestamptz, 'validation : compte bloqué à la création');
select test.egal((select statut from public.portail_inscriptions where user_id = test.id('i_jade')), 'en_attente', 'validation : demande en attente');
select test.en_tant_que('i_jade');
select test.egal(public.portail_statut() ->> 'inscription', 'en_attente', 'jade voit qu''elle attend la validation');
reset role;
select test.en_tant_que('alice');
select test.refuse(format($$select public.portail_admin_inscription_traiter(%L, 'valider')$$, test.id('i_jade')), 'un utilisateur ne valide pas');
reset role;

-- L'admin valide : compte débloqué, statut normal.
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from jsonb_array_elements(public.portail_admin_inscriptions() -> 'demandes') d where d ->> 'statut' = 'en_attente'), 1::bigint, 'l''admin voit une demande en attente');
select public.portail_admin_inscription_traiter(test.id('i_jade'), 'valider');
reset role;
select test.egal((select banned_until from auth.users where id = test.id('i_jade')), null::timestamptz, 'validée : compte débloqué');
select test.en_tant_que('i_jade');
select test.egal(public.portail_statut() ->> 'inscription', null::text, 'jade n''est plus en attente');
reset role;

-- Refus : reste bloqué, sessions fermées.
insert into auth.users (id, email) values (test.id('i_kim'), 'i_kim@exemple.test');
insert into auth.sessions (user_id) values (test.id('i_kim'));
select test.en_tant_que('max', 'aal2');
select public.portail_admin_inscription_traiter(test.id('i_kim'), 'refuser');
reset role;
select test.egal((select banned_until from auth.users where id = test.id('i_kim')), 'infinity'::timestamptz, 'refusée : compte toujours bloqué');
select test.egal((select count(*) from auth.sessions where user_id = test.id('i_kim')), 0::bigint, 'refusée : sessions fermées');
select test.en_tant_que('i_kim');
select test.egal(public.portail_statut() ->> 'inscription', 'refusee', 'kim voit le refus');
reset role;

-- 2. Fermé : création refusée, sauf adresse autorisée par l'admin.
select test.en_tant_que('max', 'aal2');
select public.portail_admin_inscription_mode('ferme');
select public.portail_admin_inscription_autoriser('  I_noe@Exemple.test ');
select test.refuse($$select public.portail_admin_inscription_autoriser('pas-une-adresse')$$, 'adresse invalide refusée');
reset role;
select test.refuse(format($$insert into auth.users (id, email) values (%L, 'i_lou@exemple.test')$$, test.id('i_lou')), 'fermé : création de compte refusée');
select test.egal((select count(*) from auth.users where id = test.id('i_lou')), 0::bigint, 'fermé : aucun compte créé');
insert into auth.users (id, email) values (test.id('i_noe'), 'i_noe@exemple.test');
select test.egal((select banned_until from auth.users where id = test.id('i_noe')), null::timestamptz, 'fermé : adresse autorisée acceptée sans blocage');
select test.egal((select md5(string_agg(id::text || coalesce(banned_until::text, '-'), ',' order by id)) from auth.users
                  where id not in (select id from test.personnes where nom in ('i_ines', 'i_jade', 'i_kim', 'i_lou', 'i_noe'))), :'avant', 'comptes existants intacts');
select test.egal((select count(*) from public.portail_admin_journal where action like 'inscription%'), 5::bigint, 'actions de l''admin au journal');

-- Remise en mode ouvert pour les tests suivants.
update public.portail_inscription_reglage set mode = 'ouvert';
select 'Inscriptions : tests passés' as fin;

-- Invite de commande de la tour : admin + code à 6 chiffres neuf, une seule connexion, fermetures automatiques.
\set ON_ERROR_STOP on
insert into test.personnes values ('t_ana', '00000000-0000-0000-0000-00005e17e011');
insert into auth.users (id, email) select id, nom || '@exemple.test' from test.personnes where nom = 't_ana';
-- Une connexion précise, avec un code vérifié il y a p_age secondes (null : jamais).
create function test.connexion(p_nom text, p_session text, p_age int, p_aal text default 'aal2') returns void language plpgsql as $$
begin
  perform test.en_tant_que(p_nom, p_aal);
  perform set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb || jsonb_build_object('session_id', p_session, 'amr',
    jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint))
    || case when p_age is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint - p_age)) end))::text, false);
end $$;
grant execute on function test.connexion to anon, authenticated;

select test.en_tant_que('max', 'aal2');
select public.serveur_code() as code \gset
reset role;
select test.en_tant_que(null);
select public.serveur_relier(:'code') as jeton \gset
select public.serveur_battement(:'jeton', 'b1', now(), '{"version":"1.0"}');
reset role;

-- 1. Qui peut ouvrir.
select test.connexion('t_ana', 'A', 5);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'pas admin : refusé, même avec un code');
reset role;
insert into public.serveur_acces (user_id) values (test.id('t_ana'));
select test.connexion('t_ana', 'A', 5);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'accès simple : pas de terminal');
select test.refuse('select * from public.serveur_terminal_flux', 'flux illisible directement');
select test.refuse('select * from public.serveur_terminal', 'terminaux illisibles directement');
select test.refuse($$select public.serveur_terminal_prendre('x')$$, 'un compte ne se fait pas passer pour la tour');
reset role;
select test.connexion('max', 'M', 5, 'aal1');
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'admin sans double auth : refusé');
reset role;
select test.connexion('max', 'M', null);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'sans code : refusé');
reset role;
select test.connexion('max', 'M', 600);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'code saisi il y a 10 minutes : refusé');
reset role;
select test.connexion('max', 'M', 5);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'programme de la tour trop ancien : refusé');
reset role;
select test.en_tant_que(null);
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'un visiteur n''ouvre rien');
select test.refuse($$select public.serveur_terminal_attendu('faux')$$, 'faux jeton refusé');
select test.refuse($$select public.serveur_terminal_prendre('faux')$$, 'faux jeton : pas de terminal');
select public.serveur_battement(:'jeton', 'b1', now(), '{"version":"1.1","terminal":true}');
select test.egal(public.serveur_terminal_attendu(:'jeton'), false, 'rien d''attendu');
reset role;

-- 2. Ouverture, frappe, réponse.
select test.connexion('max', 'M', 5);
select public.serveur_terminal_ouvrir(24, 80) as term \gset
select test.refuse('select public.serveur_terminal_ouvrir(24, 80)', 'le même code n''ouvre pas deux terminaux');
select public.serveur_terminal_ecrire(:'term', 1, 'bHMK', 30, 100);
select public.serveur_terminal_ecrire(:'term', 1, 'bHMK', 30, 100);
reset role;
select test.connexion('max', 'AUTRE', 5);
select test.refuse(format('select public.serveur_terminal_lire(%L, 0)', :'term'), 'autre connexion du même compte : rien');
select test.refuse(format('select public.serveur_terminal_ecrire(%L, 2, %L, 24, 80)', :'term', 'aWQK'), 'autre connexion : n''écrit pas');
reset role;
select test.connexion('t_ana', 'M', 5);
select test.refuse(format('select public.serveur_terminal_lire(%L, 0)', :'term'), 'autre compte : rien');
reset role;
select test.en_tant_que(null);
select test.refuse(format('select public.serveur_terminal_tour_lire(%L, %L, 0)', 'faux', :'term'), 'faux jeton : ne lit pas les frappes');
select test.refuse(format('select public.serveur_terminal_tour_ecrire(%L, %L, 1, %L)', 'faux', :'term', 'eA=='), 'faux jeton : n''affiche rien');
select test.egal(public.serveur_terminal_attendu(:'jeton'), true, 'la tour voit la demande');
select test.egal(public.serveur_terminal_prendre(:'jeton') ->> 'id', :'term', 'la tour prend le terminal');
select test.egal(public.serveur_terminal_prendre(:'jeton'), null::jsonb, 'une seule fois');
select public.serveur_terminal_tour_lire(:'jeton', :'term', 0) as l \gset
select test.egal(jsonb_array_length(:'l'::jsonb -> 'entree'), 1, 'une frappe répétée ne compte qu''une fois');
select test.egal(:'l'::jsonb ->> 'colonnes', '100', 'taille de l''écran transmise');
select public.serveur_terminal_tour_ecrire(:'jeton', :'term', 1, 'Zmlu');
select public.serveur_terminal_tour_lire(:'jeton', :'term', 1);
reset role;
select test.egal((select count(*) from public.serveur_terminal_flux where vers = 'tour'), 0::bigint, 'les frappes lues sont effacées');
select test.connexion('max', 'M', 300);
select test.egal(public.serveur_terminal_lire(:'term', 0) #>> '{sortie,0,d}', 'Zmlu', 'la réponse arrive');
reset role;

-- 3. Trop de sortie d'un coup : la tour attend au lieu d'inonder la base.
select test.en_tant_que(null);
select count(public.serveur_terminal_tour_ecrire(:'jeton', :'term', n, 'eA==')) from generate_series(2, 20) n;
select test.egal(public.serveur_terminal_tour_ecrire(:'jeton', :'term', 21, 'eA=='), false, 'sortie en trop : à renvoyer plus tard');
reset role;

-- 4. Fermetures.
update public.serveur_terminal set vu_le = now() - interval '6 minutes';
select test.en_tant_que(null);
select test.egal(public.serveur_terminal_tour_lire(:'jeton', :'term', 1) ->> 'ferme', 'true', 'page quittée : fermé');
reset role;
select test.connexion('max', 'M', 300);
select test.refuse(format('select public.serveur_terminal_ecrire(%L, 3, %L, 24, 80)', :'term', 'aWQK'), 'fermé : plus de frappe');
reset role;
select test.connexion('max', 'M', 3);
select public.serveur_terminal_ouvrir(24, 80) as term2 \gset
reset role;
select test.en_tant_que(null);
select public.serveur_terminal_prendre(:'jeton');
reset role;
update public.serveur_terminal set frappe_le = now() - interval '31 minutes' where id = :'term2';
select test.en_tant_que(null);
select test.egal(public.serveur_terminal_tour_lire(:'jeton', :'term2', 0) ->> 'ferme', 'true', 'rien de tapé depuis 30 minutes : fermé');
reset role;
select test.egal((select count(*) from public.serveur_evenements where type = 'terminal'), 2::bigint, 'chaque ouverture est notée');
select test.connexion('max', 'M', 1);
select public.serveur_terminal_ouvrir(24, 80) as term3 \gset
select public.serveur_terminal_fermer(:'term3');
select test.egal(public.serveur_terminal_lire(:'term3', 0) ->> 'raison', 'Fermé depuis Nido.', 'fermeture depuis Nido');
reset role;
update public.serveur_terminal set ouvert_le = now() - interval '6 hours' where id = :'term';
select test.en_tant_que(null);
select test.egal(public.serveur_terminal_attendu(:'jeton'), false, 'terminal refermé : la tour ne l''ouvre pas');
reset role;
select test.egal((select count(*) from public.serveur_terminal_flux where terminal = :'term'), 0::bigint, 'vieux terminal et son contenu effacés');
select test.en_tant_que('max', 'aal2');
select public.serveur_delier();
reset role;
delete from public.serveur_acces where user_id = test.id('t_ana');
drop function test.connexion;
select 'Terminal de la tour : tests passés' as fin;

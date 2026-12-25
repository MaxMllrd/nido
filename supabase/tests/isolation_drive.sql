-- Nido Drive : qui peut entrer, et ce que vaut un billet.
update public.serveur_tour set jeton_hash = public.serveur_hash('jeton-tour');
select test.en_tant_que(null);
select test.refuse($$select public.drive_declarer('faux', 'tour.exemple.ts.net', 'max')$$, 'tour inconnue : pas de déclaration');
select test.refuse($$select public.drive_declarer('jeton-tour', 'pirate.exemple.com', 'max')$$, 'adresse hors Tailscale refusée');
select public.drive_declarer('jeton-tour', 'tour.exemple.ts.net', 'max') as jeton \gset
select test.refuse($$select public.drive_vue()$$, 'anonyme : pas de vue');
select test.refuse($$select public.drive_billet()$$, 'anonyme : pas de billet');
reset role;
select test.egal((select actif from public.portail_apps where id = 'drive'), true, 'la vignette apparaît');

select test.en_tant_que('alice', 'aal2');
select test.egal(public.drive_vue() ->> 'adresse', null::text, 'sans compte : adresse cachée');
select test.refuse($$select public.drive_billet()$$, 'sans compte : pas de billet');
select test.refuse($$select * from public.drive_comptes$$, 'comptes illisibles');
select test.refuse($$select * from public.drive_tour$$, 'adresse illisible');
select test.refuse($$select public.nido_porte_passee()$$, 'fonction interne fermée');
reset role;

select test.en_tant_que('max');
select test.refuse($$select public.drive_billet()$$, 'sans double authentification : pas de billet');
reset role;
select test.en_tant_que('max', 'aal2');
select test.egal(public.drive_vue() ->> 'adresse', 'tour.exemple.ts.net', 'adresse donnée à qui a un compte');
select public.drive_billet() as billet \gset
select public.drive_billet() as vieux \gset
select test.refuse(format($$select public.drive_echanger(%L, %L)$$, 'jeton-tour', :'billet'), 'compte connecté : échange fermé');
reset role;
update public.drive_billets set cree_le = now() - interval '2 minutes' where code_hash = public.serveur_hash(:'vieux');
select test.en_tant_que(null);
select test.refuse(format($$select public.drive_echanger('jeton-tour', %L)$$, :'billet'), 'le jeton de l''onglet Serveur n''échange rien');
select test.egal(public.drive_echanger(:'jeton', :'billet'), 'max', 'billet échangé');
select test.egal(public.drive_echanger(:'jeton', :'billet'), null::text, 'un billet ne sert qu''une fois');
select test.egal(public.drive_echanger(:'jeton', :'vieux'), null::text, 'billet trop vieux refusé');
select public.drive_declarer('jeton-tour', 'tour.exemple.ts.net', 'max') as jeton2 \gset
select test.refuse(format($$select public.drive_echanger(%L, 'x')$$, :'jeton'), 'réinstallation : l''ancien jeton ne vaut plus rien');
reset role;
insert into public.portail_app_blocks (user_id, app_id) values (test.id('max'), 'drive');
select test.en_tant_que('max', 'aal2');
select test.refuse($$select public.drive_billet()$$, 'appli retirée par l''admin : pas de billet');
reset role;
update public.serveur_tour set jeton_hash = null;
select 'Drive : tests passés' as fin;

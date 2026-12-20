-- Tests du service documentaire : dépôt, cloisonnement des fichiers, partage, corbeille, suppression.
-- Lancé après isolation_core.sql (bob a supprimé son compte ; alice et max restent).
\set ON_ERROR_STOP on

-- Dépôt simulé : en vrai, Storage remplit metadata (taille, type) lui-même.
create function test.deposer(p_chemin text, p_taille bigint default 1000, p_mime text default 'application/pdf') returns void
  language sql as $$
  insert into storage.objects (bucket_id, name, owner, metadata)
  values ('documents', p_chemin, auth.uid(), jsonb_build_object('size', p_taille, 'mimetype', p_mime)) $$;
grant execute on function test.deposer(text, bigint, text) to authenticated, anon;
select test.id('alice') as alice, test.id('max') as max \gset

-- 1. Alice dépose et enregistre une facture.
select test.en_tant_que('alice');
select test.deposer(:'alice' || '/f1.pdf');
select test.refuse(format($$select test.deposer(%L)$$, :'max' || '/intrus.pdf'), 'déposer dans le dossier de quelqu''un d''autre');
select test.refuse($$select test.deposer('vrac.pdf')$$, 'déposer hors de tout dossier');
select public.core_document_ajouter(:'alice' || '/f1.pdf', 'Facture chaudière', 'home', 'Chauffage', array['facture', 'entretien']) as d \gset
select test.egal((select taille from public.core_documents where id = :'d'), 1000::bigint, 'taille lue côté serveur');
select test.refuse(format($$select public.core_document_ajouter(%L, 'Doublon')$$, :'alice' || '/f1.pdf'), 'un fichier ne peut pas servir à deux documents');
select test.refuse(format($$select public.core_document_ajouter(%L, 'Absent')$$, :'alice' || '/absent.pdf'), 'enregistrer un fichier jamais déposé');
select test.refuse($$insert into public.core_documents (proprietaire, titre, chemin, mime, taille) values (auth.uid(), 'x', 'x', 'x', 1)$$, 'écriture directe dans la table refusée');
select test.refuse($$select public.core_document_ajouter(auth.uid() || '/f1.pdf', 'x', 'perso', null, '{}', null, 'diay_projet', 'projet-max')$$, 'rattacher à la ressource de quelqu''un d''autre');
-- Quota : 150 Mo par personne.
select test.deposer(:'alice' || '/gros.bin', 200000000, 'application/octet-stream');
select test.refuse(format($$select public.core_document_ajouter(%L, 'Trop gros')$$, :'alice' || '/gros.bin'), 'quota de 150 Mo');
-- Recherche en français (pluriel, sans accent exact).
select test.egal((select count(*) from public.core_documents_chercher('factures')), 1::bigint, 'recherche : « factures » trouve « Facture »');
select test.egal((select count(*) from public.core_documents_chercher('chauffage', 'home')), 1::bigint, 'recherche par dossier et module');
select test.egal((select count(*) from public.core_documents_chercher('voiture')), 0::bigint, 'recherche sans résultat');
reset role;

-- 2. Max (admin, double authentification) ne voit ni la fiche ni le fichier d'alice.
select test.en_tant_que('max', 'aal2');
select test.egal((select count(*) from public.core_documents), 0::bigint, 'fiche invisible pour un autre utilisateur, même admin');
select test.egal((select count(*) from public.core_document_versions), 0::bigint, 'versions invisibles');
select test.egal((select count(*) from storage.objects where bucket_id = 'documents'), 0::bigint, 'fichiers d''alice illisibles');
select test.egal((select count(*) from public.core_documents_chercher('facture')), 0::bigint, 'la recherche ne montre rien d''alice');
select test.refuse(format($$select public.core_document_ajouter(%L, 'Vol')$$, :'alice' || '/f1.pdf'), 'enregistrer le fichier d''alice à son nom');
select test.refuse(format($$select public.core_document_modifier(%L, 'Pirate')$$, :'d'), 'renommer le document d''alice');
select test.refuse(format($$select public.core_document_corbeille(%L)$$, :'d'), 'mettre à la corbeille le document d''alice');
select test.egal(test.lignes(format($$delete from storage.objects where name = %L$$, :'alice' || '/f1.pdf')), 0, 'effacer le fichier d''alice');
reset role;
select test.en_tant_que(null);
select test.refuse($$select count(*) from storage.objects$$, 'anonyme : aucun fichier');
select test.refuse($$select count(*) from public.core_documents$$, 'anonyme : aucune fiche');
reset role;

-- 3. Alice partage CE document avec un groupe où est max, en lecture.
select test.en_tant_que('alice');
select public.core_creer_groupe('Maison', 'famille') as g \gset
select public.core_inviter(:'g', 'max@exemple.test') as inv \gset
select test.deposer(:'alice' || '/notice.pdf');
select public.core_document_ajouter(:'alice' || '/notice.pdf', 'Notice pompe à chaleur', 'home') as d2 \gset
reset role;
select test.en_tant_que('max');
select public.core_repondre_invitation(:'inv', true);
select test.egal((select count(*) from public.core_documents), 0::bigint, 'être dans le groupe ne montre aucun document');
reset role;
select test.en_tant_que('alice');
select public.core_partager('document', :'d', :'g'::uuid, null, 'lecture') as p \gset
reset role;
select test.en_tant_que('max');
select test.egal((select string_agg(titre, ',') from public.core_documents), 'Facture chaudière', 'max voit le seul document partagé');
select test.egal((select count(*) from storage.objects where bucket_id = 'documents'), 1::bigint, 'max peut télécharger ce seul fichier');
select test.egal((select name from storage.objects where bucket_id = 'documents'), :'alice' || '/f1.pdf', 'c''est bien le fichier partagé');
select test.refuse(format($$select public.core_document_modifier(%L, 'Renommé')$$, :'d'), 'lecture seule : pas de modification');
select test.refuse(format($$select public.core_partager('document', %L, %L::uuid)$$, :'d2', :'g'), 'max ne peut pas partager le document d''alice');
reset role;
select test.en_tant_que('alice');
select public.core_partager('document', :'d', :'g'::uuid, null, 'ecriture');
reset role;
select test.en_tant_que('max');
select public.core_document_modifier(:'d', null, null, array['facture', '2026']);
select test.egal((select tags from public.core_documents where id = :'d'), array['facture', '2026'], 'écriture : max classe le document');
select test.deposer(:'max' || '/v2.pdf');
select test.refuse(format($$select public.core_document_nouvelle_version(%L, %L)$$, :'d', :'max' || '/v2.pdf'), 'seule la propriétaire ajoute des versions');
reset role;

-- 4. Versions, corbeille, restauration.
select test.en_tant_que('alice');
select test.deposer(:'alice' || '/f1-v2.pdf', 2000);
select test.egal(public.core_document_nouvelle_version(:'d', :'alice' || '/f1-v2.pdf'), 2, 'nouvelle version');
select test.egal((select count(*) from public.core_document_versions where document_id = :'d'), 2::bigint, 'ancienne version gardée');
select test.egal(test.lignes(format($$delete from storage.objects where name = %L$$, :'alice' || '/f1.pdf')), 0, 'un fichier encore rattaché ne s''efface pas');
select public.core_document_corbeille(:'d');
reset role;
select test.en_tant_que('max');
select test.egal((select count(*) from public.core_documents), 0::bigint, 'document en corbeille : plus visible par le groupe');
select test.egal((select count(*) from storage.objects where bucket_id = 'documents' and name like :'alice' || '%'), 0::bigint, 'ses fichiers non plus');
reset role;
select test.en_tant_que('alice');
select test.egal((select count(*) from public.core_documents where supprime_le is not null), 1::bigint, 'alice le voit dans sa corbeille');
select test.refuse(format($$select public.core_partager('document', %L, %L::uuid)$$, :'d', :'g'), 'on ne partage pas un document en corbeille');
select public.core_document_corbeille(:'d', true);
reset role;
select test.en_tant_que('max');
select test.egal((select count(*) from public.core_documents), 1::bigint, 'restauré : de nouveau visible par le groupe');
reset role;

-- 5. Suppression définitive : seulement depuis la corbeille, renvoie les fichiers à effacer.
select test.en_tant_que('alice');
select test.refuse(format($$select public.core_document_supprimer(%L)$$, :'d'), 'suppression définitive hors corbeille refusée');
select public.core_document_corbeille(:'d');
select test.egal(cardinality(public.core_document_supprimer(:'d')), 2, 'les 2 versions sont à effacer');
select test.egal((select count(*) from public.core_partages where ressource_id = :'d'), 0::bigint, 'ses partages disparaissent');
select test.egal(test.lignes(format($$delete from storage.objects where name in (%L, %L)$$, :'alice' || '/f1.pdf', :'alice' || '/f1-v2.pdf')), 2, 'alice efface ensuite les fichiers');
select test.egal((select count(*) from public.core_journal where action like 'document%'), 7::bigint, 'journal : ajouts, version, corbeille, restauration, suppression');
reset role;

-- 6. Export et suppression du compte.
select test.en_tant_que('alice');
select public.core_supprimer_groupe(:'g');
select test.egal(public.core_exporter_mes_donnees() ? 'public.core_documents', true, 'export : fiches des documents incluses');
select test.refuse($$select public.core_supprimer_mon_compte('SUPPRIMER')$$, 'compte non supprimable tant qu''il reste des fichiers');
select test.refuse($$select public.core_documents_tout_effacer('oui')$$, 'tout effacer demande la confirmation');
select test.egal(cardinality(public.core_documents_tout_effacer('SUPPRIMER')), 2, 'tout effacer : notice + gros fichier orphelin');
select test.egal((select count(*) from public.core_documents), 0::bigint, 'plus aucune fiche');
select test.egal(test.lignes(format($$delete from storage.objects where name in (%L, %L)$$, :'alice' || '/notice.pdf', :'alice' || '/gros.bin')), 2, 'l''appli efface les fichiers renvoyés');
select public.core_supprimer_mon_compte('SUPPRIMER');
reset role;
select test.egal((select count(*) from auth.users where id = :'alice'), 0::bigint, 'compte d''alice supprimé une fois ses fichiers effacés');
select test.egal((select count(*) from storage.objects where bucket_id = 'documents' and owner = :'max'), 1::bigint, 'les fichiers de max sont intacts');

\echo 'Tous les tests du service documentaire sont passés.'

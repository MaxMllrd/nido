# Portail et Nido Core

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Porte blindée** (demande de Max, 25/12, après l'audit de sécurité) : mot de passe + clé de l'appareil (Face ID, Touch ID,
  Windows Hello) ou code frais en secours, nouvel appareil approuvé depuis un appareil déjà approuvé (premier appareil par
  l'admin), verrou après 5 min sans activité (réglable) et 30 s en arrière-plan, vérifié par la base (garde de l'API,
  règle restrictive sur les tables, fichiers de Documents) et par ia-relais, parley-ai et recettes-tiktok. Réglages ›
  Sécurité, Admin › Inscriptions. Pour la mise en ligne, dans l'ordre : 1) migration `20261225140000_porte_blindee` ;
  2) déployer la fonction `porte` (verify_jwt) et redéployer ia-relais, parley-ai, recettes-tiktok ; 3) fusion. Puis Max
  enregistre son iPhone (approuvé avec son code), et approuve le premier appareil de Léa dans Admin › Inscriptions.
  Hors périmètre : Homy (à voir avec Léa) et Banque.
- **Onglet Serveur** (demande de Max, 23/12) : état et commandes de la tour, vue complète pour l'admin, vue simple pour Léa,
  alerte si la tour s'allume sans demande (PR 68, migration `20261223214903_serveur` appliquée). Reste : lancer sur la tour la
  commande affichée par l'onglet, donner l'accès simple à Léa, essayer l'alerte. Mode d'emploi : `docs/serveur.md`.

## À faire

- **Serveur : allumer à distance** : acheter la prise Shelly Plug M Gen3, la régler dans l'onglet, déployer l'Edge Function
  `serveur-prise` et l'essayer pour de vrai (testée seulement avec une fausse prise).
- **Serveur : nouvelle base sur la tour** (choix de Max, 23/12) : usage à décider avec lui avant de coder.
- **Serveur : tour bloquée** : forcer la coupure du courant quand elle ne répond plus mais consomme encore (admin, avec avertissement).

- **Wizz façon MSN** (demande de Max, 23/12, mis de côté par Max le même soir) : bouton dans la discussion, écran de l'ami
  qui tremble, bourdonnement synthétisé ou son choisi sur l'appareil, un wizz toutes les 15 s au plus. Le code est prêt
  et gardé hors du dépôt (`portail/wizz-mis-de-cote.bundle` dans les fichiers du projet, commit `fa0f506`).

- **Réparer la publication des logiciels PC et Mac** (dIAy et Auto dIAg) : depuis le passage du dépôt dans l'organisation Nido-LM, l'étape « Publication de la version à jour » échoue à chaque fusion. Cause probable : la fonction `publier-logiciel` n'accepte que l'ancien nom `MaxMllrd/nido` ; y mettre `Nido-LM/nido` et la redéployer. Tant que ce n'est pas fait, les téléchargements du portail restent à l'ancienne version, et la branche `sauvegarde` n'est pas créée (elle attend que tous les contrôles soient verts).
- **Porte blindée, suite** : mettre les données de Homy derrière la porte (accord de Léa nécessaire) ; Banque sans 2e
  connexion (porte + coffre Face ID) ; la porte dans l'appli Mac (WKWebView sans Face ID : code en attendant) ; codes de
  secours imprimables pour un compte sans double auth.
- **Notifications appli fermée (Web Push)** : recevoir les messages et invitations même quand Nido est fermé (PC, Android,
  iPhone avec Nido sur l'écran d'accueil). Gratuit : clés VAPID, table des abonnements, Edge Function qui envoie, déclenchée
  par la base. Demande un clic de Max (secret + migration).
- **Social, suite** : pièces jointes dans le chat, signaler un message de groupe, notifications hors de l'appli.
- **Le serveur a raison, partout** : relecture régulière + après chaque écriture là où il en manque encore (pages Documents, Admin, Messages à revérifier).
- **Nido Core, suite** :
  - lib local-first commune aux applis ;
  - tables `portail_*` vers un schéma `admin` (avec vues de compatibilité) ;
  - bannissement par IP vérifié côté serveur (aujourd'hui seul le blocage du compte est réel) ;
  - supprimer l'ancien secret Gemini commun du Vault (accord de Max nécessaire).

## Terminé

- **« Ne plus demander » sur les rappels** (demande de Max, PR 80, en ligne le 25/12) : la fenêtre « Donne une IA à tes applis » et, dans
  Parley, les cartes « Ajoute ta clé Gemini » et « Changer de niveau » ont un bouton « Ne plus demander ». Le choix suit
  le compte sur tous les appareils et se réaffiche dans Réglages › Notifications › Rappels masqués. Pas de migration.
- **Ni zoom ni sélection dans tout Nido** (demande de Max, PR 64, en ligne le 23/12) : bloqués par le kit commun, sauf dans les champs, sur les
  textes à copier (messages, recettes, dialogues de Parley, codes) et dans Homy (appli de Léa, à voir avec elle). La carte
  de Loisirs et la 3D de dIAy gardent leur propre zoom.
- **En ligne le 23/12** : PR 47, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- **Notifications désactivables** (demande de Max, 22/12) : Réglages › Notifications avec une coupure générale (plus aucune
  bulle, bandeau, pastille du menu ni notification de l'appareil) et un interrupteur par genre (messages, demandes d'ami,
  invitations dans un groupe, invitations à jouer, trophées). **Pastille rouge sur Admin** quand une inscription attend
  ta validation. Bulles dans le portail, notifications du téléphone ou du PC
  quand Nido est ouvert en arrière-plan (à autoriser par appareil). Pas de migration.
- **Lecture du texte des documents, sur l'appareil** (chantier de nuit, 23/12) : à l'ajout d'un PDF ou d'une image, Nido lit
  son texte (Tesseract.js et pdf.js, servis par Nido lui-même : rien ne part ailleurs) pour que la recherche le trouve.
  Bouton « Lire le texte » / « Relire » dans la fiche, texte lu visible. Pas de migration (colonne `texte` déjà prévue).
- **Discussion de groupe** (chantier de nuit, 23/12) : chaque groupe a sa discussion en direct, lisible par ses membres
  seulement (quitter le groupe coupe l'accès ; même l'admin ne la lit pas), non-lus sur la carte et dans le menu, bulles de
  notification (genre « messages »), le responsable du groupe peut effacer un message. Migration
  `20261223010000_social_discussions_groupe`.
- **Menu et accueil allégés** (chantier de nuit, 23/12, proposition validée par Max) : menu à cinq entrées (Accueil,
  Social, Outils = Documents + IA + Suggestion, Réglages, Admin = Console + Messages + Analytics, avec des onglets en haut
  de page) ; vignettes Atelier (dIAy + Auto dIAg), Détente (Jeux, Parley, Loisirs) et Cuisine (Recettes), un bouton par
  appli et un espace par regroupement (#atelier, #detente). Homy et Banque inchangées. Les applis et tous les anciens
  liens (#documents, #messages, /jeux/…) ne changent pas. Pas de migration.
- Refonte du portail, connexion unique, kit commun aux sous-applis (thème, profil, barre).
- Suggestions en messages internes + onglet Messages de l'admin.
- Panel admin avancé : utilisateurs, sanctions compte et IP, blocage d'appli, annonces en pop-up, journal (PR 3).
- Logo Nido, nouvelles miniatures d'applis (PR 1, 4).
- Sauvegarde nocturne chiffrée de la base, migrations réelles, tests d'isolation (PR 5, 10).
- Double authentification, administration réservée aux sessions avec code (PR 6).
- Groupes, invitations, partages, export et suppression de compte (PR 7).
- Service Documents (PR 8) ; Parley et dIAy raccordés aux groupes (PR 9).
- Catégories d'applis + onglet IA : IA locale, clés API, invitation (PR 15).
- Clés IA côté serveur (relais `ia-relais`) et conservation des journaux réglable (PR 14).
- Le serveur a raison : relecture régulière et après écriture (PR 20).
- Temps en ligne exact, console admin enrichie, page Analytics (PR 21).
- Social : amis par code, discussion en direct, blocage, signalement, trophées (PR 27).
- Bouton vert « Créer un groupe » + pastilles de notification, menu burger animé sur mobile, cartes d'applis plus voilées de blanc (PR 29, 30, 31, en ligne le 21/12 via la mise en prod groupée PR 35).
- README complet comme point d’entrée de la doc, et tâches de toutes les applis dans le dépôt, recopiées par un script (PR 36).
- Gestion des inscriptions : ouvert, sur validation de l'admin, fermé, + adresses autorisées ; contrôlée par la base (PR 45).
- Image de Homy dans « Mes applis », dans le style des autres (PR 46, en ligne le 22/12).

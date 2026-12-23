<p align="center">
  <img src="docs/images/logo-nido.svg" alt="Logo de Nido : un nid et deux œufs" width="120">
</p>

<h1 align="center">Nido</h1>

<p align="center">
  <b>Tout ton monde bien au chaud.</b><br>
  Le nid de nos petites applis : une seule connexion, un seul profil, les mêmes réglages partout.
</p>

<p align="center">
  <a href="https://diay-ten.vercel.app"><b>Ouvrir Nido</b></a> ·
  <a href="#les-applis">Les applis</a> ·
  <a href="#tâches-en-cours-et-à-venir">Les tâches</a> ·
  <a href="#où-est-rangé-quoi">Où est rangé quoi</a> ·
  <a href="CONTRIBUTING.md">Travailler sur Nido</a>
</p>

![Accueil de Nido : les applis rangées par catégorie](docs/images/accueil.webp)

> **Ce README est le point d’entrée de toute la documentation.** Il décrit tout ce que fait Nido, ce qui est en cours et ce
> qui est prévu. Les autres documents donnent le détail d’un sujet et renvoient ici.
> Tu es un assistant IA (Claude ou autre) ? Lis ce fichier, puis [CONTRIBUTING.md](CONTRIBUTING.md), avant de toucher au code.

## Sommaire

- [Les applis](#les-applis)
- [Le portail](#le-portail) : [accueil](#mes-applis) · [documents](#documents) · [social](#social) · [IA](#ia) · [suggestions](#suggestion-et-messages) · [réglages](#réglages) · [admin](#admin) · [analytics](#analytics)
- [dIAy](#diay-la-menuiserie) · [Auto dIAg](#auto-diag-lauto-et-la-moto) · [Parley](#parley-langlais) · [Nido Loisirs](#nido-loisirs-les-balades-à-moto) · [Nido Recettes](#nido-recettes-de-tiktok-à-lassiette) · [Nido Courses](#nido-courses-la-liste-du-foyer) · [Nido Jeux](#nido-jeux-dix-jeux-à-deux) · [Nido Banque](#nido-banque-ses-comptes-dans-un-coffre) · [Nido Mémoire](#nido-mémoire-ses-notes-et-celles-du-foyer) · [Homy](#homy-la-maison) · [Appli pour ordinateur](#lappli-nido-pour-ordinateur)
- [Le socle commun, Nido Core](#le-socle-commun-nido-core) · [Sécurité et vie privée](#sécurité-et-vie-privée) · [Sauvegardes](#sauvegardes)
- [**Tâches en cours et à venir**](#tâches-en-cours-et-à-venir)
- [Où est rangé quoi](#où-est-rangé-quoi) · [Mise en ligne](#mise-en-ligne) · [Travailler sur Nido](#travailler-sur-nido)

## Les applis

| | Appli | Catégorie | Ce qu’elle fait | Adresse | Code |
| :-: | --- | --- | --- | --- | --- |
| 🏠 | **Portail Nido** | — | Accueil, documents, social, IA, réglages, administration | [`/`](https://diay-ten.vercel.app) | [`apps/portail`](apps/portail) |
| 🪚 | **dIAy** | Bricolage | Concevoir et fabriquer ses meubles | [`/#menuiserie`](https://diay-ten.vercel.app/#menuiserie) | [`apps/portail`](apps/portail) |
| 🔧 | **Auto dIAg** | Bricolage | Diagnostic et entretien, voitures et motos | [`/mecanique/`](https://diay-ten.vercel.app/mecanique/) | [`apps/auto-diag`](apps/auto-diag) |
| 🗣️ | **Parley** | Learning | Apprendre l’anglais en menant l’enquête | [`/anglais/`](https://diay-ten.vercel.app/anglais/) | [`apps/parley`](apps/parley) |
| 🏍️ | **Nido Loisirs** | Loisirs | Balades à moto et lieux à découvrir | [`/loisirs/`](https://diay-ten.vercel.app/loisirs/) | [`apps/loisirs`](apps/loisirs) |
| 🍳 | **Nido Recettes** | Maison | Un TikTok, un Short ou une page devient une recette en PDF | [`/recettes/`](https://diay-ten.vercel.app/recettes/) | [`apps/recettes`](apps/recettes) |
| 🛒 | **Nido Courses** | Maison | La liste de courses du foyer, en tuiles | [`/courses/`](https://diay-ten.vercel.app/courses/) | [`apps/courses`](apps/courses) |
| 🎮 | **Nido Jeux** | Loisirs | Dix petits jeux coopératifs à deux, et les échecs | [`/jeux/`](https://diay-ten.vercel.app/jeux/) | [`apps/jeux`](apps/jeux) |
| 🏡 | **Homy** | Maison | Le budget de la maison (appli de Léa) | [`/homy/`](https://diay-ten.vercel.app/homy/) | [`apps/homy`](apps/homy) |
| 🏦 | **Nido Banque** | — | Ses opérations bancaires, chiffrées (version de test) | [nido-banque.vercel.app](https://nido-banque.vercel.app) | [`apps/banque`](apps/banque) |
| 🧠 | **Nido Mémoire** | — | Ses notes et celles du foyer, chiffrées, avec sa propre IA | pas encore en ligne | [`apps/memoire`](apps/memoire) |
| 💻 | **Appli Nido** | — | Tout Nido dans un logiciel Windows, Mac ou Linux | [installeurs à venir](docs/taches/appli-mere.md) | [`apps/appli-mere`](apps/appli-mere) |

Nido marche dans un navigateur, et sur iPhone depuis Safari (Partager › Sur l’écran d’accueil).

| | |
| :-: | :-: |
| ![dIAy : un meuble et son plan coté](docs/images/diay.webp) **dIAy** | ![Auto dIAg : la fiche d’une moto](docs/images/auto-diag.webp) **Auto dIAg** |
| ![Parley : l’interrogatoire d’un suspect](docs/images/parley.webp) **Parley** | ![Social : une discussion entre amis](docs/images/social.webp) **Social** |

_Captures faites avec des données d’exemple._

## Le portail

La porte d’entrée : on se connecte une fois, et toutes les applis s’ouvrent avec le même compte. Menu à gauche sur
ordinateur, bouton ☰ sur téléphone, pastilles rouges quand il y a du nouveau. Cinq entrées seulement : **Accueil**,
**Social**, **Outils** (Documents, IA, Suggestion), **Réglages** et, pour l’admin, **Admin** (Console, Messages, Analytics),
avec des onglets en haut de page.

### Accueil (Mes applis)
- Applis rangées par **catégorie** (Bricolage, Maison, Loisirs…). Une catégorie vide ne s’affiche pas.
- Vignettes de **regroupement** : **Atelier** (dIAy + Auto dIAg), **Détente** (Jeux, Parley, Loisirs) et **Cuisine**
  (Recettes et Courses). Un bouton par appli l’ouvre directement ; la vignette ouvre l’espace du regroupement. Homy et Banque restent seules.
- Recherche, ordre au choix, applis à **masquer** ou réafficher, pour chacun.
- Téléchargement du logiciel complet de dIAy et d’Auto dIAg, pour Windows ou Mac.

### Documents
- Un coffre **privé** commun à toutes les applis : PDF, images, textes, tableurs, traces GPX… 20 Mo par fichier, 150 Mo par personne.
- Dossiers, étiquettes, notes, recherche en français, **versions** successives d’un même document.
- **Texte lu sur l’appareil** (PDF, scans, photos) : la recherche trouve aussi ce qui est écrit dedans. Rien n’est envoyé ailleurs.
- Partage d’un document précis avec un groupe, en lecture ou en écriture. Corbeille de 30 jours.

### Social
- **Amis** : on s’ajoute avec un code ami, ou parce qu’on partage un groupe. Il n’y a pas d’annuaire.
- **Discussions privées en direct**, avec messages non lus et accusés de lecture.
- **Blocage** et **signalement**. L’admin voit seulement le message signalé, jamais la discussion.
- **Trophées**, attribués par le serveur : premier ami, bien entouré, premier mot, et ceux de Parley (première enquête,
  coupable démasqué, moins de 10 questions, 5 questions ou moins, 10 enquêtes réussies, 7 jours de suite).
- **Groupes** (couple, famille, amis, motards, projet…) : invitations par e-mail, rôles propriétaire, responsable, membre ou lecteur.
- **Discussion de groupe** en direct, réservée aux membres du groupe, avec ses messages non lus.

### IA
Deux façons de donner une IA aux applis, au choix de chacun :
- **IA locale**, gratuite et privée : guide d’installation d’Ollama ou de LM Studio, modèle conseillé selon la machine
  (Mac, PC avec ou sans carte graphique, mémoire), test, et règles de sécurité.
- **Clé API** personnelle : Gemini, Mistral, OpenAI ou Anthropic. L’onglet explique comment en obtenir une ; elle est
  rangée dans un coffre-fort côté serveur.

Tant que rien n’est configuré, une petite fenêtre le propose à la connexion.

### Suggestion et Messages
Chacun envoie une idée ou signale un défaut depuis **Suggestion**. L’admin la reçoit dans **Messages**, avec le nom, l’heure et l’appareil.

### Réglages
- **Profil** : prénom, nom, surnom, avatar. **Apparence** : thème clair, sombre ou automatique, couleur, densité, animations.
- **Notifications** : un interrupteur général qui coupe tout (bulles, bandeaux, pastilles du menu, notifications de
  l’appareil), puis un par genre : messages, demandes d’ami, invitations dans un groupe, invitations à jouer, trophées.
  Sur chaque appareil, on peut aussi recevoir une notification du téléphone ou du PC quand Nido est ouvert en arrière-plan.
- **Mes applis**, **clés API**, mot de passe, **double authentification**.
- **Confidentialité** : ce que je partage, durées de conservation, export de toutes mes données, suppression du compte.

Tout suit sur tous les appareils, en direct, et les applis reprennent le thème et le profil.

### Admin
Réservé aux administrateurs, avec un code de double authentification.
- **Vue d’ensemble** : qui est en ligne, connexions passées, temps par appli.
- **Utilisateurs** : fiche complète, note privée, export des données, déconnexion partout, réinitialisation de la double
  authentification, droits d’admin, suspension, bannissement (compte ou adresse IP), suppression, accès appli par appli.
- **Inscriptions** : qui peut créer un compte. **Ouvert** (tout le monde), **sur validation** (le compte reste bloqué tant que
  l’admin ne l’a pas validé) ou **fermé** (personne). Des adresses autorisées passent dans tous les modes. Appliqué par la base. Une pastille rouge sur Admin compte les demandes en attente.
- **Applis** : catalogue (nom, icône, catégorie, petit message, activation).
- **Annonces** : pop-up immédiat pour ceux qui sont en ligne, à la prochaine connexion pour les autres ; à tous ou à quelques personnes.
- **Signalements**, **sécurité** (sanctions, durées de conservation) et **journal** de toutes les actions d’admin.

### Analytics

![Page Analytics : chiffres clés et activité jour par jour](docs/images/analytics.webp)

Utilisateurs actifs, temps en ligne exact, connexions et leur durée, nouveaux inscrits, jours et heures d’usage,
classement des applis et des utilisateurs, plateformes, systèmes, navigateurs, fidélité, lecture des annonces, contenus
créés. Sur 24 h, 7, 30 ou 90 jours, comparé à la période d’avant, pour tous ou pour une personne, avec export CSV.

Détail : [données et fonctions du portail](apps/portail/docs/PORTAIL.md).

## dIAy, la menuiserie

On donne les cotes d’un meuble, ou l’espace à remplir entre deux murs, et dIAy prépare tout jusqu’au montage.
- **Deux modes** : le **mode simple** part d’un modèle (bibliothèque, commode, buffet, armoire, meuble TV, chevet, dressing,
  meuble d’angle, table, banc, établi) et ne
  demande que l’essentiel (cotes, bois, colonnes, façades, style, pieds) ; le **mode complet** règle tout à la main :
  largeur de chaque colonne, nombre et hauteur de chaque étagère, hauteur de chaque tiroir, formes et coins arrondis.
- **Adapter à la pièce** : sous-pente à gauche, à droite ou **mansarde vers l'arrière** (le dessus, les côtés, les montants,
  le fond, les étagères et les portes suivent la pente, avec l'angle de coupe), niche dont le plafond penche, encoche à l'arrière
  des côtés pour passer par-dessus la plinthe du mur.
- **Crayon sur la vue de face** : on fait glisser les étagères à la main (calées tous les 32 mm si elles sont mobiles) et on touche
  une cote pour la changer (largeur, hauteur, largeur d'une colonne, espace entre deux étagères).
- **Arrondis** réglables au curseur : coins des portes et tiroirs (les 4 ou ceux du haut), coin avant des côtés, coins du dessus
  et des étagères, arêtes. Les sections de l'écran se replient d'un clic sur leur titre.
- **Conception** : caisson ou bibliothèque, matériau et épaisseur au choix, étagères fixes ou mobiles, montants, fond, socle,
  chants, formes inclinées, arrondies ou galbées. Alertes si une étagère va plier ou si le meuble doit être fixé au mur.
- **Portes et tiroirs**, colonne par colonne (en applique ou encastrés) : tiroirs sur coulisses à billes dimensionnés
  tout seuls, charnières invisibles, poignées, et tout ce qu’il faut dans le débit, les achats et le guide.
- **Tables, bancs et établis** : plateau (une ou deux épaisseurs collées) sur quatre pieds contre-collés reliés par des
  ceintures, ou sur deux pieds pleins en arche, tablette basse en option. **Dressing** avec penderies (chapelière et tringle),
  **meuble d’angle en L** (deux ailes, dans le coin de la pièce).
- **Plan coté** de face et de profil, **plans cotés pièce par pièce** avec les perçages au système 32 (taquets, charnières,
  coulisses, assemblage), **vue 3D** et vue éclatée (on y ouvre et ferme les portes et tiroirs), export STL pour SketchUp.
- **Exports** : feuille de route complète en **PDF**, pièces et panneaux calepinés en **DXF** et **SVG** pour une CNC ou une découpe laser.
- **Guide de fabrication** étape par étape, avec l’outillage.
- **Débit** (export CSV) et **calepinage** des pièces sur les panneaux, trait de scie compris.
- **Achats** avec quantités, pertes et coût estimé. **Stock** de panneaux, chutes et quincaillerie, utilisé en premier.
- Plusieurs projets et variantes, fichiers `.diay.json`, travail sans réseau, synchronisation, partage en lecture avec un groupe.
- Version **compagnon sur téléphone** : projets, stock, courses, réglages. **Logiciel Windows et Mac**.

Détail : [dIAy](apps/portail/README.md) · [architecture du moteur](apps/portail/docs/ARCHITECTURE.md) · [installation et synchro](apps/portail/docs/SYNCHRO.md).

## Auto dIAg, l’auto et la moto

Diagnostic multimarque avec un adaptateur ELM327, et carnet d’entretien complet.
- **Introduction** : dit si le véhicule est lisible, quoi acheter, et propose de petits tutos.
- **Mon garage** : voitures, motos et scooters (36 marques de motos), avec photo (la sienne, qui suit le compte sur tous
  ses appareils, ou celle du modèle), plaque, VIN et kilométrage, et les **documents du véhicule** (carte grise, factures,
  contrôles techniques…) rangés dans les Documents de Nido.
- **Diagnostic** : lecture et effacement des codes défaut, expliqués en français simple avec les pièces à vérifier et leur
  prix indicatif ; état pour le contrôle technique ; mesures en direct avec courbes ; performances.
- **Travaux** : entretien à prévoir selon l’âge et les kilomètres, réparations, assistant d’intervention, compte rendu par mail.
- **Boutique** : pièces recherchées avec le bon véhicule. **Historique** par véhicule, avec export PDF et CSV.
- **Assistant IA** : un mécanicien virtuel qui connaît le véhicule et ses défauts.
- **Simulateur** pour essayer sans voiture.

Le branchement au véhicule demande le **logiciel** Windows ou Mac, ou l’appli Nido pour ordinateur : un navigateur seul ne suffit pas.

Détail : [Auto dIAg](apps/auto-diag/README.md).

## Parley, l’anglais

Apprendre l’anglais américain en jouant avec une IA. Chacun utilise sa propre clé Gemini.
- **L’Interrogatoire** : trois suspects à questionner en anglais, 20 questions au plus. Une phrase mal écrite peut lancer une
  fausse piste. La mission reste affichée en anglais et en français, et l’adjoint, Sergeant Parker, résume ce qu’ont dit les suspects.
- **Le Traducteur saboteur** : trouver les erreurs glissées dans une traduction.
- **Survie** : atteindre un objectif, contre le chrono et la patience de l’interlocuteur.
- Test de niveau, bilan de chaque partie, **lexique avec révision espacée**, progrès par compétence, XP et séries,
  classement « Le duo » entre membres d’un même groupe, scénarios créés par l’IA à partir d’une idée, lecture à voix haute.

Détail : [Parley](apps/parley/README.md).

## Nido Loisirs, les balades à moto

- **Balade moto** : une boucle de 30 à 400 km, ou un trajet avec étapes. Trois propositions notées selon les petites routes,
  les virages et le peu de ville. On peut éviter autoroutes, péages, chemins et villes.
- **Arrêts** : stations-service, restos, cafés, points de vue et cols le long de la route ; on les ajoute à la balade,
  la route peut passer par eux, et ils sont gardés dans le **carnet de lieux** commun à Nido (pour les futures Resto et Sorties).
- **Rouler avec un GPS** : tracé exact en GPX (avec les arrêts), ou liens vers Google Maps et Waze.
- **Mes balades** : enregistrer, annoter, importer un GPX, partager avec un groupe en lecture.
- **Découvrir** : visites, nature, sport, baignade, culture et points de vue autour de la carte.

Détail, services de cartes et leurs limites : [Nido Loisirs](apps/loisirs/README.md).

## Nido Recettes, de TikTok à l’assiette

- On colle le lien d’un TikTok (vidéo ou carrousel photo), d’un Short YouTube, d’un Reel Instagram ou d’une page de
  recette : l’IA lit la description, les sous-titres et les images, puis écrit la recette (ingrédients, quantités,
  étapes, photo du plat). Si ce n’est pas une recette, elle fait un résumé.
- **Nombre de personnes réglable**, avec des arrondis de cuisine.
- **PDF**, copie en texte, rangement dans les Documents Nido, et liste **Mes recettes**.
- **Envoyer dans Courses** : les ingrédients partent dans la liste de Nido Courses, perso ou du foyer, pour le nombre de
  personnes choisi.

Détail : [Nido Recettes](apps/recettes/README.md).

## Nido Courses, la liste du foyer

- **Des tuiles** : on touche un produit pour l’ajouter, on le retouche pour changer la quantité ou le retirer. Les habituels reviennent d’eux-mêmes.
- **On écrit ce qu’on veut** (« 2 kg de tomates, lait ») : l’orthographe est corrigée par un catalogue, puis par l’IA pour les mots inconnus.
- **Perso ou partagée avec le foyer**, en direct ; elle continue de marcher sans réseau.
- **Les recettes de Nido Recettes** y envoient leurs ingrédients, additionnés entre eux et avec le reste de la liste.
- **Magasin favori** : ordre des rayons, appris en faisant ses courses, et allée notée pour chaque produit. Le prix et la
  disponibilité s’ouvrent sur le site de l’enseigne.
- **23 rayons comme en magasin** : fromages, yaourts, traiteur (pâte à pizza), charcuterie, poisson, apéritif, pâtisserie…
  et non un grand rayon « frais » ; chaque produit va dans le sien, et on peut le changer.
- **« Faire les courses »** : grandes lignes à cocher rayon par rayon, écran qui reste allumé.

Détail : [Nido Courses](apps/courses/README.md).

## Nido Jeux, dix jeux à deux

- **Dix jeux coopératifs**, chacun sur son écran, avec un ami du Social ou un membre d’un groupe : désamorcer une bombe,
  grimper reliés par un fil, poser des portails, cuisiner contre la montre, guider l’autre dans le noir, quiz de couple…
- **Échecs**, seul contre l’ordinateur (quatre forces) ou contre un ami, avec ou sans pendule.
- **Une invitation** arrive dans le portail quand quelqu’un veut jouer. Si l’un des deux se déconnecte, la partie attend.
- **Le quiz accepte vos propres questions**, et chaque jeu a ses sons et sa musique, qu'on coupe d'un bouton.
- **Étoiles par niveau et trophées** dans le Social. Les réponses du quiz ne sont jamais enregistrées.

Détail : [Nido Jeux](apps/jeux/README.md).

## Nido Banque, ses comptes dans un coffre

Version de test, séparée des autres applis, à sa propre adresse : <https://nido-banque.vercel.app>.

- **Un coffre par personne**, ouvert avec Face ID ou un code de secours. Tout est chiffré sur l’appareil : ni l’administrateur
  ni l’autre personne du foyer ne peuvent le lire.
- **Un coffre commun** pour un compte joint, où l’on entre par invitation et que chacun ouvre avec son propre Face ID.
- **Import** des fichiers Caisse d’Épargne et LCL (CSV, OFX, QIF), sans doublon.
- **Connexion aux banques** en lecture seule (Enable Banking), avec un bouton « Actualiser ». Une inscription gratuite par personne.
- **Opérations par mois**, totaux et recherche.

Pour connecter sa banque : [le tutoriel pas à pas (PDF)](docs/banque/connecter-sa-banque.pdf).
Détail, limites et intégration dans une autre appli : [Nido Banque](apps/banque/README.md).

## Nido Mémoire, ses notes et celles du foyer

Première version, pas encore en ligne. Faite pour vivre sur le serveur de la maison ; Supabase peut servir en attendant.

- **Une base par personne et une base commune**, chiffrées sur l’appareil, ouvertes avec Face ID ou un code de secours.
- **Jolies notes, liens et étiquettes** (gras, titres, listes, cases à cocher), présentés autrement sur téléphone et sur ordinateur, avec une recherche instantanée qui ne quitte pas l’appareil.
- **Marche serveur éteint** : on lit et on écrit, tout se synchronise ensuite. Deux versions d’une même note sont gardées toutes les deux.
- **Dossiers**, créés à la main ou en important un schéma ; Plume peut proposer un rangement, qu’on valide.
- **Déménagement par glisser-déposer** : toute sa mémoire dans un fichier chiffré, à déposer sur un autre serveur.
- **Son propre OpenCode**, avec sa clé et son modèle, à activer ou couper : dans son onglet, on discute avec Plume (nom, couleur et modèle au choix),
  qui répond à partir des notes et des documents, et cite ses sources. Une note privée ne lui est jamais montrée. Conversations gardées ; un autre modèle prend la suite quand le quota est épuisé.
- **Documents** joints aux notes, chiffrés, sur le serveur de la maison. Leur texte (PDF, scans, photos, Word, Excel) est lu sur l’appareil.

Détail et limites : [Nido Mémoire](apps/memoire/README.md). Installation sur la tour : [mode d’emploi](apps/memoire/serveur/LISEZMOI.md).

## Homy, la maison

L’appli de **Léa** : le budget commun et les frais perso, les charges fixes, les cagnottes et la vue de l’année, partagés
avec un groupe. Sa documentation et ses idées sont dans [le README de Homy](apps/homy/README.md).
**On ne modifie pas Homy sans l’accord de Léa.**

## L’appli Nido pour ordinateur

Un logiciel (Tauri) qui ouvre le portail et ajoute ce qu’un navigateur ne sait pas faire :
- brancher un **adaptateur auto** (Bluetooth, USB, Wi-Fi, câble KKL) pour Auto dIAg ;
- parler à une **IA locale** sans blocage ;
- installer, ouvrir et mettre à jour les **logiciels complets** ;
- enregistrer des fichiers où l’on veut.

Chaque page n’a que les droits dont elle a besoin. Aucun installeur n’est encore publié, et la version Android est en pause.

Détail : [appli mère](apps/appli-mere/README.md).

## Le socle commun, Nido Core

Ce que toutes les applis partagent, dans une seule base Supabase (PostgreSQL) :

| Brique | Rôle |
| --- | --- |
| Compte et session | une connexion pour tout le site |
| Kit commun `/ateliers/` | thème, profil et barre « Nido » en haut des applis ; pas de zoom ni de sélection par erreur (sauf Homy) |
| Groupes et partages | ouvrir **une** ressource à une personne ou un groupe ; être dans un groupe ne partage rien tout seul |
| Documents | un service de fichiers pour toutes les applis |
| Relais d’IA | `ia-relais` appelle l’IA avec la clé de la personne, sans jamais la montrer au navigateur |
| Synchronisation | **le serveur a raison** : l’affichage est relu régulièrement et après chaque écriture |

Détail : [architecture](docs/nido-core/architecture.md) · [audit et risques](docs/nido-core/audit.md) · [le serveur a raison](docs/serveur-verite.md).

## Sécurité et vie privée

- Chaque table a ses règles d’accès (RLS), et des [tests d’isolation](supabase/tests) vérifient que personne ne lit les données d’un autre.
- Double authentification pour tous, **obligatoire pour administrer**.
- Inscriptions ouvertes, sur validation de l’admin ou fermées, contrôlées par la base à la création de chaque compte.
- Clés d’IA dans un coffre-fort côté serveur ; un navigateur ne peut pas les relire.
- Journaux effacés après une durée réglable. Export et suppression du compte par chacun.
- Le dépôt est **public** : aucun secret, mot de passe ou e-mail perso dans le code.

Sauf dans Nido Banque et Nido Mémoire, ce n’est **pas** du chiffrement de bout en bout : le serveur peut techniquement lire les données. Les limites connues sont dans [l’audit](docs/nido-core/audit.md).

## Sauvegardes

- **La base** : copie chiffrée chaque nuit, restaurée dans une base vide pour vérifier qu’elle marche, gardée 30 jours.
  Les fichiers déposés dans Documents n’y sont pas. Mode d’emploi : [restaurer](supabase/sauvegarde/restaurer.md).
- **Le code** : branche `sauvegarde` et une étiquette par semaine, seulement quand tous les contrôles de `main` sont verts.

## Tâches en cours et à venir

Cette partie est recopiée depuis [`docs/taches/`](docs/taches/LISEZMOI.md) : **on modifie les listes là-bas, pas ici**.
Le travail pas encore fusionné se voit dans les [pull requests ouvertes](https://github.com/Nido-LM/nido/pulls).

<!-- taches:debut (généré par scripts/taches.mjs, ne pas modifier à la main) -->

| Liste | 🔨 En cours | 🚀 Mise en prod | 📋 À faire | ✅ Terminé |
| --- | :-: | :-: | :-: | :-: |
| [Portail et Nido Core](docs/taches/portail.md) | · | · | 7 | 23 |
| [dIAy (menuiserie)](docs/taches/diay.md) | · | 1 | 13 | 20 |
| [Auto dIAg (auto et moto)](docs/taches/auto-diag.md) | · | · | 2 | 10 |
| [Parley (anglais)](docs/taches/parley.md) | · | · | 4 | 7 |
| [Nido Loisirs (balades moto)](docs/taches/loisirs.md) | · | · | 6 | 7 |
| [Nido Recettes](docs/taches/recettes.md) | · | · | 5 | 5 |
| [Nido Courses](docs/taches/courses.md) | · | · | 5 | 4 |
| [Nido Mémoire (second brain)](docs/taches/memoire.md) | · | 3 | 8 | · |
| [Appli mère (Windows, Mac, Linux)](docs/taches/appli-mere.md) | · | · | 5 | 9 |
| [Futures applis](docs/taches/futures-applis.md) | · | · | 7 | 2 |
| [Nido Banque (version de test)](docs/taches/banque.md) | · | · | 6 | 6 |
| [Nido Jeux (jeux à deux)](docs/taches/jeux.md) | · | · | 2 | 9 |
| **Total** | **0** | **4** | **70** | **102** |

### 🔨 En cours

_Rien pour l’instant._

### 🚀 Mise en prod

**dIAy (menuiserie)**

- Mansarde vers l'arrière (pente du mur du fond), crayon sur la vue de face (glisser les étagères, toucher une cote pour la changer), panneau « Arrondis » (portes, tiroirs, côtés, dessus, étagères, arêtes), sections repliables et écran Conception réordonné : PR 60 prête, à fusionner

**Nido Mémoire (second brain)**

- **Première version** (PR 59, go de Max du 23/12) : notes et liens chiffrés, une base par personne et une commune, recherche,
  hors ligne, déménagement par fichier, un OpenCode par personne et sa fenêtre de dialogue (Plume : nom, couleur, modèle,
  anneau des tokens), dans une cage sans issue. Installée sur la tour le 23/12 avec Max ; restent l’iPhone, l’IA et la vignette :
  - **sur la tour** : `apps/memoire/serveur/memoire.sh installer`, une fois l’accès Tailscale réglé ;
  - **ou sur Supabase d’abord** : migrations `20261223120000_memoire` et `20261223120100_memoire_vignette`, projet Vercel
    `nido-memoire` (dossier `apps/memoire`, « Vercel Authentication » désactivée), puis activer la vignette (`portail_apps.actif`).
- **Deuxième lot, 23/12 au soir** (PR 59) : mise en forme des notes, documents chiffrés sur la tour, conversations gardées, autre
  modèle quand le quota est épuisé. Même installation que le troisième lot.
- **Troisième lot, demande de Max du 23/12 à 20 h 42** (PR 59) : deux onglets Mémoire et Plume, dossiers, import d’un schéma,
  rangement proposé par Plume, réponses sur le contenu des documents, notes privées, session Nido exigée pour joindre l’IA.
  À installer : `git pull`, `memoire.sh installer`, puis `memoire.sh ia` (le portier a changé).

### 📋 À faire

<details>
<summary><b>Portail et Nido Core</b> · 7</summary>

- **Wizz façon MSN** (demande de Max, 23/12, mis de côté par Max le même soir) : bouton dans la discussion, écran de l'ami
  qui tremble, bourdonnement synthétisé ou son choisi sur l'appareil, un wizz toutes les 15 s au plus. Le code est prêt
  et gardé hors du dépôt (`portail/wizz-mis-de-cote.bundle` dans les fichiers du projet, commit `fa0f506`).
- **Réparer la publication des logiciels PC et Mac** (dIAy et Auto dIAg) : depuis le passage du dépôt dans l'organisation Nido-LM, l'étape « Publication de la version à jour » échoue à chaque fusion. Cause probable : la fonction `publier-logiciel` n'accepte que l'ancien nom `MaxMllrd/nido` ; y mettre `Nido-LM/nido` et la redéployer. Tant que ce n'est pas fait, les téléchargements du portail restent à l'ancienne version, et la branche `sauvegarde` n'est pas créée (elle attend que tous les contrôles soient verts).
- **Admin : passkey à la place du code de double auth** (empreinte, Face ID, Windows Hello). Vérifier d'abord que c'est gratuit sur Supabase (Authentication › Passkeys, expérimental, supabase-js ≥ 2.105).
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

</details>

<details>
<summary><b>dIAy (menuiserie)</b> · 13</summary>

- Nouveaux modèles de meubles : bloc de tiroirs, placard sous escalier
- Profil des machines de l'atelier (scie, défonceuse…) pris en compte dans le guide
- Bois massif (et pas seulement des panneaux)
- Prix Leroy Merlin automatiques (pas d'API officielle : passer par un service côté serveur), puis d'autres enseignes
- Photo d'un meuble → modèle et feuille de route par l'IA
- Créer un meuble en discutant avec l'IA
- Garder le choix du mode simple ou complet dans le compte (synchronisé entre appareils), pas seulement sur l'appareil
- Coupe de côté du Plan : y montrer les façades et les tiroirs
- Tiroirs : coulisses à fermeture amortie, ouverture par poussoir, tiroirs à l'anglaise (intérieurs, derrière une porte)
- Meuble d'angle : coin coupé (pan coupé), portes et tiroirs qui s'ouvrent aussi en 3D dans l'aile de retour, vue de face de l'aile de retour
- Tables : rallonges, plateau rond ou ovale, pieds en bois massif
- Découpe autour d'un obstacle (prise, tuyau, poutre)
- Afficher les projets que le groupe partage avec moi (lecture) dans l'interface, au-delà du panneau de partage

</details>

<details>
<summary><b>Auto dIAg (auto et moto)</b> · 2</summary>

- **Modèle 3D du véhicule** (piste gardée de côté) : la refonte utilise la photo, un modèle 3D par modèle de véhicule n'existe pas gratuitement.
- **Essai du pont OBD de l'appli mère sur une vraie voiture** : le branchement par l'appli mère (Bluetooth classique, Bluetooth basse consommation, USB, câble KKL) est codé mais n'a pas encore été essayé en vrai. Le câble KKL n'a jamais été essayé sur une voiture.

</details>

<details>
<summary><b>Parley (anglais)</b> · 4</summary>

- Trouver un nouveau nom pour Parley (Max choisit), puis renommer l'appli, sa tuile dans le portail et son adresse.
- XP calculée côté serveur (S8 de Nido Core) : aujourd'hui le navigateur envoie lui-même l'XP gagnée à `parley_award_game`, le serveur devrait la recalculer à partir de la partie.
- Supprimer la branche GitHub en trop `parley/enquetes-mission-adjoint` (copie de la PR 13, déjà fusionnée).
- Supprimer l'ancien secret Vault `parley_gemini_api_key` et la fonction `parley_get_gemini_key` s'ils existent encore en base (seulement avec l'accord de Max).

</details>

<details>
<summary><b>Nido Loisirs (balades moto)</b> · 6</summary>

- **Auto-héberger BRouter** : le serveur public reste un serveur bénévole (refus fréquents aux heures chargées, profil
  « balade moto » temporaire). Le calcul section par section limite la casse, mais un BRouter à nous (voir l'étude
  serveur maison) serait plus rapide et sans limite.
- **Carnet de lieux visible** : un écran « Mes lieux » (favoris, notes, retirer) et le partage d'un lieu avec un groupe.
- **Arrêts à l'import GPX dans une balade existante**, et arrêts « maison » posés à la main sur la carte (pas seulement OpenStreetMap).
- **Vérifier le serveur Overpass de secours depuis un navigateur** (pas joignable depuis l'environnement de Claude).
- **Futur module Sorties** (vision Nido Core).
- **Futur module Resto** (vision Nido Core), qui réutilisera les points d'intérêt.

</details>

<details>
<summary><b>Nido Recettes</b> · 5</summary>

- **Vérifier depuis les serveurs Supabase** : la lecture TikTok (page, sous-titres, vidéo) marche en local, et la
  fonction est déployée ; reste à l'essayer en ligne avec un vrai TikTok (TikTok peut bloquer certains serveurs).
- **Transcrire l'audio quand TikTok ne fournit pas de sous-titres** : télécharger le son et le faire écouter
  à l'IA (Gemini accepte l'audio). Plus fragile et plus lourd : à faire après le premier essai réel.
- **Partager depuis l'iPhone** : raccourci iOS « Envoyer à Nido Recettes » (une appli web n'a pas de bouton Partager).
- **Panier Carrefour** (idée de Max, 21/12) : Jow et Leclerc n'ont pas d'accès public. Carrefour Agent Connect
  (MCP, bêta sur sélection) permettrait un bouton « Ajouter au panier Carrefour » dans Nido. En attendant : le
  connecteur Carrefour de Claude remplit le panier depuis la conversation.
- **Partager depuis Android** : déclarer l'appli comme cible de partage (PWA « share_target »).

</details>

<details>
<summary><b>Nido Courses</b> · 5</summary>

- **Vérifier en vrai** : la correction avec une vraie clé d'IA, la recherche de magasins, et les liens vers Carrefour,
  Auchan, Intermarché et Lidl (essayés seulement avec un faux serveur, ces sites sont bloqués depuis l'atelier de Claude).
- **Prix et disponibilité Carrefour dans l'appli** : demanderait l'accès à Carrefour Agent Connect (bêta, candidature avec une
  société et un e-mail professionnel). Même là, l'emplacement en rayon n'est pas fourni.
- **Liens directs vers d'autres enseignes** (E.Leclerc, Système U, Monoprix…) : adresse de recherche à vérifier ; en
  attendant, l'appli ouvre une recherche web.
- **Prévenir le foyer** : notification « je pars faire les courses » ou « liste mise à jour ».
- **Photo d'un article** : pour montrer la bonne marque à l'autre.

</details>

<details>
<summary><b>Nido Mémoire (second brain)</b> · 8</summary>

- **Essai réel** : Face ID et écran d’accueil sur iPhone, à deux, puis une vraie IA avec OpenCode.
- **Démarrer et arrêter son OpenCode depuis Nido** : avec l’appli « Serveur ». Pour l’instant, une commande sur la tour.
- **Changer sa clé API depuis l’appli** (idée de Max, 23/12), sur téléphone aussi : chacun la sienne seulement, avec sa session Nido
  et la double authentification. La clé part droit à la tour, ne se réaffiche jamais, et les essais (modèle, cage) sont refaits.
- **Documents de Nido dans la recherche**, avec la lecture de texte déjà faite.
- **Recherche par le sens**, pas seulement par les mots.
- **Récupération par mail et par Léa** (deux moitiés de clé) : proposée le 23/12, pas validée.
- **Ajouter un lien depuis le menu Partager** du téléphone.
- **Sauvegarde automatique** hors de la tour.

</details>

<details>
<summary><b>Appli mère (Windows, Mac, Linux)</b> · 5</summary>

- **Installeurs signés** (risque S7 de Nido Core) : signature Windows et Mac pour éviter les alertes « éditeur inconnu ». À étudier : solution gratuite possible ou non.
- **Mises à jour automatiques** de l'appli mère (module updater de Tauri, absent pour l'instant) : l'appli se met à jour seule depuis les Releases GitHub.
- **Premier vrai build 0.3** : aucun installeur Nido n'a encore été publié dans les Releases de Nido-LM/nido (les minutes GitHub Actions étaient épuisées). Le dépôt est maintenant public et les workflows tournent de nouveau (vérifié le 21/12) : à lancer depuis Actions › « Appli mère « Nido » » › Run workflow.
- **Android** (en pause) : APK avec clé de signature fixe (secrets `ANDROID_KEYSTORE` à créer) ; le dongle OBD n'y marche pas encore (module natif à écrire).
- **Écran d'ouverture aux couleurs actuelles** : l'écran « Ouverture… / Pas de connexion » est encore marron alors que le portail est violet.

</details>

<details>
<summary><b>Futures applis</b> · 7</summary>

- **Nido Resto** : carnet de restos, liée aux points d'intérêt de Loisirs (table commune `core_lieux`, PR 56).
- **Nido Sorties** : idées de sorties, lieux sympas cartographiés (réutilise les points d'arrêt des balades moto, rangés dans `core_lieux`, PR 56).
- **Nido Énergie** : suivi de la consommation du foyer.
- **Assistant IA Nido** : assistant commun à toutes les applis (IA locale ou clé perso).
- **Cloud privé / serveur maison** : héberger Nido et un cloud perso à la maison (étude du 21/12, reco hybride ; étape 1 sur le go de Max).
- **Appli « Serveur »** (idée de Max, 23/12) : piloter la tour de la maison depuis Nido.
  - **Allumer et éteindre** : arrêt propre (`poweroff`) d’abord, coupure de la prise ensuite ; pour allumer, la prise remet
    le courant et la tour démarre seule (réglage du BIOS à faire).
  - **Prise retenue** : [Shelly Plug M Gen3](https://www.shelly.com/fr/products/shelly-plug-m-gen3-white), à acheter après
    le test du Wi-Fi de la maison (il faut du 2,4 GHz en WPA2).
  - **État** : allumée ou éteinte, processeur, mémoire, disque, température, dernière sauvegarde.
  - **Services** : liste, démarrer, arrêter, redémarrer, journaux récents, mises à jour en attente, alertes.
- **OpenCode sur la tour** (idée de Max, 23/12) : agent de code open source dans un environnement isolé, sans accès aux
  données ni aux secrets de Nido, ouvert et fermé depuis l’appli « Serveur ». Celui de Nido Mémoire, sans aucun outil, est à part (voir [memoire.md](memoire.md)).

</details>

<details>
<summary><b>Nido Banque (version de test)</b> · 6</summary>

- **Suivi des vraies banques** : durée réelle de l’autorisation, profondeur de l’historique, livrets.
- **Essai avec de vrais fichiers** Caisse d’Épargne et LCL : les formats ont été reconstitués d’après des descriptions publiques.
- **Essai sur iPhone** : Face ID, l’appli posée sur l’écran d’accueil, puis le retour depuis l’appli de la banque.
- **Connexion directe du compte joint** : vérifier d’abord que sa banque est proposée par Enable Banking et que les conditions l’autorisent.
- **Bouton « Envoyer à Homy »** (demande de Max, 23/12), côté Banque seulement : la personne choisit ce qui part (des
  opérations, ou les totaux du mois par catégorie), et l’appli prévient que ces données ne seront plus chiffrées une fois
  envoyées. Rien ne part sans appuyer. La réception dépend de l’accord de Léa (ligne suivante).
- **Intégration dans Homy**, seulement avec l’accord de Léa sur un périmètre précis. Marche à suivre dans le README de l’appli.

</details>

<details>
<summary><b>Nido Jeux (jeux à deux)</b> · 2</summary>

- **Discuter à la voix** dans la partie (aujourd'hui : petits messages et réactions, ou un appel à côté).
- **Résultats vérifiés par le serveur** : aujourd'hui, le navigateur de l'hôte annonce la victoire.

</details>

<!-- taches:fin -->

## Où est rangé quoi

| Dossier | Contenu |
| --- | --- |
| [`apps/portail`](apps/portail) | portail (`src/hub`), dIAy (`src/core`, `src/ui`), kit commun (`public/ateliers`) · React |
| [`apps/auto-diag`](apps/auto-diag) | Auto dIAg · Flutter |
| [`apps/parley`](apps/parley), [`apps/loisirs`](apps/loisirs), [`apps/recettes`](apps/recettes), [`apps/courses`](apps/courses), [`apps/jeux`](apps/jeux), [`apps/banque`](apps/banque), [`apps/memoire`](apps/memoire), [`apps/homy`](apps/homy) | une appli par dossier · React |
| [`apps/appli-mere`](apps/appli-mere) | appli pour ordinateur · Tauri |
| [`apps/_modele`](apps/_modele) | point de départ d’une nouvelle appli |
| [`supabase/migrations`](supabase/migrations) | tout le schéma de la base, une migration par changement |
| [`supabase/functions`](supabase/functions) | `ia-relais`, `parley-ai`, `recettes-tiktok`, `publier-logiciel` |
| [`supabase/tests`](supabase/tests) | tests d’isolation |
| [`docs/taches`](docs/taches) | les tâches de chaque appli |
| [`docs/nido-core`](docs/nido-core) | architecture et audit du socle |
| [`.github/workflows`](.github/workflows) | tests, logiciels, sauvegardes, réveil quotidien de Supabase |

## Mise en ligne

Une fusion dans `main` met en ligne. Les branches ne déploient rien. Chaque appli web a son projet Vercel, et le portail les
sert toutes sous la même adresse ([`vercel.json`](apps/portail/vercel.json)).

| Projet Vercel | Dossier |
| --- | --- |
| `diay` (site principal) | `apps/portail` |
| `auto-diag-x798` | `apps/auto-diag` |
| `you-can-do-what-you-want-to-do` | `apps/parley` |
| `loisirs` | `apps/loisirs` |
| `homy` | `apps/homy` |
| projet servi par `recettes-mx-m6.vercel.app` | `apps/recettes` |
| `jeux` | `apps/jeux` |
| `nido-courses` | `apps/courses` |

Les migrations de base et les Edge Functions se mettent en ligne à part, dans Supabase (projet `xekskwmyyafnjuumunqc`).

## Travailler sur Nido

[CONTRIBUTING.md](CONTRIBUTING.md) explique les branches, les pull requests, la mise en production et comment ajouter une appli.
En résumé : une branche par tâche, on ne touche qu’à son appli, on vérifie en local, et on met à jour les tâches **et** ce
README dans la même pull request.

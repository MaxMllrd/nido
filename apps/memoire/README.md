# Nido Mémoire

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : les notes.

Ses notes et ses liens, retrouvables par leurs mots. Une base par personne, plus une base commune. Tout est chiffré sur
l’appareil. Destination finale : [le serveur de la maison](serveur/LISEZMOI.md). Supabase peut servir en attendant.

## Ce qu’elle fait

Deux onglets : **Mémoire** (ses notes) et **Plume** (son IA).

- **Notes et liens**, avec étiquettes et épingle, enregistrés tout seuls. Corbeille sans effacement automatique.
- **Jolies notes** : gras, italique, titres, listes, cases à cocher. Barre au-dessus du clavier sur téléphone ; sur ordinateur,
  raccourcis et liste à côté de la note.
- **Dossiers** : à la main, ou tous d’un coup en important un schéma (liste en retrait, arbre, titres, chemins, JSON). Retirer un
  dossier n’efface aucune note.
- **Rangement par l’IA** : elle propose un dossier et des étiquettes pour chaque note, on coche, l’appareil range. Annulable.
- **Documents** (serveur de la maison) : PDF, photos et autres fichiers joints à une note, chiffrés, 100 Mo au plus chacun. Leur
  texte est lu sur l’appareil : PDF, scans et photos (français, anglais), Word, Excel, PowerPoint, LibreOffice, fichiers texte.
- **Trois bases** : la sienne, celle de l’autre (invisible), la commune. On copie ou on déplace une note de l’une à l’autre.
- **Recherche** sur l’appareil : sans accents, au pluriel, dans le titre, le texte, le lien, les étiquettes, le nom et
  le contenu des documents.
- **Serveur éteint** : on lit, on cherche et on écrit quand même. Tout part dès qu’il répond.
- **Emporter sa mémoire** : un seul fichier `.nido`, chiffré, à déposer dans l’appli d’un autre serveur.
- **Mon IA** (serveur de la maison) : une conversation avec son assistant, Plume, qui répond à partir des
  notes et des documents, et cite ses sources. Chacun a son propre OpenCode, ses clés, son modèle, et donne à l’assistant son nom et sa couleur. Les conversations
  sont gardées, et un autre modèle prend la suite quand le quota est épuisé.
- **Verrouillage** après 15 minutes sans activité ou 5 minutes hors de l’appli.

Suite prévue : [les tâches](../../docs/taches/memoire.md).

## Qui peut lire quoi

| Où | Ce qui s’y trouve |
| --- | --- |
| L’appareil, mémoire ouverte | Les notes, en mémoire vive seulement |
| L’appareil, mémoire fermée | La copie chiffrée (IndexedDB), et le prénom |
| Le serveur (Supabase ou la tour) | Des blocs chiffrés, leur nombre, leur propriétaire, qui partage une base avec qui, les noms des appareils |
| Le fichier `.nido` | La même chose, sans plus |
| Mon OpenCode, puis l’IA choisie | **En clair** : la conversation, les passages utiles, et les titres s’il les demande. Jamais une note privée |

- Une clé au hasard (AES-256-GCM) chiffre chaque note. Sa taille est arrondie à 2 Kio.
- Cette clé est enfermée par la clé d’accès (WebAuthn PRF) ou le code de secours (160 bits). Même montage que
  [Nido Banque](../banque/README.md), dont vient ce code, coffre commun compris.
- Chaque bloc est lié à sa base, son identifiant et sa révision : le serveur ne peut pas les échanger.
- Le serveur exige la double authentification, et ne montre à chacun que ses lignes.

**Limites.** Sans clé d’accès **ni** code de secours, les notes sont perdues. Celui qui peut mettre en ligne une version piégée de
l’appli pourrait voler la clé à l’ouverture. Un serveur malhonnête pourrait cacher des notes à un appareil neuf. Safari peut
effacer la copie d’un site non visité depuis longtemps : poser l’appli sur l’écran d’accueil l’évite, et le serveur garde tout.
5000 blocs et 30 Mo par base (20 000 et 150 Mo sur la tour, où s’ajoute le texte des documents) ; 140 000 caractères par note. Les documents restent sur le serveur (20 Go par base) : il faut qu’il soit
allumé pour les ouvrir, et le fichier `.nido` ne les contient pas.

## Synchronisation

- L’appareil écrit d’abord chez lui, puis envoie. Chaque écriture est la révision suivante : on ne s’écrase pas en silence.
- Même note changée à deux endroits : les deux versions restent, la seconde en « (copie) ».
- **Aucun bloc ne se supprime.** Effacer une note vide son bloc. Un bloc absent du serveur est donc un bloc perdu (panne,
  vieille sauvegarde), et l’appareil le lui rend.
- Tant que le serveur est éteint, l’autre personne ne voit pas les nouvelles notes communes.

## Mon IA

Une fenêtre de dialogue avec son assistant, **Plume** au départ. Chacun choisit le nom, la couleur et le modèle du sien ; ces choix
sont chiffrés avec le reste et suivent la personne sur ses appareils.

L’appareil découpe notes et documents en passages d’une demi-page, cherche les plus proches de la question et montre d’où ils
viennent. On en écarte si on veut ; rien ne part avant « Envoyer ». S’il manque quelque chose, l’IA peut ensuite demander d’autres
passages, la suite d’un document ou la liste des titres, quatre fois au plus. C’est l’appareil qui cherche et qui décide : elle n’a
aucun outil. Ce qui est parti est écrit sous la question. Ces recherches se coupent dans la fenêtre de Plume.

**Note privée** : ni la note, ni son titre, ni ses documents ne partent vers l’IA, même pour ranger, même dans la suite d’une
conversation où elle avait servi. Ce qui a déjà été envoyé, l’IA l’a reçu.

**Limites** : la recherche se fait par mots, pas par le sens. Scans : 20 pages au plus, et l’écriture à la main se lit mal. Un document
ajouté avant cette version se lit en appuyant sur « Lire le texte ».

La conversation est gardée, chiffrée, dans la base de la personne, jusqu’à ce qu’elle
l’efface. OpenCode n’a ni la clé, ni outil, ni accès à la base. Ce que l’IA choisie fait des passages dépend de **ses** conditions : certaines offres gratuites
s’entraînent avec ce qu’elles reçoivent. Dans la base commune, chacun envoie les notes à sa propre IA.

**Ses clés d’API** se changent dans Réglages, Mon IA. Elles restent sur la tour et ne se réaffichent jamais ; il faut un code à 6 chiffres
récent. Détail : [mode d’emploi](serveur/LISEZMOI.md).

**Quota épuisé** : l’appli passe au modèle de secours (choisi dans les réglages, sinon celui de l’autre fournisseur) et lui renvoie la
conversation. Ce second fournisseur la lit donc aussi. Une ligne le signale. Il faut deux clés, une par fournisseur.

L’anneau montre la part de la mémoire du modèle prise par la conversation (tokens de la dernière réponse, sur le contexte du
modèle). Ce n’est ni un quota, ni une facture : OpenCode ne connaît pas ceux du fournisseur.

## Le code

- `src/coeur` : chiffrement, bases, copie de l’appareil (`local`), alignement (`synchro`), recherche, dossiers, déménagement,
  lecture des documents (`lecture`), passages montrés à l’IA (`passages`), IA (`ia`), rangement,
  documents (`fichiers`), mise en forme (`riche` : Markdown dans la note, ProseMirror à l’écran). Testé.
- `src/coeur/magasin.ts` : le seul endroit qui connaît le serveur. Il parle PostgREST, présent sur Supabase comme sur la tour.
- `serveur/` : l’installation sur la tour.
- Tables : `memoire_*`, dans `supabase/migrations/20261223120000_memoire.sql`. PostgreSQL ordinaire : le fichier s’installe tel quel ailleurs.
  Les documents ont leur table, `serveur/fichiers.sql`, sur la tour seulement.

`npm install`, puis `npm run dev`, `npm test`, `npm run build`.

## Pourquoi une adresse à part

Sous l’adresse de Nido, une faille dans n’importe quelle autre appli pourrait lire les notes ouvertes. À sa propre adresse, avec une
politique de contenu stricte et aucun script extérieur, non.

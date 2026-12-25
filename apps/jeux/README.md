# Nido Jeux

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#nido-jeux-dix-jeux-à-deux). Ici : le détail de Nido Jeux. Tâches : [docs/taches/jeux.md](../../docs/taches/jeux.md).

Dix petits jeux coopératifs pour deux personnes, chacune sur son appareil. On joue avec un ami du Social ou un membre
de ses groupes. S'y ajoutent les **échecs**, l'un contre l'autre ou seul contre l'ordinateur,
**Notre nid**, un jeu de vie à deux qui dure, et le **tarot** contre l'ordinateur. Adresse : `/jeux/`.

| Jeu | Principe | Niveaux |
| --- | --- | :-: |
| 💣 Le Désamorceur | l'un voit la bombe, l'autre le manuel | 6 |
| 🗝️ Deux Moitiés | chacun a la moitié des indices de chaque serrure | 6 |
| 🧶 Fil Rouge | plateforme, deux oiseaux reliés par un fil | 10 |
| 🌀 Portails | chacun pose un portail, les deux se rejoignent | 10 |
| 🔘 Interrupteurs | une plaque ouvre le chemin de l'autre | 12 |
| 🍔 Cuisine en panique | des commandes à servir contre la montre | 5 |
| 🪞 Miroir | deux labyrinthes, un seul déplacement partagé | 14 |
| 🔦 Le Guide aveugle | l'un est dans le noir, l'autre voit la carte | 6 |
| 🧱 Construis-le | décrire un modèle de blocs à celui qui construit | 6 |
| 💞 Quiz de couple | deviner la réponse de l'autre | 12 thèmes et un grand mélange (370 questions), et les questions du duo |
| ♟️ Échecs | un duel, avec ou sans pendule | 3 cadences, 4 ordinateurs |
| 🏡 Notre nid | un foyer à faire vivre, seul ou à deux | sans fin |
| 🃏 Tarot | contre l'ordinateur, à 3, 4 ou 5 joueurs | 4 forces |

## Comment ça marche

- **Salon** : un salon par paire (`jeux_salons`), ouvert par `jeux_ouvrir`. L'autre voit une invitation dans le portail.
- **Partie** : celui qui a créé le salon est l'hôte. Son appareil applique les règles (`src/noyau/partie.ts`, fonctions
  pures) et envoie l'état numéroté ; l'autre envoie ses actions. Toutes les 8 secondes et après chaque coupure, les deux
  comparent leur numéro et se réalignent. Quand l'un des deux disparaît, la partie se met en pause.
- **Temps réel** : canal privé Supabase `jeux:<salon>`, ouvert aux deux joueurs seulement (règles RLS sur
  `realtime.messages`). Dans Fil Rouge et Portails, chaque appareil simule son oiseau et envoie sa position 10 fois par
  seconde, 1 fois à l'arrêt.
- **Sauvegarde** : l'état est enregistré toutes les 15 secondes et à chaque changement d'écran. Les réponses du quiz ne
  sont jamais enregistrées, seulement le score.
- **Trophées** : attribués par le serveur dans `jeux_terminer`. Limite connue : le résultat est annoncé par le
  navigateur de l'hôte (comme les parties de Parley).

- **Échecs** (`src/jeux/echecs`) : `moteur.ts` = règles complètes, sans dépendance, vérifiées avec les comptes de
  référence « perft » ; `ordi.ts` = l'adversaire (recherche alpha-bêta), qui tourne dans un worker sur l'appareil. La
  partie en solo est gardée dans le navigateur (`#echecs`). À deux, c'est un `duel` : pas d'étoiles, et les camps
  s'échangent à chaque revanche.

- **Tarot** (`src/jeux/tarot`, `#tarot`, en solo) : `regles.ts` et `partie.ts` = règles de la Fédération française, en
  fonctions pures, à 3, 4 ou 5 ; `ordi.ts` = les adversaires, dans un worker. Ils ne reçoivent que `vuePour`, donc jamais
  les cartes cachées : les plus forts imaginent des donnes possibles et les jouent jusqu'au bout. `table.ts` fait avancer la
  partie. Les figures et les atouts (`images/`) viennent du tarot B.-P. Grimaud de 1898, du domaine public, scanné par la
  BnF : garder la mention « Source gallica.bnf.fr / BnF » de l'écran de réglages (réutilisation gratuite si non
  commerciale). `Carte.tsx` dessine les cartes de 1 à 10 et les indices des coins. La table est toujours en paysage : écran tenu debout, elle est affichée
  couchée, ce qui marche même si la rotation du téléphone est verrouillée. Partie et réglages restent sur l'appareil.
  `ordi.ts` écarte d'abord les coups absurdes (`sensees`), puis choisit : à vue pour les deux premières forces, en
  imaginant les mains cachées pour les deux autres. `personnages.ts` tire les adversaires au sort ; leurs portraits
  (`portraits/`) sont créés par une IA et libres (CC0, `faker-js/assets-person-portrait`).
- **Jeux favoris** (`lib/favoris.ts`, `ecrans/Favoris.tsx`) : gardés dans `portail_profiles.preferences.jeux_favoris`.

| Dossier | Contenu |
| --- | --- |
| `src/noyau` | partie, réseau, salon, outils d'affichage communs |
| `src/plateforme` | moteur physique, affichage et robot de Fil Rouge et Portails |
| `src/jeux/<jeu>` | `logique.ts` (règles), `Vue.tsx` (écran), `niveaux.ts` |
| `src/ecrans` | accueil, salon, démo |

**Ajouter un jeu** : un dossier dans `src/jeux`, une ligne dans `src/jeux/index.ts`, et son identifiant dans
`jeux_terminer` (nouvelle migration).

**Sons** : `src/noyau/sons.ts` fabrique effets et musique avec Web Audio ; `src/jeux/sons.ts` choisit le son d'après le
changement d'état, sans rien ajouter aux messages échangés. Réglages gardés sur l'appareil.

**Questions du duo** : table `jeux_questions`, lue par les deux, écrite par `jeux_question_ajouter` et
`jeux_question_retirer` (son auteur seulement, 200 par salon). L'hôte les passe à `creer` au lancement.

**Ajouter des niveaux** : toujours à la fin de la liste, le rang d'un niveau sert à ranger ses scores.

## Notre nid

Un seul foyer par duo, qu'on retrouve où on l'a laissé (`#nid=<salon>`). Il ne passe pas par `partie.ts` : pas de manche,
pas de fin. Code dans `src/jeux/nid`, écran dans `src/ecrans/Nid.tsx`.

| Fichier | Contenu |
| --- | --- |
| `catalogue.ts` | besoins, compétences, caractères, métiers, actions, gestes, meubles, envies, apparence |
| `maison.ts` | terrain, murs, chemins, place des meubles |
| `logique.ts` | règles pures : `creer`, `agir`, `tic`, `presence` |
| `dessin.ts`, `Scene.tsx` | rendu en perspective sur un canvas, sans image |
| `src/noyau/foyer.ts` | qui fait passer le temps, échanges, sauvegarde |

- **Temps** : à vitesse normale, une minute du jeu par demi-seconde ; la plus lente des deux vitesses choisies gagne. Une
  semaine du jeu compte pour un an. Le temps ne passe que si quelqu'un joue. L'absent vit sa vie en autonomie.
- **Un seul appareil mène** : le premier arrivé fait passer le temps et envoie les différences ; s'il s'en va, l'autre
  prend la suite avec sa copie. Page cachée = parti.
- **Sauvegarde** : toutes les 20 secondes et en partant, dans `jeux_mondes`. `jeux_monde_sauver` n'accepte qu'une suite
  directe de ce qu'il a (`sid`, `n`, `lignee`) : deux copies ne peuvent pas s'écraser. Une copie de la veille est gardée.
  Tant que le foyer n'a pas pu être lu, rien ne démarre.
- **Album** : `jeux_souvenirs` garde chaque souvenir, sans jamais le réécrire.
- **Faire évoluer** : les sauvegardes durent des mois. Ne jamais renommer un identifiant du catalogue ; pour changer la
  forme de l'état, augmenter `format` et convertir les anciennes dans `creer`.

En local : `/jeux/?demo=hote&nid` et `/jeux/?demo=invite&nid`.

## Lancer et tester

```bash
npm install
npm run dev
npm test        # règles, synchronisation, et un robot qui prouve que chaque niveau se termine
```

Pour jouer seul en local, sans compte ni serveur, ouvrir deux fenêtres du même navigateur :
`http://localhost:5173/jeux/?demo=hote` et `http://localhost:5173/jeux/?demo=invite`. La démo n'existe pas en ligne.

Base de données : `supabase/tests/isolation_jeux.sql` (lancé par `supabase/tests/lancer.sh`).

## Mise en ligne (22/12/2026)

- Migration `20261222190000_jeux_coop.sql` puis `20261222200000_jeux_echecs.sql` : appliquées. `20261223030000_jeux_questions.sql` : appliquée le 23/12.
- `20261223234500_jeux_mondes.sql` (Notre nid) : appliquée le 24/12.
- Projet Vercel `jeux` (Root Directory `apps/jeux`, « Vercel Authentication » désactivée), servi par le portail depuis
  `jeux-phi.vercel.app`.
- Ligne `jeux` dans `portail_apps` : c'est elle qui fait apparaître l'appli, le bouton « Jouer » et les invitations.

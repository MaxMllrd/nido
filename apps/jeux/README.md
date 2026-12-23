# Nido Jeux

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#nido-jeux-dix-jeux-à-deux). Ici : le détail de Nido Jeux. Tâches : [docs/taches/jeux.md](../../docs/taches/jeux.md).

Dix petits jeux coopératifs pour deux personnes, chacune sur son appareil. On joue avec un ami du Social ou un membre
de ses groupes. S'y ajoutent les **échecs**, l'un contre l'autre ou seul contre l'ordinateur. Adresse : `/jeux/`.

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

- Migration `20261222190000_jeux_coop.sql` puis `20261222200000_jeux_echecs.sql` : appliquées. `20261223010000_jeux_questions.sql` : à appliquer.
- Projet Vercel `jeux` (Root Directory `apps/jeux`, « Vercel Authentication » désactivée), servi par le portail depuis
  `jeux-phi.vercel.app`.
- Ligne `jeux` dans `portail_apps` : c'est elle qui fait apparaître l'appli, le bouton « Jouer » et les invitations.

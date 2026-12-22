# Nido Jeux (jeux à deux)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Échecs**, seul contre l'ordinateur (quatre forces) ou à deux, avec ou sans pendule (demande de Max, 22/12). Appliquer
  la migration `20261222200000_jeux_echecs` avant la fusion.
- **Images des applis Jeux, Recettes et Loisirs** dans le style des premières. Après la fusion, renseigner
  `portail_apps.miniature` (`/miniatures/<appli>.svg`).

## À faire

- **Essai à deux en ligne** : le temps réel n'a pas encore été vérifié avec deux vrais comptes.
- **Discuter à la voix** dans la partie (aujourd'hui : petits messages et réactions, ou un appel à côté).
- **Plus de niveaux** selon les jeux préférés, et des questions de quiz écrites par le couple.
- **Résultats vérifiés par le serveur** : aujourd'hui, le navigateur de l'hôte annonce la victoire.
- **Sons et musique**, avec un bouton pour couper.

## Terminé

- **Dix jeux coopératifs à deux** (PR 41 et 43, en ligne le 22/12) : Désamorceur, Deux Moitiés, Fil Rouge, Portails,
  Interrupteurs, Cuisine en panique, Miroir, Guide aveugle, Construis-le, Quiz de couple. Vignette dans le portail.

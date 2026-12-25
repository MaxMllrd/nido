# Parley (anglais)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

_(rien)_

## À faire

- Trouver un nouveau nom pour Parley (Max choisit), puis renommer l'appli, sa tuile dans le portail et son adresse.
- XP calculée côté serveur (S8 de Nido Core) : aujourd'hui le navigateur envoie lui-même l'XP gagnée à `parley_award_game`, le serveur devrait la recalculer à partir de la partie.
- Supprimer la branche GitHub en trop `parley/enquetes-mission-adjoint` (copie de la PR 13, déjà fusionnée).
- Supprimer l'ancien secret Vault `parley_gemini_api_key` et la fonction `parley_get_gemini_key` s'ils existent encore en base (seulement avec l'accord de Max).

## Terminé

- **« Ne plus demander »** (demande de Max, PR 80, en ligne le 25/12) : sur les cartes « Ajoute ta clé Gemini » et « Changer de niveau ».
  Choix gardé dans les réglages du compte Nido, réversible dans Nido › Réglages › Notifications.
- Chaque joueur utilise sa propre clé Gemini (plus de clé commune), invitation à l'ajouter dans les réglages de Nido (PR 2). Clé rangée côté serveur depuis le 21/12 (fonction `parley-ai`).
- Profils Parley visibles seulement par les membres de son groupe (étape 4 de Nido Core, migration `parley_profils_et_projets`, appliquée le 21/12).
- Mission de l'enquête affichée en permanence, en anglais et en français (PR 13).
- Écran d'enquête en 2 colonnes sur ordinateur : mission, suspects et adjoint à gauche, discussion à droite (PR 13).
- Adjoint IA « Sergeant Parker » qui résume ce qu'ont dit les 3 suspects, relève les contradictions et propose des pistes, sans connaître la vérité (PR 13).
- Le serveur a raison : profil, parties et lexique relus régulièrement et après chaque écriture (PR 20).
- Trophées Parley liés au social : première enquête, coupable démasqué, moins de 10 questions, 5 questions ou moins, 10 enquêtes, 7 jours de suite, attribués par le serveur (PR 27).

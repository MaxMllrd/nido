# Nido Recettes (TikTok)

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Liste de courses** (demande de Max, 22/12) : onglet « 🛒 Courses ». On choisit des recettes (bouton « Ajouter aux
  courses » sur une fiche, ou menu de l'onglet), chacune avec son nombre de personnes ; les ingrédients sont fusionnés
  d'une recette à l'autre (pluriels, accents, « gousses d'ail » = ail, kg/g, cl/ml, cuillères) et additionnés, rangés
  par rayon, à cocher ; articles en plus ; « Copier la liste ». Liste privée, sur le serveur (table `recettes_courses`).
  **Avant la fusion : migration `20261222120000_recettes_courses` à appliquer (clic de Max).** Sans elle, la liste reste
  sur l'appareil.

## À faire

- **Vérifier depuis les serveurs Supabase** : la lecture TikTok (page, sous-titres, vidéo) marche en local, et la
  fonction est déployée ; reste à l'essayer en ligne avec un vrai TikTok (TikTok peut bloquer certains serveurs).
- **Carrousels photo** : envoyer les photos du carrousel à l'IA (aujourd'hui seulement leur texte).
- **Transcrire l'audio quand TikTok ne fournit pas de sous-titres** : télécharger le son et le faire écouter
  à l'IA (Gemini accepte l'audio). Plus fragile et plus lourd : à faire après le premier essai réel.
- **Partager depuis l'iPhone** : raccourci iOS « Envoyer à Nido Recettes » (une appli web n'a pas de bouton Partager).
- **Panier Carrefour** (idée de Max, 21/12) : Jow et Leclerc n'ont pas d'accès public. Carrefour Agent Connect
  (MCP, bêta sur sélection) permettrait un bouton « Ajouter au panier Carrefour » dans Nido. En attendant : le
  connecteur Carrefour de Claude remplit le panier depuis la conversation.
- **Liste de courses partagée** : partager la liste de courses avec le foyer (Léa), modifiable à deux.
- **Autres sources** : Instagram Reels, YouTube Shorts, pages de recettes classiques.

## Terminé

- **Premier prototype** (PR 34, en ligne le 21/12 via la mise en prod groupée PR 35) : lien TikTok → description + sous-titres TikTok → recette par l'IA
  (clé via le relais, ou IA locale) → PDF, rangement dans Documents, liste « Mes recettes ».
  + (21/12, demande de Max) la vidéo elle-même part à l'IA branchée : 8 images tirées de la vidéo, l'IA choisit la
  photo du plat ; document = titre et photo, ingrédients, puis étapes ; bouton « Copier le texte ».
  + (21/12) nombre de personnes réglable : règle de 3 avec arrondis (quarts pour ce qui se coupe, unités pour les œufs,
  grammes proportionnels aux arrondis).

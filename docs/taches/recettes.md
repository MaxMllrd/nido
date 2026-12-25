# Nido Recettes

> Tâches de Nido, reprises dans le [README](../../README.md#tâches-en-cours-et-à-venir). Mode d’emploi : [LISEZMOI.md](LISEZMOI.md).

## En cours

_(rien)_

## Mise en prod

- **Panne du 25/12** (signalée par Max) : le service de lecture répondait « erreur 502 » sur des liens TikTok
  (journaux Supabase, 15h31 et 15h32). Cause probable : TikTok refuse sa page aux serveurs de Supabase. Correctif :
  si la page est refusée, on passe par l'oEmbed public de TikTok (description et auteur) au lieu d'abandonner ;
  message clair sinon ; chaque échec est tracé dans les journaux de la fonction (étape et code HTTP, sans adresse).
  **Mise en ligne : redéployer la fonction `recettes-tiktok`** (pas de migration, pas de Vercel).

## À faire

- **Vérifier depuis les serveurs Supabase** : la lecture TikTok (page, sous-titres, vidéo) marche en local, et la
  fonction est déployée ; reste à l'essayer en ligne avec un vrai TikTok (TikTok peut bloquer certains serveurs).
- **Transcrire l'audio quand TikTok ne fournit pas de sous-titres** : télécharger le son et le faire écouter
  à l'IA (Gemini accepte l'audio). Plus fragile et plus lourd : à faire après le premier essai réel.
- **Partager depuis l'iPhone** : raccourci iOS « Envoyer à Nido Recettes » (une appli web n'a pas de bouton Partager).
- **Panier Carrefour** (idée de Max, 21/12) : Jow et Leclerc n'ont pas d'accès public. Carrefour Agent Connect
  (MCP, bêta sur sélection) permettrait un bouton « Ajouter au panier Carrefour » dans Nido. En attendant : le
  connecteur Carrefour de Claude remplit le panier depuis la conversation.
- **Partager depuis Android** : déclarer l'appli comme cible de partage (PWA « share_target »).

## Terminé

- **Pont avec Nido Courses** (demande de Max ; PR 65, en ligne le 23/12) : l'onglet Courses quitte Recettes ; chaque recette a un bouton
  « Envoyer dans Courses », et Courses permet de changer le nombre de personnes ou d'enlever la recette. Aucune migration.
- **En ligne le 23/12** : PR 53, avec la mise en prod groupée du 23/12 ; détail dans les lignes qui suivent.
- **Chantier de nuit du 23/12** (go de Max) : une seule PR, trois nouveautés. Migration
  `20261223020000_recettes_sources_partage`, fonction `recettes-tiktok` redéployée.
  - **Autres sources** : Shorts YouTube (titre, description, sous-titres, miniature), Reels Instagram (légende et
    image, depuis la page « embed » publique), sites de recettes (recette schema.org lue telle quelle : Marmiton,
    750g, CuisineAZ… ; sinon le texte de l'article). Les sites sont ouverts avec des garde-fous (https, pas d'adresse
    IP ni de réseau interne, chaque redirection vérifiée). YouTube et Instagram ne donnent pas la vidéo elle-même.
  - **Carrousels photo TikTok** : les photos (jusqu'à 10) partent à l'IA, qui choisit la photo du plat.
  - **Liste de courses partagée** : sur l'onglet Courses, « 👤 Ma liste » ou la liste d'un groupe Nido (le foyer),
    lue et modifiée par tous ses membres, en direct. Chaque recette ajoutée garde une copie de ses ingrédients (les
    recettes restent privées) ; une écriture n'écrase jamais celle de l'autre (version).
  - À vérifier en ligne : YouTube et Instagram bloquent parfois les serveurs ; pas pu les essayer d'ici.
- **Liste de courses** (demande de Max, 22/12 ; PR 37, en ligne le 22/12) : onglet « 🛒 Courses ». On choisit des recettes (bouton « Ajouter aux
  courses » sur une fiche, ou menu de l'onglet), chacune avec son nombre de personnes ; les ingrédients sont fusionnés
  d'une recette à l'autre (pluriels, accents, « gousses d'ail » = ail, kg/g, cl/ml, cuillères) et additionnés, rangés
  par rayon, à cocher ; articles en plus ; « Copier la liste ». Liste privée, sur le serveur (table `recettes_courses`).
- **Premier prototype** (PR 34, en ligne le 21/12 via la mise en prod groupée PR 35) : lien TikTok → description + sous-titres TikTok → recette par l'IA
  (clé via le relais, ou IA locale) → PDF, rangement dans Documents, liste « Mes recettes ».
  + (21/12, demande de Max) la vidéo elle-même part à l'IA branchée : 8 images tirées de la vidéo, l'IA choisit la
  photo du plat ; document = titre et photo, ingrédients, puis étapes ; bouton « Copier le texte ».
  + (21/12) nombre de personnes réglable : règle de 3 avec arrondis (quarts pour ce qui se coupe, unités pour les œufs,
  grammes proportionnels aux arrondis).

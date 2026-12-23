# Nido Recettes

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#nido-recettes-de-tiktok-à-lassiette). Ici : le détail de Nido Recettes. Tâches : [docs/taches/recettes.md](../../docs/taches/recettes.md).

On colle le lien d'un TikTok (vidéo ou carrousel photo), d'un Short YouTube, d'un Reel Instagram ou d'une page de
recette, l'appli en tire la recette (ingrédients, quantités, étapes) avec l'IA de la personne,
puis on la télécharge en PDF ou on la range dans les Documents Nido. Si la vidéo n'est pas une recette, l'IA dit ce
que c'est et en fait un résumé. Adresse : `/recettes/`.

## Comment ça marche

1. **Lecture du lien** : Edge Function `supabase/functions/recettes-tiktok` (ces sites refusent les appels du navigateur).
   Autres sources (`sources.ts`) : Shorts YouTube (page publique : titre, description, sous-titres ; miniature),
   Reels Instagram (page « embed » publique : légende, image), sites de recettes (recette schema.org si le site en
   publie une, sinon le texte de l'article ; https seulement, pas d'adresse IP ni de réseau interne, adresse IP
   réelle vérifiée à chaque redirection). `/recettes-tiktok/images` passe au navigateur les photos d'un carrousel
   TikTok, la photo d'un site, l'image d'un Reel ou la miniature d'un Short ; le navigateur les réduit pour l'IA.
   Pour TikTok :
   Elle lit la page publique de la vidéo : description, auteur et, quand TikTok en fournit, les **sous-titres
   automatiques** (ce qui est dit dans la vidéo). Seules les adresses TikTok sont ouvertes. Pas d'accès officiel :
   si TikTok change sa page, on garde au moins la description (oEmbed), et la personne peut coller du texte à la main.
2. **Images de la vidéo** : la même fonction (`/recettes-tiktok/video`) passe le fichier MP4 (version H.264 la plus
   légère) au navigateur, qui en tire 8 images (`src/lib/images.ts`). Elles partent à l'IA avec le texte : elle y voit
   les ingrédients montrés et les textes à l'écran, et choisit l'image qui montre le mieux le plat fini. Cette image,
   recadrée en carré, devient la photo de la recette (fiche, PDF, « Mes recettes »). Une IA sans vision reçoit le
   texte seul.
3. **IA** : la clé rangée dans Nido (Gemini, Mistral, OpenAI ou Anthropic) via l'Edge Function `ia-relais` (la clé
   ne quitte jamais le serveur), ou l'IA locale choisie dans l'onglet IA du portail (Ollama, LM Studio).
   Consigne et lecture de la réponse : `src/lib/recette.ts`.
4. **Document** : PDF fabriqué dans le navigateur avec jsPDF (`src/lib/pdf.ts`), chargé seulement au premier PDF : titre et photo, puis les
   ingrédients, puis les étapes. Bouton « Copier le texte » pour la même chose en texte simple.
6. **Nombre de personnes** (`src/lib/portions.ts`) : règle de 3 avec arrondis de cuisine. Ce qui se coupe au quart
   près (¼, ½, ¾, 1…), jamais 0 ; œufs, pincées, sachets à l’unité ; poids et volumes proportionnels aux arrondis
   des ingrédients qui se coupent (bornés à ±25 % de la règle de 3), puis arrondis (5 g, 10 g, 0,5 cl…).
5. **Mes recettes** : table privée `recettes_fiches` (migration `20261221140000_recettes_fiches.sql`), relue sur le
   serveur après chaque écriture (`src/lib/serveur.ts`). Le PDF rangé va dans `core_documents` (module `perso`,
   dossier « Recettes »).
7. **Courses** (`src/lib/courses.ts`, `src/lib/listeCourses.ts`, `src/composants/Courses.tsx`) : recettes choisies
   avec leur nombre de personnes, ingrédients regroupés par nom normalisé (accents, pluriels, mots de liaison,
   synonymes) et additionnés par famille d'unité (g, ml, cuillères, pièces), rangés par rayon. Table privée
   `recettes_courses` (une ligne par personne, migration `20261222120000_recettes_courses.sql`) ; tant qu'elle
   n'existe pas, la liste est gardée dans le navigateur. **Liste du foyer** : table `recettes_courses_groupe`, une
   par groupe Nido (`core_groupes`), lue et modifiée par ses membres (un lecteur lit seulement), en direct
   (Realtime). Chaque recette y garde une copie de ses ingrédients ; l'appli écrit seulement si la version n'a pas
   changé depuis sa lecture, sinon elle relit et rejoue la modification (rien n'est écrasé).

Raccourci : `/recettes/?url=<lien>` lance l'analyse tout seul (pour un raccourci iOS ou un partage).

## Lancer et tester

```bash
npm install
npm run dev     # http://localhost:5173/recettes/
npm test        # lecture de la réponse de l'IA, liens, PDF
deno test supabase/functions/recettes-tiktok   # depuis la racine du dépôt
```

## Mise en ligne (faite le 21/12/2026)

1. Appliquer la migration `20261221140000_recettes_fiches.sql`.
2. Déployer l'Edge Function `recettes-tiktok` (vérification JWT activée).
3. Créer le projet Vercel `recettes` (Root Directory `apps/recettes`, « Vercel Authentication » désactivée),
   puis ajouter `/recettes` dans `apps/portail/vercel.json` et la ligne dans `portail_apps` (catégorie `maison`).

Le portail sert l'appli depuis `recettes-mx-m6.vercel.app`.

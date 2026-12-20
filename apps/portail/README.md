# dIAy

Logiciel pour concevoir et fabriquer ses meubles le plus simplement possible : tu dis « je veux un meuble de X × Y × Z avec des planches de telle épaisseur » (ou tu donnes l'espace à remplir entre deux murs), et dIAy dessine le plan coté, calcule les pièces à couper, les place sur les panneaux, prépare la liste d'achat et te donne le guide de fabrication et d'assemblage étape par étape.

dIAy est un **logiciel Windows** (installateur .msi / .exe généré automatiquement par GitHub). Tes projets et tes prix se **synchronisent automatiquement** entre tes appareils grâce à un compte Supabase. Le même code tourne aussi dans un navigateur, ce qui permettra de l'ouvrir sur iPhone.

Installation et synchro : voir [docs/SYNCHRO.md](docs/SYNCHRO.md).

## Ce que fait la version actuelle (MVP)

- **Deux façons de partir** : les cotes du meuble que tu veux (largeur, hauteur, profondeur), ou un espace à remplir entre deux murs (3 largeurs, 2 hauteurs, jeu de pose, alerte si les murs ne sont pas d'équerre).
- **Matériau et épaisseur séparés** : tu choisis le matériau (MDF, contreplaqué, okoumé, chêne…) puis l'épaisseur parmi celles vendues, ou une épaisseur libre. Les étagères suivent le matériau du meuble par défaut, et peuvent avoir leur propre matériau et épaisseur.
- **Caisson / bibliothèque paramétrique** : épaisseur des panneaux, fond en feuillure, en rainure, vissé ou sans fond, côtés qui englobent ou dessus qui couvre, socle, montants verticaux, étagères fixes (bout à bout ou en rainure) ou mobiles sur taquets, chants en façade. Chaque choix modifie les cotes des pièces.
- **Contrôles** : flèche des étagères trop longues, pièce plus grande que le panneau, meuble plus profond que la niche, fixation murale conseillée.
- **Plan 2D coté** : vue de face avec les vides intérieurs, coupe de côté avec le fond et les étagères. Imprimable.
- **Guide de fabrication** : préparation, débit, usinages (feuillures, rainures, perçages des taquets avec leurs cotes), chants, ponçage, montage à blanc, assemblage dans le bon ordre avec contrôle des diagonales, finition, pose. Avec l'outillage de chaque étape.
- **Liste de débit** : repère, cotes finies, quantité, matière, sens du fil, chants, notes d'usinage. Export CSV et impression / PDF.
- **Calepinage** : placement en coupes guillotine sur les formats de panneaux, avec trait de scie, délignage et respect du fil. Pourcentage de chute par panneau.
- **Liste d'achat avec taux de perte** : nombre de panneaux, rouleaux de chant, boîtes de vis, taquets…, avec le coût estimé. Liste copiable pour le téléphone.
- **Atelier** : matériaux, épaisseurs, formats et prix modifiables (pré-remplis avec des prix indicatifs), avec un bouton 🔎 qui ouvre la recherche du produit sur Leroy Merlin.
- **Projets** : plusieurs projets, variantes, sauvegarde automatique, export et import d'un fichier `.diay.json`.
- **Synchronisation** : compte Supabase (schéma `diay`), envoi après chaque modification, mises à jour en direct, fonctionne aussi sans réseau puis rattrape.

## Lancer en local

```bash
npm install
npm run desktop        # logiciel en mode développement (Rust requis)
npm run desktop:build  # installateur dans src-tauri/target/release/bundle/
npm run dev            # version navigateur, http://localhost:5173
npm test               # tests du moteur de calcul et de la synchro
```

## Version navigateur (iPhone)

Le dossier `dist/` (`npm run build`) est un site statique. Hébergé sur Netlify, Vercel ou Cloudflare Pages (gratuits même avec un dépôt privé), il donne accès à dIAy depuis l'iPhone, avec le même compte et les mêmes projets.

## Organisation du code

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) pour la structure et la feuille de route.

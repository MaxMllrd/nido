# dIAy

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#diay-la-menuiserie). Ici : le détail de dIAy, qui vit dans le même dossier que le portail (décrit dans [docs/PORTAIL.md](docs/PORTAIL.md)). Tâches : [docs/taches/diay.md](../../docs/taches/diay.md).

Logiciel pour concevoir et fabriquer ses meubles le plus simplement possible : tu dis « je veux un meuble de X × Y × Z avec des planches de telle épaisseur » (ou tu donnes l'espace à remplir entre deux murs), et dIAy dessine le plan coté, calcule les pièces à couper, les place sur les panneaux, prépare la liste d'achat et te donne le guide de fabrication et d'assemblage étape par étape.

dIAy est un **logiciel Windows** (installateur .msi / .exe généré automatiquement par GitHub). Tes projets et tes prix se **synchronisent automatiquement** entre tes appareils grâce à un compte Supabase. Le même code tourne aussi dans un navigateur, ce qui permettra de l'ouvrir sur iPhone.

Installation et synchro : voir [docs/SYNCHRO.md](docs/SYNCHRO.md).

## Ce que fait la version actuelle (MVP)

- **Mode simple ou mode complet** (choix gardé sur l'appareil) : le mode simple propose des modèles prêts à adapter (bibliothèque, commode, buffet, armoire, meuble TV, chevet) et quelques choix (bois, colonnes, étagères, façades, style classique, arrondi ou incliné, au sol, sur socle ou sur pieds). Le mode complet règle chaque colonne (largeur fixée ou partagée), chaque étagère (nombre et hauteur), chaque tiroir (hauteurs égales, plus hautes en bas ou sur mesure) et les coins arrondis du dessus.
- **Adapter à la pièce** (dans les deux modes) : plafond en pente (côté bas, hauteur côté bas ; tout le meuble est coupé à l'angle, portes en trapèze, étagères retirées là où la place manque), niche en pente (option « suivre la pente »), encoche pour la plinthe du mur avec conseil de socle.
- **Deux façons de partir** : les cotes du meuble que tu veux (largeur, hauteur, profondeur), ou un espace à remplir entre deux murs (3 largeurs, 2 hauteurs, jeu de pose, alerte si les murs ne sont pas d'équerre).
- **Matériau et épaisseur séparés** : tu choisis le matériau (MDF, contreplaqué, okoumé, chêne…) puis l'épaisseur parmi celles vendues, ou une épaisseur libre. Les étagères suivent le matériau du meuble par défaut, et peuvent avoir leur propre matériau et épaisseur.
- **Caisson / bibliothèque paramétrique** : épaisseur des panneaux, fond en feuillure, en rainure, vissé ou sans fond, côtés qui englobent ou dessus qui couvre, socle, montants verticaux, étagères fixes (bout à bout ou en rainure) ou mobiles sur taquets, chants en façade. Chaque choix modifie les cotes des pièces.
- **Portes et tiroirs** : pour chaque colonne, ouverte, porte, tiroirs, ou tiroirs en bas et porte au-dessus ; façades en applique ou encastrées. Une colonne de plus de 60 cm reçoit deux portes. Les tiroirs (caisson, fond, façade) sont calculés pour des coulisses à billes sortie totale de la bonne longueur, les charnières Ø35 (applique, demi-applique ou encloisonnées) sont comptées selon la hauteur des portes, et le guide explique le perçage et le réglage. Dans l'aperçu 3D, on touche une porte ou un tiroir pour l'ouvrir.
- **Contrôles** : flèche des étagères trop longues, pièce plus grande que le panneau, meuble plus profond que la niche, fixation murale conseillée.
- **Plan 2D coté** : vue de face avec les vides intérieurs, coupe de côté avec le fond et les étagères. Imprimable.
- **Guide de fabrication** : préparation, débit, usinages (feuillures, rainures, perçages des taquets avec leurs cotes), chants, ponçage, montage à blanc, assemblage dans le bon ordre avec contrôle des diagonales, finition, pose. Avec l'outillage de chaque étape.
- **Liste de débit** : repère, cotes finies, quantité, matière, sens du fil, chants, notes d'usinage. Export CSV et impression / PDF.
- **Calepinage** : placement en coupes guillotine sur les formats de panneaux, avec trait de scie, délignage et respect du fil. Pourcentage de chute par panneau.
- **Liste d'achat avec taux de perte** : nombre de panneaux, rouleaux de chant, boîtes de vis, taquets…, avec le coût estimé. Liste copiable pour le téléphone.
- **Atelier** : matériaux, épaisseurs, formats et prix modifiables (pré-remplis avec des prix indicatifs), avec un bouton 🔎 qui ouvre la recherche du produit sur Leroy Merlin.
- **Projets** : plusieurs projets, variantes, sauvegarde automatique, export et import d'un fichier `.diay.json`.
- **Stock** : panneaux entiers, chutes, quincaillerie et consommables. Le calepinage utilise d'abord le stock (chutes en premier), la liste d'achat déduit ce que tu as déjà, et deux boutons mettent le stock à jour après les courses et après la fabrication.
- **Synchronisation** : compte Supabase (schéma `diay`), envoi après chaque modification, mises à jour en direct, fonctionne aussi sans réseau puis rattrape.

## Lancer en local

```bash
npm install
npm run desktop        # logiciel en mode développement (Rust requis)
npm run desktop:build  # installateur dans src-tauri/target/release/bundle/
npm run dev            # version navigateur, http://localhost:5173
npm test               # tests du moteur de calcul et de la synchro
```

## Site (iPhone, partout)

La même appli est publiée sur <https://diay-ten.vercel.app> (Vercel, gratuit), avec le même compte et les mêmes projets : voir [docs/SITE.md](docs/SITE.md).

## Organisation du code

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) pour la structure et la feuille de route.

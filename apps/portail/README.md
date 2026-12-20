# dIAy

Application web pour concevoir des meubles d'atelier le plus simplement possible : tu donnes l'espace disponible et la matière, dIAy calcule les pièces à couper, les place sur les panneaux et prépare la liste d'achat.

Elle s'utilise dans le navigateur sur PC comme sur iPhone, s'installe comme une appli (« Ajouter à l'écran d'accueil ») et fonctionne hors connexion à l'atelier.

## Ce que fait la version actuelle (MVP)

- **Niche entre deux murs** : largeur en haut, au milieu et en bas, hauteur à gauche et à droite, profondeur, jeu de pose. Le meuble prend la plus petite cote, et dIAy prévient quand les murs ne sont pas d'équerre.
- **Caisson / bibliothèque paramétrique** : épaisseur des panneaux, fond en feuillure, en rainure, vissé ou sans fond, côtés qui englobent ou dessus qui couvre, socle, montants verticaux, étagères fixes (bout à bout ou en rainure) ou mobiles sur taquets, chants en façade. Chaque choix modifie les cotes des pièces.
- **Contrôles** : flèche des étagères trop longues, pièce plus grande que le panneau, meuble plus profond que la niche, fixation murale conseillée.
- **Liste de débit** : repère, cotes finies, quantité, matière, sens du fil, chants, notes d'usinage. Export CSV et impression / PDF.
- **Calepinage** : placement en coupes guillotine sur les formats de panneaux, avec trait de scie, délignage et respect du fil. Pourcentage de chute par panneau.
- **Liste d'achat avec taux de perte** : nombre de panneaux, rouleaux de chant, boîtes de vis, taquets…, avec le coût estimé. Liste copiable pour le téléphone.
- **Atelier** : formats et prix modifiables (catalogue personnel, pré-rempli avec des prix indicatifs).
- **Projets** : plusieurs projets, variantes, sauvegarde automatique sur l'appareil, export et import d'un fichier `.diay.json` pour passer d'un appareil à l'autre.

## Lancer en local

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests du moteur de calcul
npm run build    # version de production dans dist/
```

## Mettre en ligne

Le dossier `dist/` est un site statique : il peut être hébergé gratuitement sur Netlify, Vercel ou Cloudflare Pages (même avec un dépôt privé), en pointant la commande de build sur `npm run build` et le dossier de sortie sur `dist`.

## Organisation du code

Voir [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) pour la structure et la feuille de route.

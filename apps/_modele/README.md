# Modèle d'appli Nido

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : le modèle à copier pour créer une appli.

Point de départ pour créer une nouvelle appli dans Nido. **Ne modifie pas ce dossier : copie-le.**

```bash
cp -r apps/_modele apps/mon-appli
```

Puis, dans `apps/mon-appli` :

1. `package.json` : remplace `"name": "modele"` par le nom de ton appli.
2. `vite.config.ts` et `vercel.json` : remplace `/modele/` par l'adresse de ton appli (ex. `/cuisine/`).
3. `index.html` : change le titre et `data-app="modele"` par l'id de ton appli.
4. `npm install` puis `npm run dev` pour la voir sur ton ordi.

Ce que le modèle sait déjà faire :

- **Connexion commune** : la même session que le portail (`src/lib/supabase.ts`). Si la personne n'est pas connectée, elle est renvoyée vers la page de connexion du portail puis ramenée ici.
- **Thème et profil** : le kit commun (`/ateliers/kit.js`, servi par le portail) pose le thème clair/sombre et la couleur choisis dans les réglages, et affiche la barre du haut avec le bouton d'accueil.
- **Prénom** : `Ateliers.displayName()` (voir `src/lib/nido.ts`).

Les données de ton appli vont dans Supabase, dans des tables préfixées par l'id de l'appli (ex. `cuisine_recettes`), avec des règles RLS. Le SQL va dans `supabase/migrations/` à la racine du dépôt. Voir `CONTRIBUTING.md`.

# Parley – apprendre l'anglais en jouant avec une IA

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#parley-langlais). Ici : le détail de Parley. Tâches : [docs/taches/parley.md](../../docs/taches/parley.md).

PWA (React + Vite + TypeScript) · Supabase (comptes, base, Edge Function) · Gemini API (offre gratuite).

## Jeux (V1)
- **L'Interrogatoire** : 3 suspects, une phrase fautive est mal comprise et crée de fausses pistes. La mission (anglais + français) reste affichée pendant toute l'enquête, et l'adjoint (Sergeant Parker, IA) résume ce qu'a dit chaque suspect avant l'accusation (action `deputy_summary` de la fonction `parley-ai`).
- **Le Traducteur saboteur** : repérer 1 à 3 erreurs glissées dans une traduction.
- **Survie** : objectif à atteindre, chrono + jauge de patience.

Plus : test de positionnement adaptatif (CECRL), bilan de fin de partie, lexique avec révision espacée, progression par compétence et domaine, XP / séries / tableau duo, bibliothèque de scénarios (ajout via l'IA à partir d'une idée).

## Structure
- `src/` : l'appli (écrans dans `screens/`, jeux dans `games/`, logique dans `lib/`)
- `supabase/functions/parley-ai/` (racine du dépôt) : Edge Function qui appelle Gemini (prompts système dans `prompts.ts`)
- `supabase/migrations/` (racine du dépôt) : schéma de la base

## Dév local
```bash
npm install
npm run dev
```

## Déploiement
Vercel (framework Vite, build `npm run build`, dossier `dist`). Parley est servi sous https://diay-ten.vercel.app/anglais/ (portail Nido, `apps/portail`) via une réécriture Vercel vers ce projet. Base : projet Supabase partagé des ateliers, tables `parley_*`, Edge Function `parley-ai`. Chaque joueur utilise sa propre clé Gemini, enregistrée dans Nido › Réglages › Clés API (coffre-fort Supabase, lue par la fonction via `portail_get_api_key_for`) ; jamais dans le front.

<!-- Note de déploiement (21/12/2026) : relance le build Vercel après le transfert du dépôt dans Nido-LM (2e essai, après reconnexion). -->

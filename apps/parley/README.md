# Parley – apprendre l'anglais en jouant avec une IA

PWA (React + Vite + TypeScript) · Supabase (comptes, base, Edge Function) · Gemini API (offre gratuite).

## Jeux (V1)
- **L'Interrogatoire** : 3 suspects, une phrase fautive est mal comprise et crée de fausses pistes.
- **Le Traducteur saboteur** : repérer 1 à 3 erreurs glissées dans une traduction.
- **Survie** : objectif à atteindre, chrono + jauge de patience.

Plus : test de positionnement adaptatif (CECRL), bilan de fin de partie, lexique avec révision espacée, progression par compétence et domaine, XP / séries / tableau duo, bibliothèque de scénarios (ajout via l'IA à partir d'une idée).

## Structure
- `src/` : l'appli (écrans dans `screens/`, jeux dans `games/`, logique dans `lib/`)
- `supabase/functions/ai/` : Edge Function qui appelle Gemini (prompts système dans `prompts.ts`)
- `supabase/migrations/` : schéma de la base

## Dév local
```bash
npm install
npm run dev
```

## Déploiement
Vercel (framework Vite, build `npm run build`, dossier `dist`). La clé Gemini est stockée côté Supabase (Vault `gemini_api_key` ou secret Edge Function `GEMINI_API_KEY`), jamais dans le front.

# Nido

Le nid de nos petites applis : un portail web et une appli pour ordinateur qui les regroupent,
avec une seule connexion, des réglages partagés (thème, profil, clés API) et un bouton d'accueil commun.

Site : https://diay-ten.vercel.app

## Les applis

| Dossier | Appli | Techno | En ligne |
| --- | --- | --- | --- |
| [`apps/portail`](apps/portail) | Portail Nido + menuiserie dIAy, kit commun `/ateliers/` | Vite + React | `/` et `/#menuiserie` |
| [`apps/auto-diag`](apps/auto-diag) | Auto dIAg, diagnostic auto (OBD) | Flutter | `/mecanique/` |
| [`apps/parley`](apps/parley) | Parley, enquêtes pour pratiquer l'anglais | Vite + React | `/anglais/` |
| [`apps/recettes`](apps/recettes) | Nido Recettes : un TikTok → une recette en PDF | Vite + React | `/recettes/` (à venir) |
| [`apps/appli-mere`](apps/appli-mere) | Appli Nido pour Windows, Mac et Linux | Tauri | installeurs dans Releases |
| [`apps/_modele`](apps/_modele) | Point de départ pour créer une nouvelle appli | Vite + React | — |

## Le reste du dépôt

- [`supabase/`](supabase) : la base partagée par toutes les applis (projet `xekskwmyyafnjuumunqc`).
  `migrations/` = tout le schéma, une migration datée par changement (identique à ce qui est appliqué en production),
  `functions/` = Edge Functions, `sauvegarde/` = restauration de la base.
- [`.github/workflows/`](.github/workflows) : un workflow par appli, lancé seulement quand son dossier change,
  plus le ping quotidien qui garde Supabase actif et la sauvegarde nocturne.

## Comment c'est mis en ligne

Chaque appli web a son projet Vercel, dont le « Root Directory » pointe sur son dossier :

| Projet Vercel | Root Directory |
| --- | --- |
| `diay` (site principal, diay-ten.vercel.app) | `apps/portail` |
| `auto-diag-x798` | `apps/auto-diag` |
| `you-can-do-what-you-want-to-do` | `apps/parley` |

Le portail sert les autres sous son adresse (voir `apps/portail/vercel.json`).
Une pull request reçoit un aperçu en ligne ; une fusion dans `main` met en ligne.

## Sauvegarde

- Branche `sauvegarde` : mise à jour chaque nuit avec `main`, seulement si tous les contrôles sont verts.
- Étiquettes `sauvegarde-AAAA-MM-JJ` : une par semaine, les 8 dernières sont gardées.

## Travailler sur Nido

Lis [CONTRIBUTING.md](CONTRIBUTING.md) : branches, pull requests, et comment ajouter une appli.

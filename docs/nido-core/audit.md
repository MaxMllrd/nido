# Nido Core : audit et suivi

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#sécurité-et-vie-privée). Ici : les risques et le plan du socle. Tâches : [docs/taches/portail.md](../../docs/taches/portail.md).

Audit complet du 20/12/2026 (phase A) : [rapport détaillé](https://claude.ai/artifact/E7FN4LmVmspzeRg6cR3ssj).
Ce fichier garde la liste des risques et l'avancement du plan, à jour à chaque pull request.

## Architecture au moment de l'audit (20/12/2026)

- Un monodépôt, quatre applis (portail + dIAy, Auto dIAg, Parley, appli mère Tauri), un domaine `diay-ten.vercel.app`.
- Un projet Supabase gratuit (`xekskwmyyafnjuumunqc`) : Auth e-mail, PostgreSQL 17, Vault, Realtime, Storage, 2 Edge Functions.
- Pas de serveur à nous : les clients parlent à PostgreSQL ; la sécurité repose sur RLS et des fonctions SQL.
- Socle commun existant : compte unique (`diay.auth`), profil et préférences (`portail_profiles`), kit `/ateliers/`,
  coffre de clés API, catalogue d'applis, administration.
- Absents : groupes, partages, documents, MFA, export/suppression de compte, journal de sécurité, sauvegarde de la base.

## Risques

| # | Gravité | Risque | État |
| --- | --- | --- | --- |
| S1 | élevée | Appli mère : le site entier avait accès aux fichiers du dossier personnel, à tout service local, à l'installation de logiciels | corrigé en 0.3.0 : droits par page, fichiers limités à « Enregistrer sous », relais limité aux ports d'IA, CSP ; reste : une faille XSS sur l'accueil du portail garde les droits de l'accueil |
| S2 | élevée | Aucune sauvegarde de la base | corrigé : `sauvegarde-base.yml`, restauration d'essai chaque nuit ; en service depuis le 20/12 |
| S3 | moyenne | Clés API rendues en clair au navigateur ; Auto dIAg les garde aussi en clair en local | corrigé : relais `ia-relais` (PR 14) et migration `cles_api_cote_serveur` en ligne depuis le 21/12 ; la clé du portail ne sort plus du serveur. Une clé saisie seulement sur l'appareil y reste (choix de l'utilisateur) |
| S4 | moyenne | Inscription ouverte ; tables Parley lisibles par tout inscrit | progression Parley privée ; profils Parley visibles seulement par les membres de ses groupes depuis le 21/12 |
| S5 | moyenne | Bannissement IP appliqué par le client seulement | documenté ; le blocage réel reste `banned_until` |
| S6 | moyenne | Mot de passe 6 caractères, pas de protection fuites, pas de MFA | double authentification TOTP disponible pour tous, exigée pour administrer ; 10 caractères demandés par le portail ; minimum de 10 aussi côté Supabase ; protection contre les fuites abandonnée (offre payante) |
| S7 | moyenne | Installeurs non signés | à faire |
| S8 | faible | Triche Parley (XP modifiable) | à faire ; les trophées, eux, sont attribués par le serveur |
| S9 | faible | IP et sessions gardées sans limite, pas de page confidentialité | corrigé : durées réglables + purge nocturne pg_cron (PR 14) ; page Confidentialité (export, suppression, partages, durées) |
| S10 | faible | Ancienne clé Gemini commune encore dans le Vault | à supprimer avec l'accord de Max (suppression de donnée) |
| S11 | info | Fonctions de déclencheurs appelables par l'API | corrigé (`20261220211159_securite_etape1.sql`) |

## Plan

- [x] 0. Filet : migrations réelles dans `supabase/migrations/` (identiques à la production), sauvegarde chiffrée quotidienne
- [x] 1. Sécurisation : S1, S4 (partiel), S11, en-têtes de sécurité du site
- [x] 1 bis. Auth : double authentification (Réglages › Compte, écran de code à la connexion), administration réservée aux sessions aal2, mots de passe de 10 caractères
- [x] 2. Tests d'isolation RLS en CI (`supabase/tests/`, workflow « Base de données ») : 169 vérifications au 20/12, deux utilisateurs, anonyme, identifiant modifié, usurpation, admin, révocation, bannissement
- [x] 3a. Nido Core : groupes, invitations, partages, journal, export et suppression de compte (tables `core_*`, page Groupes, Réglages › Confidentialité) — voir [architecture.md](architecture.md)
- [x] 3b. Service documentaire commun (`core_documents` + bucket privé `documents` par propriétaire), corbeille, onglet Documents
- [ ] 4. Raccordement :
  - [x] Parley : profils visibles seulement par les membres de ses groupes (classement « Le duo »)
  - [x] dIAy : partage d'un projet en lecture seule avec un groupe, « Partagés avec moi » + copie ; la synchro ne lit que ses propres projets
  - [ ] Auto dIAg : documents du véhicule dans le service Documents
  - [ ] tables `portail_*` vers `admin` avec vues de compatibilité
- [ ] 5. Nouveaux modules, un à la fois : Nido Home, Resto, Sorties, Énergie, Finance (Loisirs + Moto fait le 21/12)

## Règles

- Migrations additives ; jamais de suppression de données sans accord écrit de Max.
- Toute policy RLS nouvelle arrive avec son test d'isolation.
- Aucune dépendance payante obligatoire (budget 0 €).

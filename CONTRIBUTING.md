# Travailler sur Nido

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](README.md). Ici : la façon de travailler sur le dépôt.

Ce guide est écrit pour les personnes **et** pour leur assistant IA (Claude ou autre) :
il doit pouvoir le suivre tel quel.

## Règles de base

1. **`main` = ce qui est en ligne.** On ne pousse jamais directement sur `main`, ni sur `sauvegarde`.
2. **Une branche par tâche**, nommée `<appli>/<sujet>` : `parley/mission-permanente`, `portail/onglet-admin`, `cuisine/premiere-version`.
3. **Une pull request pour fusionner.** Elle explique ce qui change et comment le tester. La CI doit être verte.
   L'autre personne relit avant la fusion.
4. **Fusion en « Squash and merge »**, puis on supprime la branche.
5. **Messages de commit** avec l'appli en préfixe : `parley: affiche la mission en permanence`.
6. **On ne touche qu'au dossier de son appli.** Si un changement concerne plusieurs applis ou le kit commun
   (`apps/portail/public/ateliers/`), on le dit clairement dans la PR.
   **L'appli de quelqu'un d'autre** (Homy est celle de Léa) : on définit la modification avec cette personne et on attend
   son accord avant d'y toucher. Une demande générale (« améliore tout ») ne suffit pas.

## Tenir le README et les tâches à jour

Le [README](README.md) décrit **tout** ce que fait Nido et porte toutes les tâches. Chaque pull request le garde juste :

1. **Tâches** : déplacer la tâche dans `docs/taches/<appli>.md` (« Terminé » avec le numéro de la PR si la fusion suffit à la
   mettre en ligne), y noter ce qui reste à faire, puis lancer `node scripts/taches.mjs`. Règles : [docs/taches/LISEZMOI.md](docs/taches/LISEZMOI.md).
2. **Fonctions** : si l'appli gagne, change ou perd une possibilité, corriger sa partie du README (en quelques mots, le détail
   va dans le README de l'appli).
3. Une fois par copie du dépôt, `node scripts/taches.mjs --installer` : la recopie des tâches se fait alors toute seule à chaque commit.

## Mise en production (Vercel)

Vercel gratuit = **100 mises en ligne par jour pour tout le compte**, et chaque fusion peut en coûter une par appli modifiée.
On les garde pour ce qui est fini.

1. **On développe et on vérifie en local** (`npm run dev`, tests, build : voir « Lancer une appli sur son ordi »).
2. **On pousse sur sa branche GitHub** autant qu'on veut : ça sauvegarde le travail et lance la CI,
   mais **ne déploie rien** (les `vercel.json` n'autorisent le déploiement que depuis `main`, pas d'aperçu Vercel).
3. **On fusionne dans `main` = on met en prod**, et seulement quand le sujet est fini et testé,
   ou quand Max ou Léa le demandent expressément. On regroupe plusieurs petites corrections dans une même fusion.
4. Une fusion qui ne touche que `docs/`, le README principal, la base ou les workflows ne redéploie aucun site (`ignoreCommand`).

## Sécurité

- Jamais de clé secrète dans le code : pas de clé `service_role`, pas de clé d'IA, pas de mot de passe, pas de fichier `.env`.
  Le dépôt est **public**. La seule clé autorisée est la clé Supabase « publishable » (déjà dans le code).
- Les clés d'IA des utilisateurs sont rangées par le portail dans Supabase (Vault), jamais dans git.
- Chaque table Supabase a des règles RLS : un utilisateur ne voit que ses données.
- Pas d'adresse e-mail personnelle dans le code. Dans GitHub, réglages > Emails : cocher
  « Keep my email addresses private » et « Block command line pushes that expose my email ».

## Le serveur a raison

Supabase est la source de vérité : ce qui est affiché est relu sur le serveur régulièrement et après chaque écriture.
Utiliser l'outil commun `src/lib/serveur.ts` (copie de `apps/_modele/src/lib/serveur.ts`) : voir [docs/serveur-verite.md](docs/serveur-verite.md).

## Ajouter une appli

1. Créer la branche `<appli>/premiere-version`.
2. Copier le modèle : `cp -r apps/_modele apps/<appli>` (l'id de l'appli : minuscules et tirets, ex. `cuisine`).
3. Suivre `apps/<appli>/README.md` : nom, adresse `/<appli>/`, titre.
4. Données : tables préfixées par l'id (`cuisine_recettes`), RLS activé, SQL dans
   `supabase/migrations/AAAAMMJJHHMMSS_<appli>_<sujet>.sql` (même numéro que la version appliquée par Supabase). Ne jamais modifier les tables d'une autre appli.
5. Optionnel : un workflow `.github/workflows/<appli>-ci.yml` sur le modèle de `parley-ci.yml`
   (avec `paths: ['apps/<appli>/**']` pour ne tourner que si l'appli change).
6. Créer sa liste `docs/taches/<appli>.md`, et l'ajouter dans le README (tableau des applis et description).
7. Ouvrir la pull request.
8. Après la fusion (fait par Max) : créer le projet Vercel (Root Directory `apps/<appli>`),
   ajouter la redirection dans `apps/portail/vercel.json`, appliquer la migration, et ajouter l'appli
   dans la table `portail_apps` pour qu'elle apparaisse dans le portail.

## Lancer une appli sur son ordi

| Appli | Commandes (depuis son dossier) |
| --- | --- |
| portail, parley, loisirs, recettes, courses, jeux, banque, memoire, homy, modèle | `npm install` puis `npm run dev` |
| auto-diag | `flutter pub get` puis `flutter run -d chrome` |
| appli-mere | `npm install` puis `npx tauri dev` |

## Publier les logiciels

- Logiciel dIAy : à chaque fusion qui touche `apps/portail`, ou à la demande (Actions > « dIAy – logiciels »).
- Auto dIAg : à chaque fusion qui touche `apps/auto-diag`, ou à la demande.
- Appli Nido : à la demande (Actions > « Appli mère ») ou avec une étiquette `nido-v<version>`.

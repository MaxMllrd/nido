# Installer dIAy et activer la synchronisation

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../../README.md#diay-la-menuiserie). Ici : l’installation et la synchronisation de dIAy. Tâches : [docs/taches/diay.md](../../../docs/taches/diay.md).

## 1. Installer le logiciel sur Windows

1. Sur GitHub, ouvre l'onglet **Actions** du dépôt, puis le dernier passage de **dIAy – logiciels Windows et Mac**.
2. En bas de la page, télécharge **dIAy-installateur-windows** (un fichier .zip).
3. Dézippe-le et lance `dIAy_x.y.z_x64-setup.exe` (ou le `.msi`).
4. Windows peut afficher « Windows a protégé votre ordinateur » parce que le logiciel n'est pas signé : clique sur **Informations complémentaires** puis **Exécuter quand même**.

Quand une version est publiée avec un tag (`v0.2.0`…), l'installateur est aussi disponible dans l'onglet **Releases**.

## 2. Préparer Supabase (une seule fois, déjà fait pour le projet auto-dIAg sauf l'étape 3)

Le même projet Supabase peut servir à plusieurs applis : dIAy range ses tables dans son propre schéma `diay`.

1. Dans Supabase, ouvre ton projet, puis **SQL Editor** > **New query**.
2. Colle le contenu de [`supabase/migrations/20261220081446_diay_init_schema.sql`](../../../supabase/migrations/20261220081446_diay_init_schema.sql) et clique sur **Run**.
3. Va dans **Project Settings** > **Data API** > **Exposed schemas**, ajoute `diay` à la liste et clique sur **Save**.
4. Toujours dans **Project Settings** > **API** (ou **Data API**), copie la **Project URL** et la clé **anon public**.
5. Facultatif : dans **Authentication** > **Sign In / Providers** > **Email**, tu peux désactiver « Confirm email » pour ne pas avoir à cliquer sur un lien de confirmation.

La clé « anon public » est faite pour être utilisée dans une appli : chaque utilisateur ne voit que ses propres données grâce aux règles du script. Ne colle jamais la clé « service_role » dans dIAy.

## 3. Se connecter dans dIAy

Le logiciel est déjà relié au projet Supabase de Max (`auto-dIAg`, schéma `diay`) : rien à coller.

1. Onglet **Atelier et compte** > **Compte et synchronisation**.
2. La première fois, saisis ton e-mail et un mot de passe et clique sur **Créer le compte**. Sur les autres appareils, clique sur **Se connecter** avec les mêmes identifiants.

Le badge en haut à droite indique l'état : **Synchronisé**, **Synchronisation…**, ou **Hors ligne**. Sans réseau, tu continues à travailler normalement, et tout est envoyé dès que la connexion revient.

## Comment ça marche

- Chaque modification est enregistrée tout de suite sur l'appareil, puis envoyée au serveur une à deux secondes après.
- Les autres appareils connectés la reçoivent en direct ; sinon ils la récupèrent à l'ouverture, au retour du réseau ou toutes les minutes.
- Si un même projet a été modifié sur deux appareils, la modification la plus récente l'emporte. Pour garder les deux versions, utilise **Dupliquer (variante)**.

## Pause du projet Supabase gratuit

Un projet Supabase gratuit se met en pause après 7 jours sans aucune activité (les données sont conservées, on le relance avec « Restore » dans le tableau de bord). Pour l'éviter, le workflow GitHub « Garder Supabase actif » appelle chaque matin la fonction `diay.ping()`. Il ne tourne qu'une fois le code fusionné sur la branche principale. Tu peux le lancer à la main depuis l'onglet Actions (« Run workflow »).

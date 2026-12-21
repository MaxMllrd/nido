# Sauvegarde et restauration de la base Nido

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#sauvegardes). Ici : comment relire ou restaurer une sauvegarde.

Chaque nuit, le workflow **Sauvegarde de la base** (`.github/workflows/sauvegarde-base.yml`) :

1. copie la base Supabase : schéma et données des applis (`public`, `diay`) et comptes (`auth.users`, `auth.identities`) ;
2. **restaure cette copie dans une base PostgreSQL vide** et vérifie que chaque table a le même nombre de lignes
   (si la restauration échoue, le workflow est rouge et GitHub t'envoie un e-mail) ;
3. chiffre le tout avec ta **clé publique age** et le garde 30 jours dans les artefacts du workflow.

Le dépôt est public : n'importe qui de connecté à GitHub peut télécharger l'artefact, mais il est illisible sans ta clé privée.

Pas dans la sauvegarde : les installeurs du bucket `logiciels` (refaits par la CI) et les clés API en clair
(le Vault est chiffré par une clé que Supabase garde ; après une restauration sur un autre projet, chacun ressaisit ses clés).

## Mise en route (une fois, par Max)

1. Créer la paire de clés sur ton ordinateur ([age](https://github.com/FiloSottile/age), gratuit, licence BSD) :
   ```sh
   age-keygen -o nido-sauvegarde.key     # affiche « Public key: age1… »
   ```
   Une clé post-quantique (`age-keygen -pq`, « age1pq1… ») marche aussi : le workflow installe age 1.4,
   et il faut age 1.3 ou plus récent sur l'ordinateur qui relit la sauvegarde.
   Range `nido-sauvegarde.key` dans ton gestionnaire de mots de passe **et** sur une clé USB. Sans elle, aucune sauvegarde n'est relisible.
   Elle ne va jamais dans GitHub.
2. Dans GitHub, `nido` > Settings > Secrets and variables > Actions > New repository secret :
   - `SAUVEGARDE_CLE_PUBLIQUE` = la ligne `age1…`
   - `SUPABASE_DB_URL` = dans Supabase, bouton **Connect** > **Session pooler** > l'URI `postgresql://postgres.xekskwmyyafnjuumunqc:[MOT-DE-PASSE]@…pooler.supabase.com:5432/postgres`
     avec le mot de passe de la base à la place de `[MOT-DE-PASSE]` (Project Settings > Database > Reset database password si tu l'as perdu).
3. Actions > Sauvegarde de la base > Run workflow, pour vérifier que c'est vert.

## Relire une sauvegarde

```sh
age -d -i nido-sauvegarde.key nido-base-2026-12-21.tar.age | tar -x
pg_restore --list applis.dump      # contenu
cat lignes.txt                     # nombre de lignes par table au moment de la copie
```

## Restaurer une seule table (ex. projets dIAy effacés par erreur)

Sur la base de production, avec la chaîne `SUPABASE_DB_URL` :

```sh
psql "$SUPABASE_DB_URL" -c 'create table diay.projects_restaure (like diay.projects including all)'
pg_restore --data-only -t projects -n diay -f - applis.dump | sed 's/COPY diay.projects /COPY diay.projects_restaure /' | psql "$SUPABASE_DB_URL"
# Comparer, recopier les lignes voulues dans diay.projects, puis supprimer diay.projects_restaure.
```

## Restaurer tout dans un nouveau projet Supabase

1. Créer le projet (gratuit), puis :
   ```sh
   pg_restore --data-only -d "$NOUVELLE_URL" comptes.dump                      # comptes d'abord
   pg_restore --no-owner --no-privileges -d "$NOUVELLE_URL" applis.dump        # applis ensuite
   psql "$NOUVELLE_URL" -f supabase/migrations/20261220081446_diay_init_schema.sql     # droits du schéma diay
   psql "$NOUVELLE_URL" -f supabase/migrations/20261220102255_bucket_logiciels.sql     # bucket des logiciels
   ```
2. Data API > Exposed schemas : ajouter `diay`. Redéployer les Edge Functions (`supabase/functions`).
3. Remplacer l'adresse et la clé publique du projet dans les applis (`DEFAULT_SUPABASE_URL`…), et l'admin se reconnecte.

## Restaurer hors de Supabase (auto-hébergement, test)

`verifier-socle.sql` recrée le strict minimum (rôles, `auth.uid()`, publication) dans un PostgreSQL 17 vide ;
`sauvegarder.sh verifier <dossier>` fait la restauration complète comme la CI.

## Test de restauration

Il est fait automatiquement chaque nuit (étape 2). Une fois par mois, refaire « Relire une sauvegarde » sur ton
ordinateur pour vérifier que ta clé privée est toujours la bonne.

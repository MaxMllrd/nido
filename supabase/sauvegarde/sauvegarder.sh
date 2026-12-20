#!/usr/bin/env bash
# Sauvegarde de la base Nido en trois temps (appelée chaque nuit par .github/workflows/sauvegarde-base.yml) :
#   sauvegarder.sh extraire <dossier>   copie la base (données des applis + comptes) en clair dans <dossier>
#   sauvegarder.sh verifier <dossier>   restaure cette copie dans une base PostgreSQL vide et compare les lignes
#   sauvegarder.sh chiffrer <dossier> <fichier.tar.age>   chiffre le tout avec la clé publique age
#
# Variables : SUPABASE_DB_URL (extraire), VERIF_DB_URL (verifier, base vide jetable),
#             SAUVEGARDE_CLE_PUBLIQUE (chiffrer, « age1… »).
# Ce qui n'est PAS sauvegardé : les fichiers du bucket « logiciels » (régénérés par la CI) et le
# contenu déchiffrable du Vault (la clé de Vault reste chez Supabase) : après une restauration
# sur un autre projet, chacun ressaisit ses clés API.
set -euo pipefail

etape=${1:?extraire, verifier ou chiffrer}
dossier=${2:?dossier de travail}
ici=$(cd "$(dirname "$0")" && pwd)

compter='select table_schema || '"'"'.'"'"' || table_name,
  (xpath('"'"'/row/n/text()'"'"', query_to_xml(format('"'"'select count(*) as n from %I.%I'"'"', table_schema, table_name), false, true, '"'"''"'"')))[1]::text
from information_schema.tables
where table_schema in ('"'"'public'"'"', '"'"'diay'"'"') and table_type = '"'"'BASE TABLE'"'"'
order by 1'

case "$etape" in
  extraire)
    : "${SUPABASE_DB_URL:?SUPABASE_DB_URL manquante}"
    mkdir -p "$dossier"
    psql "$SUPABASE_DB_URL" -X -At -F ' ' -c "$compter" > "$dossier/lignes.txt"
    psql "$SUPABASE_DB_URL" -X -At -c 'select count(*) from auth.users' > "$dossier/comptes.txt"
    # Schéma + données des applis (public, diay), sans propriétaires ni droits propres à Supabase.
    pg_dump "$SUPABASE_DB_URL" -Fc --no-owner --no-privileges -n public -n diay -f "$dossier/applis.dump"
    # Comptes : données seulement (le schéma auth appartient à Supabase et se recrée tout seul).
    pg_dump "$SUPABASE_DB_URL" -Fc --data-only -t auth.users -t auth.identities -f "$dossier/comptes.dump"
    date -u +%Y-%m-%dT%H:%M:%SZ > "$dossier/date.txt"
    echo "Extrait : $(wc -l < "$dossier/lignes.txt") tables, $(cat "$dossier/comptes.txt") comptes."
    ;;

  verifier)
    : "${VERIF_DB_URL:?VERIF_DB_URL manquante (base vide jetable)}"
    # 1. Les comptes : colonnes lues dans la sauvegarde, table « auth.users » minimale pour les clés étrangères.
    pg_restore -f "$dossier/comptes.sql" "$dossier/comptes.dump"
    cols_users=$(sed -n 's/^COPY auth\.users (\(.*\)) FROM stdin;$/\1/p' "$dossier/comptes.sql")
    cols_ids=$(sed -n 's/^COPY auth\.identities (\(.*\)) FROM stdin;$/\1/p' "$dossier/comptes.sql")
    [ -n "$cols_users" ] || { echo "::error::auth.users absente de la sauvegarde"; exit 1; }
    ddl() { echo "$1" | tr ',' '\n' | sed 's/^ *//' | awk -v t="$2" 'BEGIN{printf "create table %s (", t} {printf "%s%s %s", (NR>1?", ":""), $0, ($0=="id" && t=="auth.users" ? "uuid primary key" : "text")} END{print ");"}'; }
    {
      echo "drop schema if exists public cascade;"
      cat "$ici/verifier-socle.sql"
      ddl "$cols_users" auth.users
      [ -n "$cols_ids" ] && ddl "$cols_ids" auth.identities
    } | psql "$VERIF_DB_URL" -X -q -v ON_ERROR_STOP=1
    psql "$VERIF_DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$dossier/comptes.sql"
    # 2. Les applis : toute erreur de restauration fait échouer la vérification.
    pg_restore --no-owner --no-privileges --exit-on-error -d "$VERIF_DB_URL" "$dossier/applis.dump"
    # 3. Mêmes tables, mêmes nombres de lignes (petite marge : la base tourne pendant la copie).
    psql "$VERIF_DB_URL" -X -At -F ' ' -c "$compter" > "$dossier/lignes-restaurees.txt"
    n_comptes=$(psql "$VERIF_DB_URL" -X -At -c 'select count(*) from auth.users')
    python3 - "$dossier" "$n_comptes" <<'PY'
import sys
d, n_comptes = sys.argv[1], int(sys.argv[2])
lire = lambda f: dict(l.split(' ') for l in open(f'{d}/{f}').read().split('\n') if l)
avant, apres = lire('lignes.txt'), lire('lignes-restaurees.txt')
erreurs = []
for t, n in avant.items():
    if t not in apres:
        erreurs.append(f'{t} : table absente après restauration')
    elif abs(int(apres[t]) - int(n)) > max(5, int(n) // 20):
        erreurs.append(f'{t} : {n} lignes avant, {apres[t]} après')
comptes = int(open(f'{d}/comptes.txt').read())
if abs(n_comptes - comptes) > 2:
    erreurs.append(f'auth.users : {comptes} comptes avant, {n_comptes} après')
for t in sorted(avant):
    print(f'  {t:40} {avant[t]:>8} -> {apres.get(t, "absente"):>8}')
print(f'  {"auth.users":40} {comptes:>8} -> {n_comptes:>8}')
if erreurs:
    print('::error::Restauration incomplète : ' + ' ; '.join(erreurs))
    sys.exit(1)
print(f'Restauration vérifiée : {len(avant)} tables et {n_comptes} comptes.')
PY
    ;;

  chiffrer)
    : "${SAUVEGARDE_CLE_PUBLIQUE:?SAUVEGARDE_CLE_PUBLIQUE manquante}"
    sortie=${3:?fichier de sortie .tar.age}
    mkdir -p "$(dirname "$sortie")"
    tar -C "$dossier" -cf - applis.dump comptes.dump lignes.txt comptes.txt date.txt \
      | age -r "$SAUVEGARDE_CLE_PUBLIQUE" -o "$sortie"
    (cd "$(dirname "$sortie")" && sha256sum "$(basename "$sortie")" > "$(basename "$sortie").sha256")
    echo "Chiffré : $sortie ($(du -h "$sortie" | cut -f1))."
    ;;

  *) echo "étape inconnue : $etape" >&2; exit 2 ;;
esac

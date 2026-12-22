#!/usr/bin/env bash
# Rejoue toutes les migrations sur une base PostgreSQL vide puis lance les tests d'isolation.
# Usage : TEST_DB_URL=postgresql://postgres:…@localhost:5432/postgres supabase/tests/lancer.sh
# La base est vidée (schémas public, diay, auth, vault, storage, realtime, test) : n'utilise jamais la production.
set -euo pipefail
: "${TEST_DB_URL:?TEST_DB_URL manquante (base PostgreSQL jetable)}"
case "$TEST_DB_URL" in *supabase.co*|*supabase.com*) echo "Refusé : c'est une base Supabase." >&2; exit 1;; esac
ici=$(cd "$(dirname "$0")" && pwd)
psql_() { psql "$TEST_DB_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

psql_ -c 'drop schema if exists public, diay, auth, vault, storage, realtime, extensions, test cascade; create schema public;' \
      -c "do \$\$ begin if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then drop publication supabase_realtime; end if; end \$\$;" 2>/dev/null
psql_ -f "$ici/socle.sql" >/dev/null 2>&1 || psql_ -f "$ici/socle.sql"
for m in "$ici"/../migrations/*.sql; do
  psql_ -f "$m" >/dev/null 2>"$ici/.erreur" || { cat "$ici/.erreur"; echo "Migration en échec : $(basename "$m")" >&2; exit 1; }
done
echo "Migrations rejouées : $(ls "$ici"/../migrations/*.sql | wc -l)."
psql_ -f "$ici/outils.sql" >/dev/null
psql_ -f "$ici/donnees.sql" >/dev/null
for t in "$ici"/isolation*.sql; do
  psql_ -f "$t" 2>&1 | sed -n 's/^psql:[^ ]* NOTICE:  /  /p; /ÉCHEC\|ERROR\|passés/p'
  test "${PIPESTATUS[0]}" -eq 0
done
rm -f "$ici/.erreur"

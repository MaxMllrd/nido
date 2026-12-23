#!/usr/bin/env bash
# Nido Mémoire sur le serveur de la maison. Mode d'emploi : LISEZMOI.md, à côté.
#   ./memoire.sh installer            installe ou met à jour (sans toucher aux notes)
#   ./memoire.sh autoriser <id>       autorise un compte Nido (son identifiant, visible dans Supabase)
#   ./memoire.sh copier               copie toutes les notes depuis Supabase, une seule fois
#   ./memoire.sh sauvegarder <dossier>
#   ./memoire.sh restaurer <fichier>  dans une base vide
set -euo pipefail
appelle=$PWD
cd "$(dirname "$0")"
CLES=https://xekskwmyyafnjuumunqc.supabase.co/auth/v1/.well-known/jwks.json

# psql sur la base du serveur. MEMOIRE_BASE sert aux essais, avec une base PostgreSQL jetable.
base() {
  if [ -n "${MEMOIRE_BASE:-}" ]; then psql "$MEMOIRE_BASE" -X -q -v ON_ERROR_STOP=1 "$@"
  else docker compose exec -T base psql -U postgres -X -q -v ON_ERROR_STOP=1 "$@"; fi
}
# Lance psql ou pg_dump, ceux du conteneur s'il y en a un, sur l'adresse $1.
outil() {
  local adresse=$1 quoi=$2; shift 2
  if [ -n "${MEMOIRE_BASE:-}" ]; then "$quoi" -d "$adresse" "$@"
  else docker run --rm -i postgres:18.7-alpine "$quoi" -d "$adresse" "$@"; fi
}

PERSONNES="select user_id from public.memoire_coffres union select user_id from public.memoire_communs_membres"
TABLES=(-t public.memoire_coffres -t public.memoire_blocs -t public.memoire_communs -t public.memoire_communs_membres -t public.memoire_communs_blocs)
# Une ligne par table : nombre et empreinte du contenu, pour comparer deux bases.
EMPREINTE="
  select 'bases', count(*), md5(string_agg(user_id::text || revision || sel_prf || enveloppes::text, '|' order by user_id)) from public.memoire_coffres
  union all select 'notes', count(*), md5(string_agg(id::text || user_id || revision || md5(donnees), '|' order by id)) from public.memoire_blocs
  union all select 'membres', count(*), md5(string_agg(commun_id::text || user_id, '|' order by commun_id, user_id)) from public.memoire_communs_membres
  union all select 'notes communes', count(*), md5(string_agg(id::text || commun_id || revision || md5(donnees), '|' order by id)) from public.memoire_communs_blocs
  order by 1"

# Tout le contenu de la base $1, en SQL. Les notes y restent chiffrées. Les révisions sont gardées : chaque note est
# liée à la sienne par son chiffrement, d'où les règles de la base mises de côté le temps de la copie.
extraire() {
  echo 'begin; set local session_replication_role = replica;'
  outil "$1" psql -X -At -v ON_ERROR_STOP=1 -c "select format('insert into auth.users (id) values (%L) on conflict do nothing;', user_id) from ($PERSONNES) p"
  outil "$1" pg_dump --data-only --no-owner "${TABLES[@]}"
  echo 'commit;'
}
refuser_si_pleine() {
  [ "$(base -At -c 'select count(*) from public.memoire_coffres')" = 0 ] && return
  echo "Ce serveur a déjà des notes : je n'y touche pas." >&2; exit 1
}

case "${1:-}" in
  installer)
    command -v docker >/dev/null || { echo "Docker n'est pas installé." >&2; exit 1; }
    umask 077
    curl -fsS "$CLES" -o cles.nouvelles
    python3 -c 'import json,sys; k=json.load(open(sys.argv[1]))["keys"]; sys.exit(0 if k else "Le compte Nido signe encore ses jetons avec un secret partagé. Dans Supabase, Project Settings, JWT Keys, passe aux clés de signature asymétriques, puis relance.")' cles.nouvelles
    # Le conteneur lit ce fichier (des clés publiques) sous un autre compte. On garde le même fichier : il est monté.
    cat cles.nouvelles > cles.json; rm cles.nouvelles; chmod 644 cles.json
    [ -f .env ] || printf 'MDP_BASE=%s\nMDP_API=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 24)" > .env
    docker compose up -d --wait base
    base < amorce.sql
    base < ../../../supabase/migrations/20261223120000_memoire.sql
    printf "alter role authenticator password '%s';\n" "$(sed -n 's/^MDP_API=//p' .env)" | base
    docker compose up -d --build
    docker compose restart api
    echo "Prêt sur cette machine. Pour l'ouvrir à tes appareils : sudo tailscale serve --bg 8090"
    ;;
  autoriser)
    [[ "${2:-}" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "Donne l'identifiant du compte (36 caractères)." >&2; exit 1; }
    echo "insert into auth.users (id) values ('$2') on conflict do nothing;" | base
    echo "Compte autorisé."
    ;;
  copier)
    refuser_si_pleine
    read -rsp "Adresse de connexion à la base Supabase (rien ne s'affiche) : " source; echo
    # Dans un fichier d'abord : si la lecture échoue au milieu, rien n'est écrit ici.
    copie=$(mktemp); trap 'rm -f "$copie"' EXIT
    extraire "$source" > "$copie"
    base < "$copie" >/dev/null
    la=$(outil "$source" psql -X -At -c "$EMPREINTE"); ici=$(base -At -c "$EMPREINTE")
    [ "$la" = "$ici" ] || { printf 'Les deux bases diffèrent. Supabase :\n%s\nIci :\n%s\n' "$la" "$ici" >&2; exit 1; }
    echo "Copie identique à l'original :"; cut -d'|' -f1,2 <<<"$ici" | sed 's/|/ : /'
    ;;
  sauvegarder)
    dossier=$(cd "$appelle" && realpath "${2:?dossier manquant}"); mkdir -p "$dossier"
    f="$dossier/memoire-$(date +%Y-%m-%d-%H%M%S).sql.gz"
    if [ -n "${MEMOIRE_BASE:-}" ]; then extraire "$MEMOIRE_BASE"
    else
      outil() { local quoi=$2; shift 2; docker compose exec -T base "$quoi" -U postgres "$@"; }
      extraire ici
    fi | gzip > "$f.en-cours"
    mv "$f.en-cours" "$f"
    # Les 30 dernières suffisent.
    ls -1 "$dossier"/memoire-*.sql.gz | head -n -30 | xargs -r rm --
    echo "$f"
    ;;
  restaurer)
    f=$(cd "$appelle" && realpath "${2:?fichier manquant}")
    refuser_si_pleine
    gzip -dc "$f" | base >/dev/null
    base -At -F ' : ' -c "$EMPREINTE" | cut -d: -f1,2
    ;;
  *) sed -n '2,8s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac

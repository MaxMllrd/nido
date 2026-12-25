#!/usr/bin/env bash
# Installe Nido Drive sur la tour : l'équivalent de Google Drive (Nextcloud), pour l'iPhone et le PC.
#   Installer ou mettre à jour : curl -fsSL https://diay-ten.vercel.app/tour/drive.sh | sudo bash
#   Couper l'accès de dehors   : curl -fsSL https://diay-ten.vercel.app/tour/drive.sh | sudo bash -s -- --fermer
#   Retirer (fichiers gardés)  : curl -fsSL https://diay-ten.vercel.app/tour/drive.sh | sudo bash -s -- --retirer
# N'ouvre aucun port sur la box, ne touche ni au pare-feu, ni aux partitions, ni à SSH. L'adresse publique passe par Tailscale Funnel.
set -euo pipefail

arret() { echo "$*" >&2; exit 1; }
occ() { docker exec -u www-data nido-drive php occ "$@"; }

demander_mot_de_passe() {
  local un deux
  while :; do
    read -rsp "Choisis le mot de passe du Drive (12 caractères au moins, rien ne s'affiche) : " un < /dev/tty; echo
    [ "${#un}" -ge 12 ] || { echo "Trop court."; continue; }
    read -rsp "Encore une fois : " deux < /dev/tty; echo
    [ "$un" = "$deux" ] && break
    echo "Les deux ne sont pas pareils."
  done
  printf '%s' "$un"
}

main() {
  local ici=/opt/nido-drive secrets=/etc/nido-drive la="${NIDO_DOSSIER:-/srv/nido-drive}" port=8480
  local adresse="${NIDO_ADRESSE:-}" neuf='' i

  [ "$(id -u)" -eq 0 ] || arret "À lancer avec sudo."
  command -v docker >/dev/null && docker compose version >/dev/null 2>&1 || arret "Il manque Docker : sudo apt install docker.io docker-compose-v2"

  case "${1:-}" in
    --fermer)
      tailscale funnel --https=443 off
      echo "Fermé. Tes fichiers sont toujours là ; relance l'installation pour rouvrir."
      return ;;
    --retirer)
      if [ -z "$adresse" ] && tailscale funnel status 2>/dev/null | grep -q ":$port"; then tailscale funnel --https=443 off; fi
      [ ! -f "$ici/compose.yml" ] || docker compose -f "$ici/compose.yml" down
      echo "Retiré. Tes fichiers sont gardés dans $la/fichiers."
      return ;;
    '') ;;
    *) arret "Option inconnue : $1" ;;
  esac

  if [ -z "$adresse" ]; then
    command -v tailscale >/dev/null || arret "Il manque Tailscale sur la tour."
    adresse=$(tailscale status --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
    [ -n "$adresse" ] || arret "Tailscale ne donne pas d'adresse : active MagicDNS sur https://login.tailscale.com/admin/dns"
    # L'adresse de la tour ne sert qu'à une chose à la fois. 8090 : reste de Nido Mémoire, abandonnée.
    local deja; deja=$(tailscale serve status 2>/dev/null | grep -oE 'https?://(127\.0\.0\.1|localhost):[0-9]+' | grep -oE '[0-9]+$' | sort -u | grep -vx "$port" || true)
    if [ "$deja" = 8090 ]; then tailscale serve --https=443 off; elif [ -n "$deja" ]; then
      arret "L'adresse de la tour sert déjà à autre chose (port $deja). Rien n'a été changé."
    fi
  fi

  install -d "$ici"
  install -d -m 700 "$secrets"
  if [ ! -s "$secrets/base" ]; then
    [ ! -e "$la/base" ] || arret "Des données existent déjà dans $la, sans leur clé $secrets/base. Rien n'a été changé."
    [ "$(df --output=avail -BG "$(dirname "$la")" | tail -1 | tr -dc 0-9)" -ge 20 ] || arret "Il faut au moins 20 Go libres."
    (umask 077; openssl rand -hex 24 | tr -d '\n' > "$secrets/base")
  fi
  if ! grep -qs "'installed' => true" "$la/site/config/config.php"; then
    [ ! -e "$la/fichiers/${NIDO_COMPTE:-max}" ] || arret "Il y a déjà des fichiers dans $la/fichiers, mais plus leur configuration. Rien n'a été changé."
    neuf=oui
    (umask 077; if [ -n "${NIDO_MOT_DE_PASSE:-}" ]; then printf '%s' "$NIDO_MOT_DE_PASSE"; else demander_mot_de_passe; fi > "$secrets/premier")
  fi
  # Lus dans les conteneurs par des comptes différents ; le dossier, lui, reste fermé (700).
  chmod 444 "$secrets/base" "$secrets/premier"
  install -d -m 711 "$la"
  install -d "$la/site" "$la/base"
  install -d -m 750 -o 33 -g 33 "$la/fichiers"

  cat > "$ici/compose.yml" <<COMPOSE
name: nido-drive
x-commun: &commun
  restart: unless-stopped
  security_opt: [no-new-privileges:true]
  logging: { driver: json-file, options: { max-size: 5m, max-file: "3" } }
x-drive: &drive
  <<: *commun
  image: nextcloud:35-apache
  depends_on: [base, memoire]
  volumes: ["$la/site:/var/www/html", "$la/fichiers:/fichiers"]
services:
  drive:
    <<: *drive
    container_name: nido-drive
    mem_limit: 2g
    # Sur la tour seulement : de dehors, tout passe par Tailscale, en https.
    ports: ["127.0.0.1:$port:80"]
    networks: [dedans, dehors]
    environment:
      POSTGRES_HOST: base
      POSTGRES_DB: drive
      POSTGRES_USER: drive
      POSTGRES_PASSWORD_FILE: /run/secrets/base
      REDIS_HOST: memoire
      NEXTCLOUD_ADMIN_USER: "${NIDO_COMPTE:-max}"
      NEXTCLOUD_ADMIN_PASSWORD_FILE: /run/secrets/premier
      NEXTCLOUD_DATA_DIR: /fichiers
      NEXTCLOUD_TRUSTED_DOMAINS: "$adresse"
      TRUSTED_PROXIES: 172.16.0.0/12 192.168.0.0/16
      OVERWRITEHOST: "$adresse"
      OVERWRITEPROTOCOL: https
      OVERWRITECLIURL: "https://$adresse"
      PHP_UPLOAD_LIMIT: 1G
    secrets: [base, premier]
  taches:
    <<: *drive
    container_name: nido-drive-taches
    mem_limit: 1g
    entrypoint: /cron.sh
    networks: [dedans, dehors]
  base:
    <<: *commun
    image: postgres:18-alpine
    container_name: nido-drive-base
    mem_limit: 768m
    volumes: ["$la/base:/var/lib/postgresql"]
    networks: [dedans]
    environment: { POSTGRES_DB: drive, POSTGRES_USER: drive, POSTGRES_PASSWORD_FILE: /run/secrets/base }
    secrets: [base]
  memoire:
    <<: *commun
    image: redis:8-alpine
    container_name: nido-drive-memoire
    mem_limit: 256m
    command: redis-server --save "" --maxmemory 128mb --maxmemory-policy allkeys-lru
    networks: [dedans]
networks:
  dedans: { internal: true }
  dehors: {}
secrets:
  base: { file: $secrets/base }
  premier: { file: $secrets/premier }
COMPOSE

  echo "Télécharge et prépare le Drive (quelques minutes la première fois)…"
  if [ -z "$neuf" ] && docker exec nido-drive-base true 2>/dev/null; then
    # Avant une mise à jour, une copie de la base (partages, versions, comptes). Les fichiers ne bougent pas.
    (umask 077; docker exec nido-drive-base pg_dump -U drive drive | gzip > "$la/base-avant-mise-a-jour.sql.gz")
  fi
  docker compose -f "$ici/compose.yml" pull -q
  docker compose -f "$ici/compose.yml" up -d --quiet-pull
  for i in $(seq 120); do
    occ status 2>/dev/null | grep -q 'installed: true' && repond "$adresse" "$port" && break
    [ "$i" -lt 120 ] || arret "Le Drive ne démarre pas. Pour voir pourquoi : sudo docker logs nido-drive"
    sleep 3
  done
  : > "$secrets/premier"; chmod 444 "$secrets/premier"

  echo "Règle le Drive…"
  occ config:system:set trusted_domains 0 --value="$adresse" >/dev/null
  occ db:add-missing-indices >/dev/null
  if [ -n "$neuf" ]; then
    occ config:system:set default_language --value=fr >/dev/null
    occ config:system:set default_locale --value=fr_FR >/dev/null
    occ config:system:set default_phone_region --value=FR >/dev/null
    occ config:system:set default_timezone --value=Europe/Paris >/dev/null
    # Un Drive vide au départ : ni ici, ni pour les prochains comptes, les fichiers d'exemple de Nextcloud.
    occ config:system:set skeletondirectory --value= >/dev/null
    occ config:system:set templatedirectory --value= >/dev/null
    find "$la/fichiers/${NIDO_COMPTE:-max}/files" -mindepth 1 -delete 2>/dev/null || true
    occ files:scan -q "${NIDO_COMPTE:-max}"
    occ config:app:set text workspace_available --value=0 >/dev/null
    occ config:system:set defaultapp --value=files >/dev/null
    occ config:system:set lost_password_link --value=disabled >/dev/null
    occ config:system:set maintenance_window_start --type=integer --value=1 >/dev/null
    i=0; local p; for p in PNG JPEG GIF WebP BMP HEIC MarkDown TXT PDF; do
      occ config:system:set enabledPreviewProviders $i --value="OC\\Preview\\$p" >/dev/null; i=$((i + 1))
    done
    occ background:cron >/dev/null
    # Garde de la place pour Ubuntu et pour l'atelier de code.
    occ config:app:set files default_quota --value='250 GB' >/dev/null
    for i in dashboard weather_status firstrunwizard recommendations survey_client support updatenotification app_api; do occ app:disable "$i" >/dev/null 2>&1 || true; done
    occ theming:config name 'Nido Drive' >/dev/null
    occ theming:config slogan 'Tes fichiers, chez toi' >/dev/null
    occ theming:config primary_color '#2f7d6b' >/dev/null
    occ theming:config background_color '#1f5f55' >/dev/null
    occ theming:config background backgroundColor >/dev/null
    if curl -fsS -m 20 https://diay-ten.vercel.app/icon-512.png | docker exec -i nido-drive sh -c 'cat > /tmp/logo.png'; then
      occ theming:config logo /tmp/logo.png >/dev/null || true
    fi
  fi

  # Un inconnu ne doit obtenir que la page de connexion.
  i=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "Host: $adresse" -X PROPFIND "http://127.0.0.1:$port/remote.php/dav/files/${NIDO_COMPTE:-max}/")
  [ "$i" = 401 ] || arret "Pas ouvert sur Internet : le Drive ne refuse pas les inconnus (réponse $i)."

  if [ -z "${NIDO_ADRESSE:-}" ]; then
    echo "Ouvre l'adresse (si un lien s'affiche, ouvre-le et accepte)…"
    tailscale funnel --bg --yes "$port"
  fi
  echo
  echo "C'est prêt : https://$adresse"
  echo "Compte : ${NIDO_COMPTE:-max}"
}

repond() { curl -fs -m 10 -o /dev/null -H "Host: $1" "http://127.0.0.1:$2/status.php"; }

main "$@"

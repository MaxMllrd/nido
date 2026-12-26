#!/usr/bin/env bash
# Installe Nido IA sur la tour : la discussion et l'atelier de code.
#   Installer ou mettre à jour : curl -fsSL https://diay-ten.vercel.app/tour/ia.sh | sudo bash
#   Retirer, travail compris   : curl -fsSL https://diay-ten.vercel.app/tour/ia.sh | sudo bash -s -- --retirer
# La tour doit déjà être reliée à Nido (onglet Serveur). N'ouvre aucun port, ne touche ni au pare-feu, ni aux partitions, ni à SSH.
set -euo pipefail

fermer_opencode() { # Le programme seulement : ses projets et ses conversations restent sur l'espace de code.
  docker rm -f nido-opencode nido-opencode-porte >/dev/null 2>&1 || true
  docker network rm nido-opencode >/dev/null 2>&1 || true
}

main() {
  local source="${NIDO_SOURCE:-https://codeload.github.com/Nido-LM/nido/tar.gz/refs/heads/main}"
  local taille="${NIDO_TAILLE:-10G}" # l'espace de code, réservé d'avance : il ne peut pas grossir
  local la=/var/lib/nido-ia secrets=/etc/nido-ia unite=/etc/systemd/system/var-lib-nido\\x2dia-disque.mount

  [ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
  if [ "${1:-}" = "--retirer" ]; then
    docker rm -f nido-ia-chef >/dev/null 2>&1 || true
    docker ps -aq --filter label=nido.ia=cage | xargs -r docker rm -f >/dev/null
    docker network ls -q --filter label=nido.ia=cage | xargs -r docker network rm >/dev/null
    fermer_opencode
    docker network rm nido-ia-sortie >/dev/null 2>&1 || true
    docker image rm nido-ia-chef nido-ia-portier nido-ia-facteur nido-ia-cage nido-ia-discussion nido-ia-opencode >/dev/null 2>&1 || true
    systemctl disable --now "$(basename "$unite")" 2>/dev/null || true
    rm -f "$unite" "$la/disque.img"
    rm -rf /etc/nido-ia /var/lib/nido-ia/etats /opt/nido-ia /usr/local/bin/nido-opencode
    rmdir "$la/disque" "$la" 2>/dev/null || true
    systemctl daemon-reload
    echo "Retiré. Pense à supprimer la clé « atelier Nido » sur https://github.com/settings/personal-access-tokens"
    exit 0
  fi
  command -v docker >/dev/null || { echo "Il manque Docker : sudo apt install docker.io docker-buildx" >&2; exit 1; }
  [ -f /etc/nido-tour/config.json ] || { echo "Relie d'abord la tour à Nido : onglet Serveur." >&2; exit 1; }

  install -d -m 700 "$secrets"
  # Le même jeton que l'onglet Serveur : une seule tour, un seul lien à couper.
  install -m 600 /etc/nido-tour/config.json "$secrets/tour.json"
  if [ ! -s "$secrets/github" ]; then
    echo "Pour que « Valider » ouvre une pull request, il faut une clé GitHub limitée au dépôt Nido."
    echo "Ouvre cette adresse, choisis « Only select repositories » puis nido, et crée la clé :"
    echo "https://github.com/settings/personal-access-tokens/new?name=atelier+Nido&target_name=Nido-LM&expires_in=90&contents=write&pull_requests=write"
    local cle=""
    read -rsp "Colle la clé (rien ne s'affiche), ou Entrée pour la discussion seule : " cle < /dev/tty || true
    echo
    (umask 077; printf '%s' "$cle" > "$secrets/github")
  fi

  if [ ! -f "$la/disque.img" ]; then
    install -d -m 711 "$la"
    echo "Réserve $taille pour l'espace de code…"
    fallocate -l "$taille" "$la/disque.neuf"
    mkfs.ext4 -q -m 0 "$la/disque.neuf"
    mv "$la/disque.neuf" "$la/disque.img"
  fi
  install -d -m 700 "$la/etats"
  install -d "$la/disque"
  cat > "$unite" <<UNITE
[Unit]
Description=Nido IA : espace de code, à taille fixe
Before=docker.service

[Mount]
What=$la/disque.img
Where=$la/disque
Type=ext4
Options=loop,nosuid,nodev,noatime

[Install]
WantedBy=multi-user.target
UNITE
  systemctl daemon-reload
  systemctl enable --quiet --now "$(basename "$unite")"
  mountpoint -q "$la/disque" || { echo "L'espace de code ne s'ouvre pas." >&2; exit 1; }
  install -d -m 700 -o 64001 -g 64001 "$la/disque/chantiers" "$la/disque/depot" "$la/disque/opencode" "$la/disque/opencode/projets" "$la/disque/opencode/maison"

  echo "Prépare les images (quelques minutes la première fois)…"
  local neuf; neuf=$(mktemp -d)
  curl -fsSL "$source" | tar -xz -C "$neuf" --strip-components=1 --wildcards '*/apps/ia/package.json' '*/apps/ia/commun' '*/apps/ia/tour'
  local i; for i in cage discussion portier facteur chef bureau:opencode; do
    docker build -q --label nido.ia=image -f "$neuf/apps/ia/tour/Dockerfile" --target "${i%:*}" -t "nido-ia-${i#*:}" "$neuf/apps/ia" >/dev/null
  done
  rm -r "$neuf"
  docker pull -q postgres:17-alpine >/dev/null
  docker network inspect nido-ia-sortie >/dev/null 2>&1 || docker network create nido-ia-sortie >/dev/null

  docker rm -f nido-ia-chef >/dev/null 2>&1 || true
  local chef=(--read-only --cap-drop ALL --security-opt no-new-privileges --memory 256m --pids-limit 256 --network nido-ia-sortie
    --log-opt max-size=5m --log-opt max-file=3 -v /var/run/docker.sock:/var/run/docker.sock)
  echo "Essaie de sortir de la cage…"
  if ! docker run --rm "${chef[@]}" --entrypoint node nido-ia-chef /nido/tour/confinement.js; then
    echo "Rien n'a été allumé." >&2
    exit 1
  fi
  fermer_opencode
  docker run -d --name nido-ia-chef --restart unless-stopped "${chef[@]}" \
    -v "$la/etats:/etats" -v "$secrets:/secrets:ro" nido-ia-chef >/dev/null
  docker image prune -f --filter label=nido.ia=image >/dev/null
  sleep 3
  if docker logs nido-ia-chef 2>&1 | grep -q 'ne reconnaît plus'; then
    echo "Nido ne reconnaît pas cette tour : relie-la de nouveau dans l'onglet Serveur, puis relance." >&2
    exit 1
  fi
  cat > /usr/local/bin/nido-opencode <<'COMMANDE'
#!/bin/bash
# Relier un téléphone ou un PC au vrai OpenCode de la tour (sans argument), ou tout débrancher (« couper »).
[ "$(id -u)" -eq 0 ] || exec sudo "$0" "$@"
case "${1:-relier}" in
  relier) exec docker exec -it nido-opencode opencode pair --remote ;;
  couper)
    docker exec nido-opencode opencode service unset remote
    docker exec nido-opencode opencode service set password "$(head -c 32 /dev/urandom | base64 | tr -d '/+=')" >/dev/null
    echo "Plus aucun appareil relié. Pour en relier un : sudo nido-opencode" ;;
  *) echo "sudo nido-opencode          affiche le QR code pour relier un appareil
sudo nido-opencode couper   débranche tous les appareils" ;;
esac
COMMANDE
  chmod 755 /usr/local/bin/nido-opencode
  local n; for n in $(seq 60); do docker exec nido-opencode opencode service status 2>/dev/null | grep -q http && break; sleep 1; done
  [ "$n" -lt 60 ] || echo "Le vrai OpenCode ne répond pas encore : docker logs nido-opencode" >&2
  echo "C'est fait. Nido IA est à jour. Pour relier ton téléphone ou ton PC au vrai OpenCode : sudo nido-opencode"
  echo "Dans OpenCode, ouvre le dossier nido : ce qui y change arrive tout seul sur la branche « opencode » de GitHub."
}
main "$@"

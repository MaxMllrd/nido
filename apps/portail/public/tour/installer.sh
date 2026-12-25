#!/usr/bin/env bash
# Relie cette tour à l'onglet « Serveur » de Nido (Ubuntu ou Debian).
#   Installer ou mettre à jour : la commande donnée par Nido (avec son code valable 15 minutes)
#   Mettre à jour sans code    : curl -fsSL https://diay-ten.vercel.app/tour/installer.sh | sudo bash
#   Retirer                    : curl -fsSL https://diay-ten.vercel.app/tour/installer.sh | sudo bash -s -- --retirer
# N'ouvre aucun port et ne touche ni au pare-feu, ni aux disques, ni à SSH.
set -euo pipefail

main() {
  local site="${NIDO_SITE:-https://diay-ten.vercel.app}"
  local url="${NIDO_URL:-https://xekskwmyyafnjuumunqc.supabase.co}"
  local cle="sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq"  # clé publique de Nido, faite pour être visible
  local prog=/usr/local/lib/nido-tour/nido-tour.py conf=/etc/nido-tour/config.json unite=/etc/systemd/system/nido-tour.service
  local terminal=/etc/systemd/system/nido-terminal.service

  [ "$(id -u)" -eq 0 ] || { echo "À lancer avec sudo." >&2; exit 1; }
  if [ "${1:-}" = "--retirer" ]; then
    systemctl disable --now nido-tour.service 2>/dev/null || true
    systemctl stop nido-terminal.service 2>/dev/null || true
    rm -rf "$unite" "$terminal" /etc/nido-tour /usr/local/lib/nido-tour
    systemctl daemon-reload
    echo "Retiré. Dans Nido, clique aussi sur « Couper le lien » (onglet Serveur)."
    exit 0
  fi
  command -v python3 >/dev/null || { echo "Il manque python3 : sudo apt install python3" >&2; exit 1; }
  [ -n "${1:-}" ] || [ -f "$conf" ] || { echo "Il faut le code affiché dans Nido, onglet Serveur." >&2; exit 1; }

  local neuf; neuf=$(mktemp)
  curl -fsSL "$site/tour/nido-tour.py" -o "$neuf"
  python3 -c 'import ast, sys; ast.parse(open(sys.argv[1], encoding="utf-8").read())' "$neuf" || { echo "Téléchargement abîmé, réessaie." >&2; exit 1; }
  install -D -m 755 "$neuf" "$prog"
  rm -f "$neuf"

  if [ -n "${1:-}" ]; then
    # Échange le code contre le jeton de cette tour, lisible par root seul.
    install -d -m 700 /etc/nido-tour
    python3 - "$url" "$cle" "$1" "$conf" <<'PYTHON'
import json, os, sys, urllib.error, urllib.request
url, cle, code, conf = sys.argv[1:]
req = urllib.request.Request(url + '/rest/v1/rpc/serveur_relier', data=json.dumps({'p_code': code}).encode(),
                             headers={'apikey': cle, 'content-type': 'application/json'})
try:
    jeton = json.loads(urllib.request.urlopen(req, timeout=20).read())
except urllib.error.HTTPError as e:
    try:
        message = json.loads(e.read()).get('message')
    except ValueError:
        message = e
    sys.exit(f'Nido a refusé : {message}')
os.umask(0o077)
with open(conf + '.neuf', 'w') as f:
    json.dump({'url': url, 'cle': cle, 'jeton': jeton}, f)
os.replace(conf + '.neuf', conf)
PYTHON
  fi

  cat > "$unite" <<'UNITE'
[Unit]
Description=Nido Tour : état et ordres depuis l'onglet Serveur de Nido
Wants=network-online.target
After=network-online.target docker.service

[Service]
ExecStart=/usr/bin/python3 -I /usr/local/lib/nido-tour/nido-tour.py
ExecStopPost=/usr/bin/python3 -I /usr/local/lib/nido-tour/nido-tour.py --arret
Restart=always
RestartSec=10
TimeoutStopSec=20
MemoryMax=200M
# Le programme lit la tour et parle à systemd : il n'a rien à écrire sur le disque ni à voir dans /home.
ProtectSystem=strict
ReadWritePaths=-/var/log/journal
ProtectHome=yes
PrivateTmp=yes
NoNewPrivileges=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6 AF_NETLINK
RestrictSUIDSGID=yes
LockPersonality=yes

[Install]
WantedBy=multi-user.target
UNITE
  # L'invite de commande : jamais lancée au démarrage, seulement quand l'admin l'ouvre dans Nido avec son code.
  # Pas bridée comme l'autre, sinon sudo n'y marcherait pas ; elle prend tout de suite le compte ordinaire.
  cat > "$terminal" <<'UNITE'
[Unit]
Description=Nido Tour : invite de commande ouverte depuis Nido

[Service]
ExecStart=/usr/bin/python3 -I /usr/local/lib/nido-tour/nido-tour.py --terminal
Restart=no
TimeoutStopSec=10
UNITE
  systemctl daemon-reload
  systemctl enable --quiet nido-tour.service
  systemctl restart nido-tour.service
  sleep 4
  if systemctl is-active --quiet nido-tour.service; then
    echo "C'est fait : la tour apparaît dans Nido, onglet Serveur, d'ici 15 secondes."
  else
    echo "Le programme ne démarre pas. Voici pourquoi :" >&2
    journalctl -u nido-tour -n 15 --no-pager >&2
    exit 1
  fi
}
main "$@"

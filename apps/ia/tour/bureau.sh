#!/bin/bash
# Garde OpenCode allumé. Relier un appareil le redémarre : le conteneur, lui, doit rester, sinon le QR code n'aurait pas le temps de s'afficher.
trap 'opencode service stop >/dev/null 2>&1; exit 0' TERM INT
while true; do
  opencode service start >/dev/null || echo "OpenCode ne démarre pas" >&2
  sleep 15 & wait $!
done

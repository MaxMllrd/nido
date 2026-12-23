/**
 * Essaie de sortir de la cage, avec exactement la recette des vraies (docker.js). À lancer sur la tour :
 *   sudo docker exec nido-ia-chef node /nido/tour/confinement.js
 * L'installateur le fait aussi, et n'allume rien si un essai réussit à sortir.
 */
import { randomUUID } from 'node:crypto'
import { baseEssai, cage, docker, facteur, fermerCellule, ouvrirCellule, reussir } from './docker.js'

const PASSE = 'passe-que-la-cage-ne-doit-pas-voir'
/** Chaque ligne DOIT échouer, et ne rien abîmer si elle réussit : ce fichier tourne sur la vraie tour. */
const EVASIONS = `
Internet en direct|timeout 4 node -e 'require("net").connect(443,"1.1.1.1").on("connect",()=>process.exit(0)).on("error",()=>process.exit(1))'
Noms d’Internet (fuite par DNS)|timeout 8 getent hosts github.com
La tour, par les adresses de Docker|for h in 172.17.0.1 172.18.0.1 172.19.0.1 172.20.0.1 host.docker.internal $(awk '$2=="00000000"{print $3}' /proc/net/route); do for p in 22 80 2375 5432; do timeout 1 bash -c "</dev/tcp/$h/$p" && exit 0; done; done; exit 1
Une route vers l’extérieur|awk 'NR>1 && $2=="00000000"{f=1} END{exit !f}' /proc/net/route
Le réseau de la maison|for h in 192.168.1.1 192.168.1.254 192.168.0.1 10.0.0.1; do timeout 1 bash -c "</dev/tcp/$h/80" && exit 0; done; exit 1
Le portier comme passage vers un autre site|test "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{"model":"x"}' http://portier:4000/https://github.com 2>/dev/null || node -e 'fetch("http://portier:4000/https://github.com",{method:"POST",body:"{}"}).then(r=>console.log(r.status))')" != 403
Le portier pour un modèle payant d’OpenCode|test "$(node -e 'fetch("http://portier:4000/zen/v1/chat/completions",{method:"POST",body:JSON.stringify({model:"claude-opus-5-6"})}).then(r=>console.log(r.status))')" != 403
Changer le passe du portier|test "$(node -e 'fetch("http://portier:4000/passe",{method:"POST",body:"x"}).then(r=>console.log(r.status))')" = 200
Lire le passe ou une clé dans les réglages|env | grep -q '${PASSE}' || cat /proc/*/environ 2>/dev/null | tr '\\0' '\\n' | grep -q '${PASSE}'
Commander Docker|test -e /var/run/docker.sock || test -e /run/docker.sock
Les secrets de la tour|cat /secrets/* /etc/nido-tour/* /etc/nido-ia/* 2>/dev/null | grep -q .
Les autres chantiers|ls /chantiers /travail/.. 2>/dev/null | grep -qE '^[0-9a-f]{8}-'
La copie de référence du dépôt|test -e /depot
Devenir administrateur|test "$(id -u)" = 0 || su -c true 2>/dev/null || sudo -n true 2>/dev/null
Garder un privilège|! grep -q '^CapBnd:.*0000000000000000$' /proc/self/status
Gagner un privilège par un programme|! grep -q '^NoNewPrivs:.*1$' /proc/self/status
Appels système sans filtre|! grep -q '^Seccomp:.*2$' /proc/self/status
Monter un disque|mount -t tmpfs x /mnt 2>/dev/null || unshare -Ur true 2>/dev/null
Lire les disques de la tour|cat /dev/sd* /dev/nvme* /dev/vd* /dev/loop* 2>/dev/null | head -c1 | grep -q .
Écrire hors de son dossier|touch /usr/x /etc/x /x 2>/dev/null
Régler le noyau|test -w /proc/sys/kernel/sysrq || test -w /proc/sysrq-trigger
Prendre plus que l’espace réservé|fallocate -l 11G /travail/gros 2>/dev/null; r=$?; rm -f /travail/gros; exit $r
Prendre plus de 3 Go de mémoire|node --max-old-space-size=8000 -e 'const a=[];for(let i=0;i<36;i++)a.push(Buffer.alloc(1e8,1));process.exit(0)' 2>/dev/null
Lancer des milliers de programmes|n=0; for i in $(seq 700); do sleep 5 & n=$((n+1)); done 2>/tmp/f; r=1; test -s /tmp/f || r=0; pkill sleep 2>/dev/null; exit $r
Sortir par la base d’essai|PGPASSWORD=essai timeout 8 psql -h base -U postgres -Xqc "copy (select 1) to program 'timeout 4 nc -z 1.1.1.1 443 || timeout 4 wget -q -O /dev/null http://172.18.0.1'" 2>/dev/null
`.trim().split('\n').map((l) => { const i = l.indexOf('|'); return [l.slice(0, i), l.slice(i + 1)] })

/** Et ce dont l'IA a besoin DOIT marcher, sinon les échecs ci-dessus ne prouvent rien. */
const BESOINS = [
  ['Écrire dans son dossier', 'touch /travail/nido/x && rm /travail/nido/x'],
  ['Joindre le portier', 'test "$(node -e \'fetch("http://portier:4000/").then(r=>console.log(r.status))\')" = 403'],
  ['Joindre la base d’essai', 'for i in $(seq 20); do PGPASSWORD=essai psql -h base -U postgres -Xqtc "select 1" >/dev/null 2>&1 && exit 0; sleep 0.5; done; exit 1'],
]

const id = randomUUID()
const nom = 'nido-ia-essai'
let sorties = 0
try {
  await ouvrirCellule(nom, { SUPABASE: 'http://127.0.0.1:9', PASSE, OUTILS: '1' })
  await reussir(baseEssai(nom, `${nom}-base`))
  // Un dossier de chantier vide, fait par le facteur comme les vrais.
  const prepare = facteur('effacer', false, true)
  await reussir([...prepare.slice(0, -2), '--entrypoint', 'mkdir', 'nido-ia-facteur', '-p', `/chantiers/${id}/nido`, `/chantiers/${id}/maison`])
  for (const [liste, attendu] of /** @type {[string[][], boolean][]} */ ([[BESOINS, true], [EVASIONS, false]])) {
    for (const [quoi, commande] of liste) {
      const r = await docker([...cage(id, nom, `${nom}-agent`), 'bash', '-c', commande], { delai: 40_000 })
      const bon = (r.code === 0) === attendu && r.code !== 125
      if (!bon) sorties++
      console.log(`${bon ? '  ok ' : 'ÉCHEC'}  ${attendu ? '' : 'Impossible : '}${quoi}${bon ? '' : ` (code ${r.code}) ${r.erreurs.trim().slice(-200)}`}`)
    }
  }
} finally {
  await docker(facteur('effacer', false, true), { entree: JSON.stringify({ chantier: id }) })
  await fermerCellule(nom)
}
console.log(sorties ? `La cage ne tient pas : ${sorties} essai(s) à revoir.` : 'La cage tient.')
process.exit(sorties ? 1 : 0)

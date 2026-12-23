/**
 * Seule porte d'entrée de l'OpenCode d'une personne. OpenCode sait faire bien plus (fichiers, terminal, réglages) et sa
 * liste de modèles contient la clé API : ici on ne laisse passer que la conversation, et une liste de modèles sans clé.
 * Le mot de passe est vérifié par OpenCode lui-même.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer, request } from 'node:http'

const PORT = 4097
const ouvert = [['GET', /^\/global\/health$/], ['POST', /^\/session$/], ['POST', /^\/session\/\w+\/message$/], ['DELETE', /^\/session\/\w+$/]]

const opencode = spawn('opencode', ['serve', '--hostname', '127.0.0.1', '--port', String(PORT)], { stdio: 'inherit' })
// Docker relance le conteneur entier.
opencode.on('exit', (code) => process.exit(code ?? 1))
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => opencode.kill(s))

async function modeles(authorization) {
  const r = await fetch(`http://127.0.0.1:${PORT}/config/providers`, { headers: { authorization } })
  if (!r.ok) return [r.status, {}]
  const { providers } = await r.json()
  const { model } = JSON.parse(readFileSync('opencode.json', 'utf8'))
  const liste = providers.flatMap((p) => Object.values(p.models)
    // Ni les modèles retirés, ni ceux qui ne discutent pas (voix, images, calcul de ressemblance).
    .filter((m) => m.status !== 'deprecated' && m.capabilities?.output?.text !== false && m.limit?.context && !/embed|-tts|-live/.test(m.id))
    .map((m) => ({ id: `${p.id}/${m.id}`, nom: m.name, contexte: m.limit?.context ?? 0, gratuit: !m.cost?.input && !m.cost?.output })))
  return [200, { defaut: model, modeles: liste.sort((a, b) => a.nom.localeCompare(b.nom)) }]
}

createServer((q, r) => {
  const { pathname } = new URL(q.url, 'http://ia')
  const echec = () => { if (!r.headersSent) r.writeHead(502); r.end() }
  if (q.method === 'GET' && pathname === '/modeles') {
    modeles(q.headers.authorization ?? '').then(([code, corps]) => {
      r.writeHead(code, { 'content-type': 'application/json' })
      r.end(JSON.stringify(corps))
    }).catch(echec)
    return
  }
  if (!ouvert.some(([m, chemin]) => q.method === m && chemin.test(pathname))) {
    r.writeHead(404)
    r.end()
    return
  }
  const suite = request({ host: '127.0.0.1', port: PORT, method: q.method, path: pathname, headers: q.headers }, (s) => {
    r.writeHead(s.statusCode, s.headers)
    s.pipe(r)
  })
  suite.on('error', echec)
  r.on('close', () => suite.destroy())
  q.pipe(suite)
}).listen(4096, '0.0.0.0')

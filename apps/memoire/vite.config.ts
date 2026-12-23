import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Garde l'appli elle-même (pas les notes, qui sont dans IndexedDB) pour l'ouvrir sans réseau ou tour éteinte.
 * La page est demandée au serveur d'abord, trois secondes au plus : une mise à jour arrive donc dès la visite suivante.
 */
function horsLigne(): Plugin {
  return {
    name: 'memoire-hors-ligne',
    apply: 'build',
    generateBundle(_o, bundle) {
      const fichiers = ['/', '/icone.svg', '/icone.png', '/manifest.webmanifest', ...Object.keys(bundle).filter((f) => f.startsWith('assets/')).map((f) => `/${f}`)]
      const version = createHash('sha256').update(fichiers.join()).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset', fileName: 'sw.js', source: `const CACHE = 'memoire-${version}'
const FICHIERS = ${JSON.stringify(fichiers)}
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)))
})
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const c of await caches.keys()) if (c !== CACHE) await caches.delete(c)
  await self.clients.claim()
})()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request, { signal: AbortSignal.timeout(3000) })
      .then((r) => { if (!r.ok) throw r; return r })
      .catch(() => caches.match('/').then((r) => r ?? Response.error())))
  } else if (FICHIERS.includes(u.pathname)) {
    e.respondWith(caches.match(u.pathname).then((r) => r ?? fetch(e.request)))
  }
})
`,
      })
    },
  }
}

/**
 * Les moteurs qui lisent les documents (Tesseract, ses dictionnaires, les décodeurs d'images de pdf.js), copiés depuis
 * node_modules : aucun service extérieur. Seulement pour la tour, où sont les documents ; chargés au premier usage.
 */
function moteurs(): Plugin {
  let sortie = 'dist'
  return {
    name: 'memoire-moteurs',
    apply: 'build',
    configResolved(c) { sortie = c.build.outDir },
    closeBundle() {
      if (!process.env.VITE_MEMOIRE_MAISON) return
      const req = createRequire(import.meta.url)
      const dossier = (paquet: string) => dirname(req.resolve(`${paquet}/package.json`))
      mkdirSync(join(sortie, 'ocr/pdf'), { recursive: true })
      const copier = (de: string, vers: string) => copyFileSync(de, join(sortie, 'ocr', vers))
      copier(join(dossier('tesseract.js'), 'dist/worker.min.js'), 'worker.min.js')
      for (const v of ['', '-simd', '-relaxedsimd']) copier(join(dossier('tesseract.js-core'), `tesseract-core${v}-lstm.wasm.js`), `tesseract-core${v}-lstm.wasm.js`)
      for (const l of ['fra', 'eng']) copier(join(dossier(`@tesseract.js-data/${l}`), `4.0.0_best_int/${l}.traineddata.gz`), `${l}.traineddata.gz`)
      for (const f of ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm']) copier(join(dossier('pdfjs-dist'), 'wasm', f), `pdf/${f}`)
    },
  }
}

// Servie à la racine de sa propre adresse, jamais sous celle de Nido (voir README, « Pourquoi une adresse à part »).
export default defineConfig({
  base: '/',
  plugins: [react(), horsLigne(), moteurs()],
})

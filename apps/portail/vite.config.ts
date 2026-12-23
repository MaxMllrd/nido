import { copyFileSync, createReadStream, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Lecture du texte des documents (OCR local) : Tesseract, son moteur et les dictionnaires français et anglais
 * sont servis par Nido lui-même sous /ocr/, pas par un CDN. Rien n'est versionné : on les prend dans node_modules.
 */
function ocrLocal(): Plugin {
  const req = createRequire(import.meta.url);
  const dossier = (paquet: string) => dirname(req.resolve(`${paquet}/package.json`));
  const fichiers: Record<string, string> = {
    'worker.min.js': join(dossier('tesseract.js'), 'dist/worker.min.js'),
  };
  for (const v of ['', '-simd', '-relaxedsimd'])
    fichiers[`tesseract-core${v}-lstm.wasm.js`] = join(dossier('tesseract.js-core'), `tesseract-core${v}-lstm.wasm.js`);
  for (const l of ['fra', 'eng'])
    fichiers[`${l}.traineddata.gz`] = join(dossier(`@tesseract.js-data/${l}`), `4.0.0_best_int/${l}.traineddata.gz`);
  let sortie = 'dist';
  return {
    name: 'nido-ocr-local',
    configResolved(c) {
      sortie = c.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((rq, rs, suite) => {
        const nom = rq.url?.split('?')[0].match(/\/ocr\/([^/]+)$/)?.[1];
        const f = nom ? fichiers[nom] : undefined;
        if (!f || !existsSync(f)) return suite();
        rs.setHeader('Content-Type', nom!.endsWith('.gz') ? 'application/octet-stream' : 'text/javascript');
        createReadStream(f).pipe(rs);
      });
    },
    closeBundle() {
      const cible = join(sortie, 'ocr');
      mkdirSync(cible, { recursive: true });
      for (const [nom, f] of Object.entries(fichiers)) copyFileSync(f, join(cible, nom));
    },
  };
}

export default defineConfig({
  plugins: [react(), ocrLocal()],
  base: './',
  // Pour le logiciel (Tauri) : port fixe et logs lisibles.
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  test: {
    include: ['src/**/*.test.ts'],
  },
});

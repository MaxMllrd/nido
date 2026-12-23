/**
 * Lecture du texte d'un document, entièrement sur l'appareil (OCR local) : le fichier ne quitte jamais le navigateur.
 * - Images : Tesseract.js (français + anglais).
 * - PDF : on prend d'abord le texte déjà présent dans le fichier (pdf.js) ; s'il n'y en a presque pas (scan),
 *   on dessine les premières pages et on les passe à Tesseract.
 * Les programmes (Tesseract, pdf.js) et les dictionnaires sont chargés seulement au premier usage, depuis Nido
 * lui-même (/ocr/, voir vite.config.ts) : aucun service extérieur n'est appelé.
 * Le texte obtenu sert à la recherche (colonne core_documents.texte, déjà prévue par Nido Core).
 */

export const OCR_PAGES_MAX = 5;
export const TEXTE_MAX = 200_000; // limite de la colonne core_documents.texte

export type Progres = (etape: string, part: number) => void;

export function lisible(mime: string): boolean {
  return mime === 'application/pdf' || (mime.startsWith('image/') && mime !== 'image/heic' && mime !== 'image/gif');
}

/** Espaces et lignes vides en trop retirés, coupé à la taille de la colonne. */
export function nettoyerTexte(t: string): string {
  return t
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, TEXTE_MAX);
}

/** Un PDF avec moins de 40 caractères utiles par page est sans doute un scan. */
export function texteSuffisant(texte: string, pages: number): boolean {
  return texte.replace(/\s/g, '').length >= 40 * Math.max(1, Math.min(pages, OCR_PAGES_MAX));
}

type Ocr = { lire: (image: Blob | HTMLCanvasElement, debut: number, poids: number) => Promise<string>; fin: () => Promise<void> };

async function ouvrirOcr(progres: Progres): Promise<Ocr> {
  progres('Préparation de la lecture (premier usage : quelques Mo à charger)', 0);
  const { createWorker } = await import('tesseract.js');
  let base = 0;
  let poids = 1;
  const ocr = new URL('ocr/', document.baseURI).href;
  const worker = await createWorker(['fra', 'eng'], 1, {
    workerPath: ocr + 'worker.min.js',
    corePath: ocr,
    langPath: ocr,
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === 'recognizing text') progres('Lecture du texte', base + m.progress * poids);
    },
  });
  return {
    lire: async (image, debut, p) => {
      base = debut;
      poids = p;
      const { data } = await worker.recognize(image);
      return data.text;
    },
    fin: () => worker.terminate().then(() => undefined),
  };
}

async function lirePdf(fichier: Blob, progres: Progres): Promise<string> {
  progres('Ouverture du PDF', 0);
  const pdfjs = await import('pdfjs-dist');
  const { default: workerSrc } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const tache = pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) });
  const pdf = await tache.promise;
  try {
    const morceaux: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const contenu = await page.getTextContent();
      morceaux.push(contenu.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join(''));
      progres('Texte du PDF', (i / pdf.numPages) * 0.2);
      if (morceaux.join('').length > TEXTE_MAX) break;
    }
    const texte = morceaux.join('\n\n');
    if (texteSuffisant(texte, pdf.numPages)) return texte;

    // Scan : on dessine les premières pages et on les lit.
    const n = Math.min(pdf.numPages, OCR_PAGES_MAX);
    const ocr = await ouvrirOcr(progres);
    try {
      const lus: string[] = [];
      for (let i = 1; i <= n; i++) {
        const page = await pdf.getPage(i);
        const v1 = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2.5, 2000 / Math.max(v1.width, v1.height)) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        lus.push(await ocr.lire(canvas, 0.2 + ((i - 1) / n) * 0.8, 0.8 / n));
        canvas.width = canvas.height = 0;
      }
      return lus.join('\n\n');
    } finally {
      await ocr.fin();
    }
  } finally {
    void tache.destroy();
  }
}

/** Texte du document, ou chaîne vide s'il n'y a rien à lire. */
export async function lireTexte(fichier: Blob, mime: string, progres: Progres = () => {}): Promise<string> {
  if (!lisible(mime)) throw new Error('Ce type de fichier ne se lit pas encore (PDF et images seulement).');
  let brut: string;
  if (mime === 'application/pdf') brut = await lirePdf(fichier, progres);
  else {
    const ocr = await ouvrirOcr(progres);
    try {
      brut = await ocr.lire(fichier, 0, 1);
    } finally {
      await ocr.fin();
    }
  }
  progres('Terminé', 1);
  return nettoyerTexte(brut);
}

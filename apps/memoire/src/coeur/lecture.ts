/**
 * Lit le texte d'un document, entièrement sur l'appareil : le document en clair ne va nulle part. Les moteurs (pdf.js,
 * Tesseract et ses dictionnaires français et anglais) viennent du serveur de la maison, au premier usage seulement.
 */
const TEXTE_MAX = 500_000
/** Un scan se lit image par image, plusieurs secondes chacune. */
const PAGES_SCAN = 20
const DEPLIE_MAX = 80_000_000

export type Lecture = { texte: string; coupee: boolean }
export type Dire = (etape: string) => void

const extension = (f: File) => /\.([^.]+)$/.exec(f.name)?.[1].toLowerCase() ?? ''
const TEXTES = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'ics', 'vcf', 'eml', 'xml', 'yml', 'yaml', 'html', 'htm'])
const BUREAU: Record<string, (z: Zip) => Promise<string>> = { docx: lireWord, xlsx: lireExcel, pptx: lirePowerpoint, odt: lireOdf, ods: lireOdf, odp: lireOdf }

/** null : ce genre de document ne contient pas de texte qu'on sache lire (vidéo, archive…). */
export async function lireDocument(f: File, dire: Dire = () => {}): Promise<Lecture | null> {
  const ext = extension(f)
  let lu: Lecture
  if (f.type === 'application/pdf' || ext === 'pdf') lu = await lirePdf(f, dire)
  else if (f.type.startsWith('image/') && f.type !== 'image/svg+xml') lu = { texte: await avecOcr(dire, async (ocr) => ocr(await enCanvas(f))), coupee: false }
  else if (BUREAU[ext]) lu = { texte: await BUREAU[ext](await ouvrirZip(f)), coupee: false }
  else if (f.type.startsWith('text/') || TEXTES.has(ext)) lu = { texte: decoder(await f.arrayBuffer(), ext), coupee: false }
  else return null
  const texte = lu.texte.replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  return { texte: texte.slice(0, TEXTE_MAX), coupee: lu.coupee || texte.length > TEXTE_MAX }
}

function decoder(o: ArrayBuffer, ext: string): string {
  let t: string
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(o) } catch { t = new TextDecoder('windows-1252').decode(o) }
  return /^html?$/.test(ext) ? enTexte(t.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '').replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]*>/gi, '\n')) : t
}

const ENTITES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
/** Le résultat n'est jamais affiché comme une page : c'est du texte, quoi qu'il contienne. */
const enTexte = (xml: string) => xml.replace(/<[^>]*>/g, '').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (tout, dec, hex, nom) => {
  const n = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ENTITES[nom] ?? tout
})

async function enCanvas(f: Blob): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(f).catch(() => { throw new Error('Cette image ne s’ouvre pas sur cet appareil.') })
  const echelle = Math.min(1, 2400 / Math.max(image.width, image.height))
  const c = document.createElement('canvas')
  c.width = Math.round(image.width * echelle)
  c.height = Math.round(image.height * echelle)
  c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height)
  image.close()
  return c
}

type Ocr = (image: HTMLCanvasElement) => Promise<string>
async function avecOcr<T>(dire: Dire, f: (ocr: Ocr) => Promise<T>): Promise<T> {
  dire('Préparation de la lecture')
  autoriserMoteurs()
  const { createWorker } = await import('tesseract.js')
  const ocr = `${location.origin}/ocr/`
  const moteur = await createWorker(['fra', 'eng'], 1, { workerPath: `${ocr}worker.min.js`, corePath: ocr, langPath: ocr, workerBlobURL: false })
  try {
    dire('Lecture de l’image')
    return await f(async (image) => {
      const { data } = await moteur.recognize(image)
      image.width = image.height = 0
      // Une photo sans texte donne quelques signes au hasard : mieux vaut rien.
      return data.confidence < 35 ? '' : data.text
    })
  } finally {
    await moteur.terminate()
  }
}

async function lirePdf(f: Blob, dire: Dire): Promise<Lecture> {
  dire('Ouverture du PDF')
  autoriserMoteurs()
  const [pdfjs, { default: moteur }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = moteur
  const tache = pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), wasmUrl: `${location.origin}/ocr/pdf/` })
  tache.onPassword = () => { void tache.destroy(); throw new Error('Ce PDF est protégé par un mot de passe.') }
  const pdf = await tache.promise.catch((e: Error) => { throw new Error(/password/i.test(`${e.name} ${e.message}`) ? 'Ce PDF est protégé par un mot de passe.' : 'Ce PDF est abîmé ou illisible.') })
  try {
    const pages: string[] = []
    let longueur = 0
    for (let i = 1; i <= pdf.numPages && longueur < TEXTE_MAX; i++) {
      const { items } = await (await pdf.getPage(i)).getTextContent()
      const t = items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : ' ') : '')).join('')
      pages.push(t)
      longueur += t.length
      if (i % 10 === 0) dire(`Lecture de la page ${i} sur ${pdf.numPages}`)
    }
    // Presque pas de texte dans une page : c'est une image, scannée ou photographiée.
    const scans = pages.flatMap((t, i) => (t.replace(/\s/g, '').length < 30 ? [i] : []))
    const lues = scans.slice(0, PAGES_SCAN)
    if (lues.length) {
      await avecOcr(dire, async (ocr) => {
        for (const [k, i] of lues.entries()) {
          dire(`Lecture de la page scannée ${k + 1} sur ${lues.length}`)
          const page = await pdf.getPage(i + 1)
          const v = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(2.5, 2200 / Math.max(v.width, v.height)) })
          const canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          await page.render({ canvas, viewport }).promise
          pages[i] = (await ocr(canvas)) || pages[i]
        }
      })
    }
    return {
      texte: pages.map((t, i) => (t.trim() ? `[page ${i + 1}]\n${t.trim()}` : '')).filter(Boolean).join('\n\n'),
      coupee: scans.length > lues.length || pages.length < pdf.numPages,
    }
  } finally {
    void tache.destroy()
  }
}

/** La politique de la page refuse de lancer un programme à une adresse quelconque : seuls ces deux moteurs sont permis. */
let moteursPermis = false
function autoriserMoteurs(): void {
  type Regle = { createScriptURL(u: string): string }
  const types = (window as { trustedTypes?: { createPolicy(nom: string, r: Regle): Regle } }).trustedTypes
  if (moteursPermis || !types) return
  moteursPermis = true
  types.createPolicy('default', {
    createScriptURL: (u) => {
      const a = new URL(u, location.origin)
      if (a.origin === location.origin && /^\/(ocr\/worker\.min\.js|assets\/pdf\.worker[\w.-]*\.mjs)$/.test(a.pathname)) return a.href
      throw new TypeError('Programme refusé')
    },
  })
}

type Zip = { noms: string[]; lire: (nom: string) => Promise<string> }
/** Word, Excel et leurs cousins sont des archives zip de fichiers XML. */
export async function ouvrirZip(f: Blob): Promise<Zip> {
  const o = new Uint8Array(await f.arrayBuffer())
  const v = new DataView(o.buffer)
  const illisible = () => new Error('Ce document est abîmé ou protégé par un mot de passe.')
  let fin = o.length - 22
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--
  if (fin < 0) throw illisible()
  const entrees = new Map<string, { place: number; taille: number; mode: number }>()
  try {
    for (let i = v.getUint16(fin + 10, true), p = v.getUint32(fin + 16, true); i > 0; i--) {
      const nom = new TextDecoder().decode(o.subarray(p + 46, p + 46 + v.getUint16(p + 28, true)))
      entrees.set(nom, { mode: v.getUint16(p + 10, true), taille: v.getUint32(p + 20, true), place: v.getUint32(p + 42, true) })
      p += 46 + v.getUint16(p + 28, true) + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
    }
  } catch { throw illisible() }
  // Une petite archive piégée peut se déplier en gigaoctets : on s'arrête avant.
  let deplie = 0
  return {
    noms: [...entrees.keys()],
    lire: async (nom) => {
      const e = entrees.get(nom)
      if (!e) return ''
      const debut = e.place + 30 + v.getUint16(e.place + 26, true) + v.getUint16(e.place + 28, true)
      const contenu = o.slice(debut, debut + e.taille)
      const flux = new Blob([contenu]).stream()
      const lecteur = (e.mode === 8 ? flux.pipeThrough(new DecompressionStream('deflate-raw')) : flux).getReader()
      const decodeur = new TextDecoder()
      let texte = ''
      for (;;) {
        const { done, value } = await lecteur.read()
        if (done) return texte + decodeur.decode()
        if ((deplie += value.length) > DEPLIE_MAX) throw new Error('Ce document est trop gros pour être lu.')
        texte += decodeur.decode(value, { stream: true })
      }
    },
  }
}

const numeriques = (z: Zip, forme: RegExp) => z.noms.filter((n) => forme.test(n)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

async function lireWord(z: Zip): Promise<string> {
  const xml = await z.lire('word/document.xml')
  return enTexte(xml.replace(/<w:(?:instrText|delText)\b[\s\S]*?<\/w:\w+>/g, '').replace(/<w:tab\/>|<\/w:tc>/g, ' ').replace(/<w:br\b[^>]*>|<\/w:p>/g, '\n'))
}
async function lirePowerpoint(z: Zip): Promise<string> {
  const pages = await Promise.all(numeriques(z, /^ppt\/slides\/slide\d+\.xml$/).map((n) => z.lire(n)))
  return pages.map((x, i) => `[page ${i + 1}]\n${enTexte(x.replace(/<\/a:p>/g, '\n'))}`).join('\n\n')
}
async function lireOdf(z: Zip): Promise<string> {
  return enTexte((await z.lire('content.xml')).replace(/<office:(?:automatic-styles|scripts)\b[\s\S]*?<\/office:[\w-]+>/g, '').replace(/<\/table:table-cell>/g, ' ; ').replace(/<\/table:table-row>|<text:line-break\/>/g, '\n').replace(/<\/text:(?:p|h)>(?! ; )/g, '\n'))
}
async function lireExcel(z: Zip): Promise<string> {
  const communs = [...(await z.lire('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => enTexte(m[1]))
  const noms = [...(await z.lire('xl/workbook.xml')).matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => enTexte(m[1]))
  const feuilles = await Promise.all(numeriques(z, /^xl\/worksheets\/sheet\d+\.xml$/).map((n) => z.lire(n)))
  return feuilles.map((xml, i) => `[feuille ${noms[i] ?? i + 1}]\n${[...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map((r) =>
    [...r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
      const valeur = enTexte(/<(?:v|t)\b[^>]*>([\s\S]*?)<\/(?:v|t)>/.exec(c[2] ?? '')?.[1] ?? '')
      return /\bt="s"/.test(c[1]) ? communs[Number(valeur)] ?? '' : valeur
    }).join(' ; ')).join('\n')}`).join('\n\n')
}

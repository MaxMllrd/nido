// Images tirées de la vidéo, dans le navigateur (balise <video> + canvas) : rien n'est envoyé ailleurs qu'à l'IA choisie.
// Le navigateur doit savoir lire la vidéo : le serveur choisit la version H.264, lue par Chrome, Safari, Edge et Firefox.

export type Image = { temps: number; donnees: string }

function chargerVideo(fichier: Blob): Promise<{ video: HTMLVideoElement; liberer: () => void }> {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(fichier)
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const liberer = () => {
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }
    const minuterie = setTimeout(() => (liberer(), ko(new Error('Vidéo trop longue à ouvrir.'))), 20_000)
    video.onloadeddata = () => (clearTimeout(minuterie), ok({ video, liberer }))
    video.onerror = () => (clearTimeout(minuterie), liberer(), ko(new Error('Ce navigateur ne sait pas lire la vidéo.')))
    video.src = url
  })
}

function aller(video: HTMLVideoElement, temps: number): Promise<void> {
  return new Promise((ok) => {
    const fini = () => (video.removeEventListener('seeked', fini), ok())
    video.addEventListener('seeked', fini)
    video.currentTime = Math.min(Math.max(temps, 0), Math.max(video.duration - 0.05, 0))
    setTimeout(fini, 4000)
  })
}

/** Dessine l'image courante : `largeur` en pixels, `carre` = recadrage au centre (photo de la recette). */
function dessiner(video: HTMLVideoElement | ImageBitmap, largeur: number, carre: boolean, qualite: number): string {
  const vw = 'videoWidth' in video ? video.videoWidth : video.width
  const vh = 'videoHeight' in video ? video.videoHeight : video.height
  const cote = Math.min(vw, vh)
  const [sx, sy, sw, sh] = carre ? [(vw - cote) / 2, (vh - cote) / 2, cote, cote] : [0, 0, vw, vh]
  const w = Math.min(largeur, sw)
  const h = Math.round((w * sh) / sw)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(video, sx, sy, sw, sh, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', qualite)
}

/**
 * `nombre` images régulièrement réparties (en évitant le tout début et la toute fin), assez petites pour que
 * l'ensemble reste sous `budget` caractères (limite d'envoi au relais d'IA : 1 Mo).
 */
export async function imagesDeLaVideo(fichier: Blob, nombre = 8, budget = 800_000): Promise<Image[]> {
  const { video, liberer } = await chargerVideo(fichier)
  try {
    const d = video.duration
    if (!isFinite(d) || d <= 0 || !video.videoWidth) return []
    const temps = Array.from({ length: nombre }, (_, i) => d * (0.04 + (0.92 * i) / Math.max(nombre - 1, 1)))
    let largeur = 448
    let qualite = 0.72
    for (let essai = 0; essai < 3; essai++) {
      const images: Image[] = []
      for (const t of temps) {
        await aller(video, t)
        images.push({ temps: t, donnees: dessiner(video, largeur, false, qualite) })
      }
      if (images.reduce((n, i) => n + i.donnees.length, 0) <= budget) return images
      largeur = Math.round(largeur * 0.78)
      qualite -= 0.1
    }
    return []
  } finally {
    liberer()
  }
}

/** Photo de la recette : l'image à `temps`, recadrée en carré, sous `max` caractères. */
export async function photoDeLaVideo(fichier: Blob, temps: number, max = 250_000): Promise<string | null> {
  const { video, liberer } = await chargerVideo(fichier)
  try {
    await aller(video, temps)
    for (const [largeur, qualite] of [[640, 0.82], [520, 0.75], [400, 0.7]] as const) {
      const photo = dessiner(video, largeur, true, qualite)
      if (photo.length <= max) return photo
    }
    return null
  } finally {
    liberer()
  }
}

/**
 * Photos (carrousel TikTok, photo d'un site, image d'un Reel) réduites pour l'IA : ensemble sous `budget`
 * caractères. `temps` vaut ici le numéro de la photo.
 */
export async function imagesDesPhotos(fichiers: Blob[], budget = 800_000): Promise<{ images: Image[]; bitmaps: ImageBitmap[] }> {
  const bitmaps: ImageBitmap[] = []
  for (const f of fichiers.slice(0, 10)) {
    try {
      bitmaps.push(await createImageBitmap(f))
    } catch {
      /* format que ce navigateur ne lit pas : on passe */
    }
  }
  let largeur = bitmaps.length > 5 ? 512 : 768
  let qualite = 0.75
  for (let essai = 0; essai < 4; essai++) {
    const images = bitmaps.map((b, k) => ({ temps: k, donnees: dessiner(b, largeur, false, qualite) }))
    if (images.reduce((n, i) => n + i.donnees.length, 0) <= budget) return { images, bitmaps }
    largeur = Math.round(largeur * 0.78)
    qualite -= 0.08
  }
  return { images: [], bitmaps }
}

/** Photo de la recette à partir d'une photo : recadrée en carré, sous `max` caractères. */
export function photoDeBitmap(b: ImageBitmap, max = 250_000): string | null {
  for (const [largeur, qualite] of [[640, 0.82], [520, 0.75], [400, 0.7]] as const) {
    const photo = dessiner(b, largeur, true, qualite)
    if (photo.length <= max) return photo
  }
  return null
}

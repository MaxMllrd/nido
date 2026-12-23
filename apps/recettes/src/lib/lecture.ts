// Lecture d'un lien de recette par l'Edge Function recettes-tiktok : TikTok, Shorts YouTube, Reels Instagram ou
// site de recettes (ces sites refusent les appels directs du navigateur).
import { supabase, SUPABASE_CLE, SUPABASE_URL } from './supabase'
import type { Source } from './recette'

export type Lecture = Source & {
  id?: string | null
  musique?: string
  /** Carrousel photo TikTok. */
  photos?: boolean
  /** Vidéo TikTok téléchargeable (images tirées de la vidéo). */
  video?: boolean
  /** Nombre d'images que le serveur peut donner (photos d'un carrousel, photo d'un site…). */
  images?: number
  alertes: string[]
}

const HOTES_VIDEO = /^((www\.|m\.|vm\.|vt\.)?tiktok\.com|(www\.|m\.)?youtube\.com|youtu\.be|(www\.|m\.)?instagram\.com)$/i
const PRIVES = /(^localhost$|\.(local|localhost|internal|lan|home|arpa|intranet|corp|test|invalid)$)/i

/** Lien utilisable ? Vidéos TikTok, YouTube, Instagram, ou n'importe quel site public en https. */
function utilisable(u: URL): boolean {
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
  const h = u.hostname.toLowerCase()
  if (HOTES_VIDEO.test(h)) return true
  return h.includes('.') && !/^[\d.]+$/.test(h) && !h.startsWith('[') && !PRIVES.test(h)
}

/** Retrouve le lien dans un texte collé (les boutons Partager ajoutent souvent du texte autour). */
export function trouverLien(texte: string): string | null {
  for (const m of texte.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    try {
      const u = new URL(m[0].replace(/[),.;!?]+$/, '').replace(/^http:/, 'https:'))
      if (utilisable(u)) return u.toString()
    } catch {
      /* pas une adresse */
    }
  }
  return null
}

export type Plateforme = NonNullable<Source['plateforme']>
export function plateformeDuLien(lien: string): Plateforme {
  const h = new URL(lien).hostname.toLowerCase()
  return /tiktok\.com$/.test(h) ? 'tiktok' : /youtu(\.be|be\.com)$/.test(h) ? 'youtube' : /instagram\.com$/.test(h) ? 'instagram' : 'site'
}

async function jeton(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const j = data.session?.access_token
  if (!j) throw new Error('Session expirée, reconnecte-toi à Nido.')
  return j
}

async function appeler(chemin: '' | '/video' | '/images', lien: string, delai: number): Promise<Response> {
  return fetch(`${SUPABASE_URL}/functions/v1/recettes-tiktok${chemin}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await jeton()}`, apikey: SUPABASE_CLE },
    body: JSON.stringify({ url: lien }),
    signal: AbortSignal.timeout(delai),
  })
}

async function messageErreur(r: Response, defaut: string): Promise<string> {
  const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null
  return j?.error?.message ?? `${defaut} (erreur ${r.status}).`
}

/** Le fichier vidéo TikTok (MP4 H.264), passé par le serveur. */
export async function telechargerVideo(lien: string): Promise<Blob> {
  const r = await appeler('/video', lien, 90_000)
  if (!r.ok) throw new Error(await messageErreur(r, 'Vidéo indisponible'))
  return r.blob()
}

/** Les images du lien (photos d'un carrousel, photo de la recette…), passées par le serveur. */
export async function telechargerImages(lien: string): Promise<Blob[]> {
  const r = await appeler('/images', lien, 90_000)
  if (!r.ok) throw new Error(await messageErreur(r, 'Images indisponibles'))
  const j = (await r.json()) as { images?: unknown }
  const sortie: Blob[] = []
  for (const d of Array.isArray(j.images) ? j.images : []) {
    if (typeof d !== 'string' || !/^data:image\/(jpeg|png|webp|gif|avif);base64,/.test(d)) continue
    sortie.push(await (await fetch(d)).blob())
  }
  return sortie
}

export async function lireLien(lien: string): Promise<Lecture> {
  let r: Response
  try {
    r = await appeler('', lien, 45_000)
  } catch {
    throw new Error('Le service de lecture ne répond pas. Réessaie, ou colle le texte de la recette à la main.')
  }
  const j = (await r.json().catch(() => null)) as (Lecture & { error?: { message?: string } }) | null
  if (!r.ok || !j) {
    if (r.status === 404) throw new Error("Le service de lecture n'est pas encore installé. Colle le texte de la recette à la main.")
    throw new Error(j?.error?.message ?? `Lecture du lien impossible (erreur ${r.status}).`)
  }
  return { ...j, alertes: Array.isArray(j.alertes) ? j.alertes : [] }
}

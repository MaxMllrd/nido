// Lecture d'un TikTok par l'Edge Function recettes-tiktok (TikTok refuse les appels directs du navigateur).
import { supabase, SUPABASE_CLE, SUPABASE_URL } from './supabase'
import type { Source } from './recette'

export type LectureTikTok = Source & { id?: string | null; musique?: string; photos?: boolean; video?: boolean; alertes: string[] }

const HOTES = /^(www\.|m\.|vm\.|vt\.)?tiktok\.com$/i

/** Retrouve un lien TikTok dans un texte collé (le bouton Partager de TikTok ajoute souvent du texte autour). */
export function trouverLien(texte: string): string | null {
  for (const m of texte.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    try {
      const u = new URL(m[0].replace(/[),.;!?]+$/, '').replace(/^http:/, 'https:'))
      if (HOTES.test(u.hostname)) return u.toString()
    } catch {
      /* pas une adresse */
    }
  }
  return null
}

async function jeton(): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const j = data.session?.access_token
  if (!j) throw new Error('Session expirée, reconnecte-toi à Nido.')
  return j
}

/** Le fichier vidéo (MP4 H.264), passé par le serveur : TikTok refuse que le navigateur le lise directement. */
export async function telechargerVideo(lien: string): Promise<Blob> {
  const r = await fetch(`${SUPABASE_URL}/functions/v1/recettes-tiktok/video`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await jeton()}`, apikey: SUPABASE_CLE },
    body: JSON.stringify({ url: lien }),
    signal: AbortSignal.timeout(90_000),
  })
  if (!r.ok) {
    const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new Error(j?.error?.message ?? `Vidéo indisponible (erreur ${r.status}).`)
  }
  return r.blob()
}

export async function lireTikTok(lien: string): Promise<LectureTikTok> {
  let r: Response
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/recettes-tiktok`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await jeton()}`, apikey: SUPABASE_CLE },
      body: JSON.stringify({ url: lien }),
      signal: AbortSignal.timeout(45_000),
    })
  } catch {
    throw new Error('Le service de lecture TikTok ne répond pas. Réessaie, ou colle le texte de la recette à la main.')
  }
  const j = (await r.json().catch(() => null)) as (LectureTikTok & { error?: { message?: string } }) | null
  if (!r.ok || !j) {
    if (r.status === 404) throw new Error("Le service de lecture TikTok n'est pas encore installé. Colle le texte de la recette à la main.")
    throw new Error(j?.error?.message ?? `Lecture du TikTok impossible (erreur ${r.status}).`)
  }
  return { ...j, alertes: Array.isArray(j.alertes) ? j.alertes : [] }
}

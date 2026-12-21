// Lecture d'un TikTok par l'Edge Function recettes-tiktok (TikTok refuse les appels directs du navigateur).
import { supabase, SUPABASE_CLE, SUPABASE_URL } from './supabase'
import type { Source } from './recette'

export type LectureTikTok = Source & { id?: string | null; musique?: string; photos?: boolean; alertes: string[] }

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

export async function lireTikTok(lien: string): Promise<LectureTikTok> {
  const { data } = await supabase.auth.getSession()
  const jeton = data.session?.access_token
  if (!jeton) throw new Error('Session expirée, reconnecte-toi à Nido.')
  let r: Response
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/recettes-tiktok`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jeton}`, apikey: SUPABASE_CLE },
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

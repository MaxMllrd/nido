import { supabase } from './supabase'

/**
 * Jeux favoris, rangés avec les autres préférences du compte (portail_profiles.preferences), donc les mêmes sur tous les appareils.
 * On relit juste avant d'écrire, pour ne toucher à aucune autre préférence.
 */
export const SUJET_FAVORIS = 'jeux.favoris'
type Prefs = Record<string, unknown>

async function preferences(uid: string): Promise<Prefs> {
  const { data, error } = await supabase.from('portail_profiles').select('preferences').eq('user_id', uid).maybeSingle()
  if (error) throw new Error(error.message)
  return (data?.preferences as Prefs | null) ?? {}
}
export const nettoyer = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((i): i is string => typeof i === 'string'))] : [])
export const lireFavoris = async (uid: string) => nettoyer((await preferences(uid)).jeux_favoris)
export async function ecrireFavoris(uid: string, l: string[]) {
  const p = await preferences(uid)
  const { error } = await supabase.from('portail_profiles').upsert({ user_id: uid, preferences: { ...p, jeux_favoris: l } })
  if (error) throw new Error(error.message)
}

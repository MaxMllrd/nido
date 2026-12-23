// Carnet de lieux commun à toutes les applis Nido (table core_lieux, privée, RLS propriétaire seul).
// Loisirs y range les arrêts des balades ; Resto et Sorties s'en serviront pour leurs lieux sympas.
import type { Arret } from './arrets'
import { supabase } from './supabase'

export type LieuCarnet = {
  id: string
  nom: string
  categorie: string
  lon: number
  lat: number
  osm_id: string | null
  infos: Record<string, string>
  notes: string
  favori: boolean
  origine: string
  cree_le: string
}

const COLONNES = 'id, nom, categorie, lon, lat, osm_id, infos, notes, favori, origine, cree_le'
const CATEGORIES = ['essence', 'resto', 'cafe', 'panorama', 'col', 'visite', 'nature', 'sport', 'baignade', 'culture']

export async function listerLieux(): Promise<LieuCarnet[]> {
  const { data, error } = await supabase.from('core_lieux').select(COLONNES).order('cree_le', { ascending: false }).limit(2000)
  if (error) throw new Error(error.message)
  return (data ?? []) as LieuCarnet[]
}

const ligne = (a: Arret) => ({
  nom: a.nom.trim().slice(0, 120) || 'Lieu',
  categorie: CATEGORIES.includes(a.categorie) ? a.categorie : 'autre',
  lon: a.lon, lat: a.lat, osm_id: a.osm_id ?? null, infos: a.infos ?? {}, origine: 'loisirs',
})

/**
 * Range des arrêts dans le carnet et renvoie les arrêts avec leur identifiant de carnet (lieu_id).
 * Un lieu OpenStreetMap déjà rangé est mis à jour, pas dupliqué (contrainte user_id + osm_id).
 */
export async function garderDansCarnet(arrets: Arret[]): Promise<Arret[]> {
  const aRanger = arrets.filter((a) => !a.lieu_id)
  if (!aRanger.length) return arrets
  const avecOsm = aRanger.filter((a) => a.osm_id)
  const sansOsm = aRanger.filter((a) => !a.osm_id)
  const ids = new Map<Arret, string>()
  if (avecOsm.length) {
    const { data, error } = await supabase.from('core_lieux').upsert(avecOsm.map(ligne), { onConflict: 'user_id,osm_id' }).select('id, osm_id')
    if (error) throw new Error(error.message)
    for (const a of avecOsm) { const l = data?.find((x) => x.osm_id === a.osm_id); if (l) ids.set(a, l.id as string) }
  }
  if (sansOsm.length) {
    const { data, error } = await supabase.from('core_lieux').insert(sansOsm.map(ligne)).select('id')
    if (error) throw new Error(error.message)
    sansOsm.forEach((a, i) => { const l = data?.[i]; if (l) ids.set(a, l.id as string) })
  }
  return arrets.map((a) => (ids.has(a) ? { ...a, lieu_id: ids.get(a) } : a))
}

export async function retirerDuCarnet(id: string): Promise<void> {
  const { error } = await supabase.from('core_lieux').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

export async function modifierLieu(id: string, champs: { favori?: boolean; notes?: string }): Promise<void> {
  const { error } = await supabase.from('core_lieux').update(champs).eq('id', id)
  if (error) throw new Error(error.message)
}

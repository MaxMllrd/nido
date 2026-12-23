// Balades enregistrées : table loisirs_itineraires (privée, RLS) + partage par les groupes Nido Core.
import type { Point } from './geo'
import { simplifier } from './geo'
import { supabase } from './supabase'
import type { Arret } from './arrets'

export type BaladeEnregistree = {
  id: string
  user_id: string
  nom: string
  notes: string
  genre: 'boucle' | 'trajet' | 'import'
  points: [number, number][]
  trace: Point[]
  distance_m: number
  duree_s: number
  denivele_m: number
  sinuosite: number
  options: Record<string, unknown>
  source: 'brouter' | 'osrm' | 'gpx'
  /** Arrêts prévus (essence, resto…), recopiés dans la balade pour ceux à qui elle est partagée. */
  arrets: Arret[]
  cree_le: string
  modifie_le: string
  supprime_le: string | null
}

export type NouvelleBalade = Omit<BaladeEnregistree, 'id' | 'user_id' | 'cree_le' | 'modifie_le' | 'supprime_le'>

const BASE = 'id, user_id, nom, notes, genre, points, trace, distance_m, duree_s, denivele_m, sinuosite, options, source, cree_le, modifie_le, supprime_le'
const COLONNES = `${BASE}, arrets`

/** Tant que la migration des arrêts n'est pas appliquée, la colonne « arrets » n'existe pas : on lit sans. */
const sansColonneArrets = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || /arrets/.test(e.message ?? ''))
const avecArrets = (rows: unknown[] | null) => (rows ?? []).map((r) => ({ arrets: [], ...(r as object) })) as unknown as BaladeEnregistree[]

/** Arrêts tels qu'ils sont rangés dans la balade : l'essentiel, sans le kilomètre (recalculé à l'affichage). */
export const arretsPourBase = (arrets: Arret[]) =>
  arrets.slice(0, 30).map(({ nom, categorie, lon, lat, osm_id, lieu_id }) => ({ nom: nom.slice(0, 120), categorie, lon, lat, ...(osm_id ? { osm_id } : {}), ...(lieu_id ? { lieu_id } : {}) }))

/** Allège le tracé (5 m de tolérance, 20 000 points max) et arrondit les coordonnées (~10 cm). */
export function preparerTrace(trace: Point[]): Point[] {
  let t = simplifier(trace, 5)
  let tol = 5
  while (t.length > 20000) { tol *= 2; t = simplifier(trace, tol) }
  return t.map((p) => {
    const q: Point = [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]
    return p[2] !== undefined && Number.isFinite(p[2]) ? [q[0], q[1], Math.round(p[2])] : q
  })
}

/** Mes balades et celles qu'on m'a partagées (RLS fait le tri), sans les miennes à la corbeille. */
export async function listerBalades(): Promise<BaladeEnregistree[]> {
  const lire = (cols: string) => supabase.from('loisirs_itineraires').select(cols)
    .is('supprime_le', null).order('cree_le', { ascending: false }).limit(500)
  let { data, error } = await lire(COLONNES)
  if (sansColonneArrets(error)) ({ data, error } = await lire(BASE))
  if (error) throw new Error(error.message)
  return avecArrets(data)
}

export async function listerCorbeille(): Promise<BaladeEnregistree[]> {
  const lire = (cols: string) => supabase.from('loisirs_itineraires').select(cols)
    .not('supprime_le', 'is', null).order('supprime_le', { ascending: false })
  let { data, error } = await lire(COLONNES)
  if (sansColonneArrets(error)) ({ data, error } = await lire(BASE))
  if (error) throw new Error(error.message)
  return avecArrets(data)
}

export async function enregistrer(b: NouvelleBalade): Promise<BaladeEnregistree> {
  const { arrets, ...reste } = b
  const ligne = { ...reste, nom: b.nom.trim().slice(0, 120) || 'Balade', notes: b.notes.slice(0, 2000), trace: preparerTrace(b.trace), points: b.points.slice(0, 60) }
  if (!arrets.length) {
    // Sans arrêt, on n'envoie pas la colonne : ça marche aussi avant la migration des arrêts.
    const { data, error } = await supabase.from('loisirs_itineraires').insert(ligne).select(BASE).single()
    if (error) throw new Error(error.message)
    return { arrets: [], ...(data as object) } as unknown as BaladeEnregistree
  }
  const { data, error } = await supabase.from('loisirs_itineraires').insert({ ...ligne, arrets: arretsPourBase(arrets) }).select(COLONNES).single()
  if (error) throw new Error(sansColonneArrets(error) ? 'Les arrêts ne sont pas encore activés sur le serveur (migration à appliquer).' : error.message)
  return data as unknown as BaladeEnregistree
}

export async function modifier(id: string, champs: { nom?: string; notes?: string; arrets?: Arret[]; points?: [number, number][]; trace?: Point[]; distance_m?: number; duree_s?: number; denivele_m?: number; sinuosite?: number }): Promise<void> {
  const { arrets, trace, ...reste } = champs
  const maj: Record<string, unknown> = { ...reste }
  if (arrets) maj.arrets = arretsPourBase(arrets)
  if (trace) maj.trace = preparerTrace(trace)
  const { error } = await supabase.from('loisirs_itineraires').update(maj).eq('id', id)
  if (error) throw new Error(sansColonneArrets(error) ? 'Les arrêts ne sont pas encore activés sur le serveur (migration à appliquer).' : error.message)
}

export async function mettreCorbeille(id: string, oui = true): Promise<void> {
  const { error } = await supabase.from('loisirs_itineraires').update({ supprime_le: oui ? new Date().toISOString() : null }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function supprimerDefinitivement(id: string): Promise<void> {
  const { error } = await supabase.from('loisirs_itineraires').delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** La corbeille se vide seule après 30 jours (fait à l'ouverture de l'appli). */
export async function viderVieilleCorbeille(): Promise<void> {
  const limite = new Date(Date.now() - 30 * 86400000).toISOString()
  await supabase.from('loisirs_itineraires').delete().lt('supprime_le', limite)
}

// --- Partage (Nido Core) ------------------------------------------------------------------------------
export type Groupe = { id: string; nom: string }
export type Partage = { id: string; groupe_id: string | null; user_id: string | null; droit: string; expire_le: string | null }

export async function mesGroupes(): Promise<Groupe[]> {
  const { data, error } = await supabase.from('core_groupes').select('id, nom').order('nom')
  if (error) throw new Error(error.message)
  return (data ?? []) as Groupe[]
}

export async function partagesDe(id: string): Promise<Partage[]> {
  const { data, error } = await supabase.from('core_partages').select('id, groupe_id, user_id, droit, expire_le')
    .eq('ressource_type', 'loisirs_itineraire').eq('ressource_id', id)
  if (error) throw new Error(error.message)
  return (data ?? []) as Partage[]
}

/** Toujours en lecture seule : les autres membres voient la balade et l'exportent, sans la modifier. */
export async function partager(id: string, groupe: string, jours?: number): Promise<void> {
  const { error } = await supabase.rpc('core_partager', { p_type: 'loisirs_itineraire', p_id: id, p_groupe: groupe, p_droit: 'lecture', p_jours: jours ?? null })
  if (error) throw new Error(error.message)
}

export async function revoquer(partage: string): Promise<void> {
  const { error } = await supabase.rpc('core_revoquer_partage', { p_partage: partage })
  if (error) throw new Error(error.message)
}

export async function moi(): Promise<string | null> {
  const { data } = await supabase.auth.getSession()
  return data.session?.user.id ?? null
}

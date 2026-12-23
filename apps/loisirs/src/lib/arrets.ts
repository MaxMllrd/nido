// Points d'arrêt d'une balade (essence, resto, café, point de vue, col) : trouvés le long de la route
// (OpenStreetMap via Overpass), placés dans l'ordre de la balade, et si on le veut, la route passe par eux.
import { distance, longueur, type Point } from './geo'
import type { LieuOsm } from './decouvrir'

export type CategorieArret = 'essence' | 'resto' | 'cafe' | 'panorama' | 'col'

export type Arret = {
  nom: string
  categorie: CategorieArret | string
  lon: number
  lat: number
  /** « node/123 » : lieu OpenStreetMap d'origine. */
  osm_id?: string
  /** Ligne du carnet de lieux (core_lieux) une fois la balade enregistrée. */
  lieu_id?: string
  /** Horaires, site, téléphone, cuisine, marque : ce qu'OpenStreetMap en dit. */
  infos?: Record<string, string>
}

/** Arrêt placé sur la balade : à quel kilomètre, et à quelle distance de la route. */
export type ArretPlace = Arret & { km: number; ecart_m: number }

export const MAX_ARRETS = 30

/** Ce qui sert vraiment pendant une balade, sans recopier toute la fiche OpenStreetMap. */
export function infosUtiles(tags: Record<string, string>): Record<string, string> {
  const res: Record<string, string> = {}
  const garder: [string, string][] = [
    ['opening_hours', 'horaires'], ['website', 'site'], ['contact:website', 'site'], ['phone', 'tel'],
    ['contact:phone', 'tel'], ['cuisine', 'cuisine'], ['brand', 'marque'], ['ele', 'altitude'],
  ]
  for (const [k, cle] of garder) {
    const v = tags[k]
    if (v && !res[cle]) res[cle] = v.slice(0, 200)
  }
  return res
}

export const depuisOsm = (l: LieuOsm): Arret =>
  ({ nom: l.nom.slice(0, 120), categorie: l.categorie, lon: l.lon, lat: l.lat, osm_id: l.id, infos: infosUtiles(l.tags) })

/** Kilomètres cumulés le long du tracé, point par point. */
function cumul(trace: Point[]): number[] {
  const c = [0]
  for (let i = 1; i < trace.length; i++) c.push(c[i - 1] + distance(trace[i - 1], trace[i]))
  return c
}

/** Point du tracé le plus proche (index, kilomètre, écart en mètres). */
export function surLaRoute(trace: Point[], p: [number, number], km = cumul(trace)): { index: number; km: number; ecart_m: number } {
  let meilleur = 0, d = Infinity
  for (let i = 0; i < trace.length; i++) {
    const x = distance(trace[i], p)
    if (x < d) { d = x; meilleur = i }
  }
  return { index: meilleur, km: Math.round(km[meilleur] / 100) / 10, ecart_m: Math.round(d) }
}

/** Arrêts triés dans l'ordre de la balade, avec leur kilomètre. */
export function placer(trace: Point[], arrets: Arret[]): ArretPlace[] {
  if (trace.length < 2) return arrets.map((a) => ({ ...a, km: 0, ecart_m: 0 }))
  const km = cumul(trace)
  return arrets
    .map((a) => { const s = surLaRoute(trace, [a.lon, a.lat], km); return { ...a, km: s.km, ecart_m: s.ecart_m } })
    .sort((a, b) => a.km - b.km)
}

/** Même lieu ? (même fiche OpenStreetMap, ou à moins de 15 m avec le même nom). */
export const memeLieu = (a: Arret, b: Arret) =>
  (!!a.osm_id && a.osm_id === b.osm_id) || (a.nom === b.nom && distance([a.lon, a.lat], [b.lon, b.lat]) < 15)

/**
 * Points de passage qui font passer la route par les arrêts : chaque arrêt est glissé entre les points
 * existants, à sa place le long du tracé. Le départ et l'arrivée ne bougent pas. 30 points au plus
 * (limite du service de routage) : au-delà, on garde les arrêts et on retire des points intermédiaires.
 */
export function pointsAvecArrets(points: [number, number][], trace: Point[], arrets: Arret[]): [number, number][] {
  if (points.length < 2 || !arrets.length) return points
  const km = cumul(trace)
  type P = { p: [number, number]; pos: number; arret: boolean }
  const fixes: P[] = points.map((p, i) => ({
    p, arret: false,
    pos: i === 0 ? -1 : i === points.length - 1 ? Infinity : surLaRoute(trace, p, km).index,
  }))
  // Un point intermédiaire qui retombe sur le départ (boucle) garde sa place dans l'ordre d'origine.
  for (let i = 1; i < fixes.length - 1; i++) if (fixes[i].pos < fixes[i - 1].pos) fixes[i].pos = fixes[i - 1].pos
  const ajoutes: P[] = arrets
    .filter((a) => !points.some((p) => distance(p, [a.lon, a.lat]) < 15))
    .map((a) => ({ p: [a.lon, a.lat], pos: surLaRoute(trace, [a.lon, a.lat], km).index + 0.5, arret: true }))
  let tous = [...fixes, ...ajoutes].sort((a, b) => a.pos - b.pos)
  while (tous.length > 30) {
    const i = tous.findIndex((x, j) => j > 0 && j < tous.length - 1 && !x.arret)
    if (i < 0) break
    tous = tous.filter((_, j) => j !== i)
  }
  return tous.slice(0, 30).map((x) => x.p)
}

/** Kilomètres entre deux arrêts d'essence consécutifs (et depuis le départ / jusqu'à l'arrivée). */
export function plusLongSansEssence(trace: Point[], arrets: ArretPlace[]): number {
  const total = longueur(trace) / 1000
  const kms = [0, ...arrets.filter((a) => a.categorie === 'essence').map((a) => a.km), total]
  let max = 0
  for (let i = 1; i < kms.length; i++) max = Math.max(max, kms[i] - kms[i - 1])
  return Math.round(max)
}

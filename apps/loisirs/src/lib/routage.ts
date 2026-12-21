// Calcul d'itinéraire avec des services GRATUITS et ouverts (détail, licences et limites : README.md).
//
// 1. BRouter (brouter.de, logiciel MIT, données OpenStreetMap) : profil « car-vario » réglable
//    (éviter autoroutes, péages, chemins non revêtus, contourner les villes, vitesse visée).
// 2. Secours : serveur de démonstration OSRM (router.project-osrm.org, BSD-2), voiture, sans autoroute.
//
// Les deux sont des serveurs publics gérés par des bénévoles : pas de clé, pas de quota écrit, mais un usage
// raisonnable est attendu (une requête à la fois, pas d'usage massif). L'appli n'envoie une requête que
// lorsqu'on clique sur « Générer », jamais en continu.
import { denivele, sinuosite, type Point } from './geo'

export type Reglages = {
  eviterAutoroutes: boolean
  eviterPeages: boolean
  eviterNonRevetu: boolean
  contournerVilles: boolean
  /** « tranquille » = vitesse visée 70 km/h : favorise les petites routes ; « rapide » = 100 km/h. */
  style: 'tranquille' | 'equilibre' | 'rapide'
}

export const REGLAGES_DEFAUT: Reglages = {
  eviterAutoroutes: true,
  eviterPeages: true,
  eviterNonRevetu: true,
  contournerVilles: true,
  style: 'tranquille',
}

export type Itineraire = {
  trace: Point[]
  distance_m: number
  duree_s: number
  denivele_m: number
  sinuosite: number
  source: 'brouter' | 'osrm'
}

const VITESSE: Record<Reglages['style'], number> = { tranquille: 70, equilibre: 90, rapide: 110 }

export const SERVEURS = {
  brouter: 'https://brouter.de/brouter',
  osrm: 'https://router.project-osrm.org/route/v1/driving',
}

type Fetch = typeof fetch

function coords(points: [number, number][]) {
  if (points.length < 2) throw new Error('Il faut au moins un départ et une arrivée.')
  if (points.length > 30) throw new Error('30 points de passage au maximum.')
  return points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`)
}

export function urlBrouter(points: [number, number][], r: Reglages, variante = 0): string {
  const q = new URLSearchParams({
    lonlats: coords(points).join('|'),
    profile: 'car-vario',
    alternativeidx: String(variante),
    format: 'geojson',
  })
  q.set('profile:avoid_motorways', r.eviterAutoroutes ? '1' : '0')
  q.set('profile:avoid_toll', r.eviterPeages ? '1' : '0')
  q.set('profile:avoid_unpaved', r.eviterNonRevetu ? '1' : '0')
  q.set('profile:consider_town', r.contournerVilles ? '1' : '0')
  q.set('profile:vmax', String(VITESSE[r.style]))
  return `${SERVEURS.brouter}?${q.toString()}`
}

export function urlOsrm(points: [number, number][], r: Reglages): string {
  const exclure = [r.eviterAutoroutes && 'motorway', r.eviterPeages && 'toll'].filter(Boolean).join(',')
  const q = new URLSearchParams({ overview: 'full', geometries: 'geojson' })
  if (exclure) q.set('exclude', exclure)
  return `${SERVEURS.osrm}/${coords(points).join(';')}?${q.toString()}`
}

async function obtenir(url: string, f: Fetch, signal?: AbortSignal): Promise<unknown> {
  const rep = await f(url, { signal })
  const texte = await rep.text()
  if (!rep.ok) throw new Error(texte.slice(0, 200) || `Erreur ${rep.status}`)
  try {
    return JSON.parse(texte)
  } catch {
    throw new Error(texte.slice(0, 200))
  }
}

/** Réponse GeoJSON de BRouter → itinéraire. Les propriétés numériques y sont des chaînes. */
export function lireBrouter(json: unknown): Itineraire {
  const f = (json as { features?: { properties?: Record<string, unknown>; geometry?: { coordinates?: number[][] } }[] })?.features?.[0]
  const c = f?.geometry?.coordinates
  if (!c || c.length < 2) throw new Error('BRouter n’a pas trouvé de route.')
  const trace = c.map((p) => (p.length > 2 && Number.isFinite(p[2]) ? [p[0], p[1], p[2]] : [p[0], p[1]]) as Point)
  const n = (k: string) => Number(f?.properties?.[k] ?? NaN)
  const d = n('track-length')
  return {
    trace,
    distance_m: Math.round(Number.isFinite(d) ? d : 0),
    duree_s: Math.round(n('total-time') || 0),
    denivele_m: Math.round(n('filtered ascend') || denivele(trace)),
    sinuosite: sinuosite(trace),
    source: 'brouter',
  }
}

export function lireOsrm(json: unknown): Itineraire {
  const j = json as { code?: string; message?: string; routes?: { distance: number; duration: number; geometry: { coordinates: number[][] } }[] }
  const r = j?.routes?.[0]
  if (j?.code !== 'Ok' || !r) throw new Error(j?.message || 'OSRM n’a pas trouvé de route.')
  const trace = r.geometry.coordinates.map((p) => [p[0], p[1]] as Point)
  return { trace, distance_m: Math.round(r.distance), duree_s: Math.round(r.duration), denivele_m: 0, sinuosite: sinuosite(trace), source: 'osrm' }
}

/** Calcule un itinéraire : BRouter, puis OSRM si BRouter ne répond pas. */
export async function calculer(points: [number, number][], r: Reglages, opts: { variante?: number; signal?: AbortSignal; f?: Fetch } = {}): Promise<Itineraire> {
  const f = opts.f ?? fetch
  try {
    return lireBrouter(await obtenir(urlBrouter(points, r, opts.variante ?? 0), f, opts.signal))
  } catch (e) {
    if (opts.signal?.aborted) throw e
    if ((opts.variante ?? 0) > 0) throw e // les variantes n'existent que chez BRouter
    try {
      return lireOsrm(await obtenir(urlOsrm(points, r), f, opts.signal))
    } catch (e2) {
      throw new Error(`Aucun service de routage n’a répondu (${(e as Error).message} / ${(e2 as Error).message}).`)
    }
  }
}

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/**
 * Trajet A → B : demande jusqu'à 3 variantes à BRouter et les classe de la plus sinueuse à la moins sinueuse.
 * Une seconde entre deux requêtes, par politesse envers le serveur public.
 */
export async function variantesTrajet(points: [number, number][], r: Reglages, opts: { signal?: AbortSignal; f?: Fetch; attente?: number } = {}): Promise<Itineraire[]> {
  const res: Itineraire[] = []
  for (let v = 0; v < 3; v++) {
    try {
      const it = await calculer(points, r, { ...opts, variante: v })
      if (!res.some((x) => Math.abs(x.distance_m - it.distance_m) < 200)) res.push(it)
      if (it.source === 'osrm') break
    } catch (e) {
      if (v === 0) throw e
      break
    }
    if (v < 2) await pause(opts.attente ?? 1000)
  }
  return res.sort((a, b) => b.sinuosite - a.sinuosite)
}

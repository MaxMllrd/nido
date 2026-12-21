// Étapes de boucle dans des villages calmes, loin des villes denses.
//
// Avant, les étapes d'une boucle étaient posées au compas : elles tombaient n'importe où (en pleine ville,
// au fond d'une impasse), et la route devait y passer. Maintenant on demande à Overpass (OpenStreetMap,
// gratuit) les villages et hameaux de la zone, ainsi que les villes, bourgs et quartiers, puis on remplace
// chaque point du compas par le village le plus proche qui soit loin de toute zone dense.
// Exemple : autour de Paris, la Seine-Saint-Denis ne compte que des « town » et « suburb », jamais retenus.
import { destination, distance, type Point } from './geo'

export type Lieu = { lon: number; lat: number; nom: string; genre: 'village' | 'hamlet' | 'city' | 'town' | 'suburb' }

/** Poids et rayon d'influence (m) de chaque type de lieu dense. */
const DENSE: Record<string, [number, number]> = { city: [3, 10000], town: [1, 4000], suburb: [0.5, 3000] }

/** Indice de densité urbaine autour d'un point : 0 = campagne, ≥ 1 = périphérie de ville. */
export function densite(p: Point, lieux: Lieu[]): number {
  let s = 0
  for (const l of lieux) {
    const w = DENSE[l.genre]
    if (!w) continue
    const d = distance(p, [l.lon, l.lat])
    if (d < w[1]) s += w[0] * (1 - d / w[1])
  }
  return s
}

export const SEUIL_DENSITE = 0.8

/**
 * Remplace chaque point idéal par le village le plus intéressant à moins de `rayonRecherche` mètres :
 * proche du point idéal et peu dense. Si aucun ne convient, garde le point idéal s'il est lui-même
 * calme, sinon le retire (mieux vaut une étape de moins qu'un détour en ville).
 */
export function choisirEtapes(ideaux: [number, number][], lieux: Lieu[], rayonRecherche: number): { points: [number, number][]; noms: string[] } {
  const villages = lieux.filter((l) => l.genre === 'village' || l.genre === 'hamlet')
  const pris = new Set<Lieu>()
  const points: [number, number][] = []
  const noms: string[] = []
  for (const p of ideaux) {
    let meilleur: Lieu | null = null
    let cout = Infinity
    for (const v of villages) {
      if (pris.has(v)) continue
      const d = distance(p, [v.lon, v.lat])
      if (d > rayonRecherche) continue
      const dens = densite([v.lon, v.lat], lieux)
      if (dens >= SEUIL_DENSITE) continue
      const c = d / rayonRecherche + 1.5 * dens
      if (c < cout) { cout = c; meilleur = v }
    }
    if (meilleur) {
      pris.add(meilleur)
      points.push([meilleur.lon, meilleur.lat])
      noms.push(meilleur.nom)
    } else if (densite(p, lieux) < SEUIL_DENSITE) {
      points.push(p)
      noms.push('Point de passage')
    }
  }
  return { points, noms }
}

/** Requête Overpass : lieux habités (nœuds place=…) dans un carré autour du centre. */
export function requeteLieux(centre: Point, rayon: number): string {
  const n = destination(centre, 0, rayon)[1]
  const s = destination(centre, 180, rayon)[1]
  const e = destination(centre, 90, rayon)[0]
  const o = destination(centre, 270, rayon)[0]
  return `[out:json][timeout:25];node["place"~"^(village|hamlet|city|town|suburb)$"](${s.toFixed(4)},${o.toFixed(4)},${n.toFixed(4)},${e.toFixed(4)});out qt;`
}

export function lireLieux(json: unknown): Lieu[] {
  const el = (json as { elements?: { lon?: number; lat?: number; tags?: Record<string, string> }[] })?.elements ?? []
  return el
    .filter((e) => Number.isFinite(e.lon) && Number.isFinite(e.lat) && e.tags?.place)
    .map((e) => ({ lon: e.lon!, lat: e.lat!, nom: e.tags!.name ?? e.tags!.place!, genre: e.tags!.place as Lieu['genre'] }))
}

const cache = new Map<string, Lieu[]>()

/**
 * Lieux autour d'un point (gardés en mémoire pendant la session). Overpass est parfois saturé :
 * deux essais, puis on renvoie une liste vide et l'appli reprend les points au compas.
 */
export async function lieuxAutour(centre: Point, rayon: number, opts: { f?: typeof fetch; signal?: AbortSignal; attente?: number } = {}): Promise<Lieu[]> {
  const cle = `${centre[0].toFixed(2)},${centre[1].toFixed(2)},${Math.round(rayon / 5000)}`
  const deja = cache.get(cle)
  if (deja) return deja
  const f = opts.f ?? fetch
  for (let essai = 0; essai < 2; essai++) {
    try {
      const rep = await f('https://overpass-api.de/api/interpreter', {
        method: 'POST', body: new URLSearchParams({ data: requeteLieux(centre, rayon) }), signal: opts.signal,
      })
      if (rep.ok) {
        const lieux = lireLieux(await rep.json())
        cache.set(cle, lieux)
        return lieux
      }
    } catch (e) {
      if (opts.signal?.aborted) throw e
    }
    await new Promise((ok) => setTimeout(ok, opts.attente ?? 2000))
  }
  return []
}

// Lieux OpenStreetMap via l'API Overpass (overpass.ts : overpass-api.de puis un serveur de secours, gratuits, sans clé ; usage raisonnable :
// ~10 000 requêtes / jour et 1 Go / jour par adresse IP selon la page officielle). Données ODbL.
import { boite, simplifier, type Point } from './geo'
import { overpass } from './overpass'

export type Categorie = {
  id: string
  nom: string
  emoji: string
  filtres: string[] // sélecteurs Overpass, ex. ["tourism"="viewpoint"]
}

/** Utiles pendant une balade moto. */
export const CATEGORIES_BALADE: Categorie[] = [
  { id: 'essence', nom: 'Essence', emoji: '⛽', filtres: ['["amenity"="fuel"]'] },
  { id: 'resto', nom: 'Restos', emoji: '🍽️', filtres: ['["amenity"~"^(restaurant|fast_food)$"]["name"]'] },
  { id: 'cafe', nom: 'Cafés', emoji: '☕', filtres: ['["amenity"~"^(cafe|bar|pub)$"]["name"]'] },
  { id: 'panorama', nom: 'Points de vue', emoji: '🏔️', filtres: ['["tourism"="viewpoint"]'] },
  { id: 'col', nom: 'Cols', emoji: '⛰️', filtres: ['["mountain_pass"="yes"]["name"]'] },
]

/** Découverte de loisirs autour d'un point. */
export const CATEGORIES_LOISIRS: Categorie[] = [
  { id: 'visite', nom: 'À visiter', emoji: '🏰', filtres: ['["tourism"~"^(attraction|museum|gallery)$"]["name"]', '["historic"~"^(castle|monument|ruins)$"]["name"]'] },
  { id: 'nature', nom: 'Nature', emoji: '🌳', filtres: ['["leisure"~"^(park|nature_reserve)$"]["name"]', '["natural"~"^(waterfall|peak|cave_entrance)$"]["name"]'] },
  { id: 'sport', nom: 'Sport et activités', emoji: '🧗', filtres: ['["leisure"~"^(sports_centre|climbing|swimming_pool|water_park|ice_rink|bowling_alley|miniature_golf|escape_game|trampoline_park)$"]["name"]', '["sport"="karting"]["name"]'] },
  { id: 'baignade', nom: 'Baignade', emoji: '🏖️', filtres: ['["leisure"="beach_resort"]["name"]', '["natural"="beach"]["name"]'] },
  { id: 'culture', nom: 'Culture et sorties', emoji: '🎭', filtres: ['["amenity"~"^(theatre|cinema|arts_centre)$"]["name"]'] },
  { id: 'panorama', nom: 'Points de vue', emoji: '🏔️', filtres: ['["tourism"="viewpoint"]'] },
]

export type LieuOsm = { id: string; nom: string; categorie: string; lon: number; lat: number; tags: Record<string, string> }

export function requeteAutour(cats: Categorie[], lon: number, lat: number, rayon: number): string {
  const r = Math.round(Math.min(50000, Math.max(500, rayon)))
  const corps = cats.flatMap((c) => c.filtres.map((f) => `nwr${f}(around:${r},${lat.toFixed(5)},${lon.toFixed(5)});`)).join('')
  return `[out:json][timeout:25];(${corps});out center 300;`
}

/** Le long d'un tracé : on interroge autour de ~40 points du tracé simplifié (rayon en mètres). */
export function requeteLeLong(cats: Categorie[], trace: Point[], rayon = 800): string {
  let s = simplifier(trace, 300)
  if (s.length > 40) s = s.filter((_, i) => i % Math.ceil(s.length / 40) === 0)
  const poly = s.map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(',')
  const [[s1, w], [n, e]] = boite(trace)
  const corps = cats.flatMap((c) => c.filtres.map((f) => `nwr${f}(around:${Math.round(rayon)},${poly});`)).join('')
  return `[out:json][timeout:30][bbox:${(s1 - 0.05).toFixed(4)},${(w - 0.05).toFixed(4)},${(n + 0.05).toFixed(4)},${(e + 0.05).toFixed(4)}];(${corps});out center 300;`
}

export function categorieDe(tags: Record<string, string>, cats: Categorie[]): string {
  for (const c of cats) {
    for (const f of c.filtres) {
      const conds = [...f.matchAll(/\["([^"]+)"(?:(=|~)"([^"]+)")?\]/g)]
      if (conds.every(([, k, op, v]) => (op === '=' ? tags[k] === v : op === '~' ? new RegExp(v).test(tags[k] ?? '') : k in tags))) return c.id
    }
  }
  return cats[0]?.id ?? ''
}

/** Nom affiché quand le lieu n'en a pas dans OpenStreetMap. */
const NOMS_SANS_NOM: Record<string, string> = { essence: 'Station-service', panorama: 'Point de vue' }

export async function interroger(requete: string, cats: Categorie[], f: typeof fetch = fetch, signal?: AbortSignal): Promise<LieuOsm[]> {
  const json = (await overpass(requete, f, signal)) as { elements: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }
  return json.elements.flatMap((el) => {
    const lat = el.lat ?? el.center?.lat
    const lon = el.lon ?? el.center?.lon
    if (lat === undefined || lon === undefined) return []
    const tags = el.tags ?? {}
    const categorie = categorieDe(tags, cats)
    const nom = tags.name ?? tags.brand ?? NOMS_SANS_NOM[categorie] ?? cats.find((c) => c.id === categorie)?.nom.replace(/s$/, '') ?? 'Lieu'
    return [{ id: `${el.type}/${el.id}`, nom, categorie, lon, lat, tags }]
  })
}

/** Lien vers la fiche OpenStreetMap du lieu (horaires, site web… quand ils sont renseignés). */
export const lienOsm = (id: string) => `https://www.openstreetmap.org/${id}`

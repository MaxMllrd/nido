// Trouver son magasin (OpenStreetMap, gratuit et sans clé) et ouvrir un produit sur le site de son enseigne.
// Aucune enseigne ne publie ses stocks ni ses plans de rayons pour une appli comme Nido : le prix et la disponibilité
// se lisent donc sur son site, et l'emplacement est celui qu'on note soi-même (voir le README).
import type { Magasin } from './memoire'
import { ORDRE_RAYONS } from './catalogue'

type Enseigne = { id: string; nom: string; re: RegExp; recherche?: (q: string) => string }
const q = encodeURIComponent

// Adresses de recherche connues ; pour les autres enseignes on passe par une recherche web avec le nom du magasin.
export const ENSEIGNES: Enseigne[] = [
  { id: 'carrefour', nom: 'Carrefour', re: /carrefour/i, recherche: (p) => `https://www.carrefour.fr/s?q=${q(p)}` },
  { id: 'auchan', nom: 'Auchan', re: /auchan/i, recherche: (p) => `https://www.auchan.fr/recherche?text=${q(p)}` },
  { id: 'intermarche', nom: 'Intermarché', re: /intermarch/i, recherche: (p) => `https://www.intermarche.com/recherche/${q(p)}` },
  { id: 'lidl', nom: 'Lidl', re: /\blidl\b/i, recherche: (p) => `https://www.lidl.fr/q/search?q=${q(p)}` },
]

export const enseigneDe = (nom: string) => ENSEIGNES.find((e) => e.re.test(nom))

export function lienProduit(m: Magasin, produit: string): { url: string; site: string; direct: boolean } {
  const e = ENSEIGNES.find((x) => x.id === m.enseigne)
  if (e?.recherche) return { url: e.recherche(produit), site: e.nom, direct: true }
  return { url: `https://www.google.com/search?q=${q(`${produit} ${m.nom}`)}`, site: m.nom, direct: false }
}

export const nouveauMagasin = (nom: string, adresse = '', id: string = crypto.randomUUID()): Magasin => ({
  id, nom: nom.trim().slice(0, 80), adresse: adresse.slice(0, 160), enseigne: enseigneDe(nom)?.id ?? '', rayons: [...ORDRE_RAYONS], places: {},
})

export type Point = { lat: number; lon: number }
export type Trouve = { magasin: Magasin; km: number }

export function maPosition(): Promise<Point> {
  return new Promise((ok, ko) => {
    if (!navigator.geolocation) return ko(new Error('Ce navigateur ne donne pas la position. Tape ta ville.'))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => ko(new Error('Position refusée ou indisponible. Tape ta ville.')),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    )
  })
}

/** Ville ou adresse → position (Nominatim : une recherche à la validation seulement, jamais pendant la frappe). */
export async function situer(texte: string, f: typeof fetch = fetch): Promise<Point> {
  const p = new URLSearchParams({ q: texte.trim(), format: 'jsonv2', limit: '1', countrycodes: 'fr,be,ch,lu', 'accept-language': 'fr' })
  const r = await f(`https://nominatim.openstreetmap.org/search?${p}`)
  if (!r.ok) throw new Error(`Recherche de ville indisponible (${r.status}).`)
  const [x] = (await r.json()) as { lat: string; lon: string }[]
  if (!x) throw new Error('Ville introuvable. Essaie avec le code postal.')
  return { lat: Number(x.lat), lon: Number(x.lon) }
}

const rad = (d: number) => (d * Math.PI) / 180
export function distanceKm(a: Point, b: Point): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

type Element = { type: string; id: number; lat?: number; lon?: number; center?: Point; tags?: Record<string, string> }

export function lireMagasins(elements: Element[], ici: Point): Trouve[] {
  return elements
    .flatMap((e) => {
      const t = e.tags ?? {}
      const p = e.center ?? (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null)
      const nom = t.name || t.brand
      if (!p || !nom) return []
      const rue = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ')
      const m = nouveauMagasin(nom, [rue, t['addr:city']].filter(Boolean).join(', '), `osm-${e.type}-${e.id}`)
      if (!m.enseigne && t.brand) m.enseigne = enseigneDe(t.brand)?.id ?? ''
      return [{ magasin: m, km: distanceKm(ici, p) }]
    })
    .sort((a, b) => a.km - b.km)
    .slice(0, 25)
}

// Serveurs Overpass publics : souvent saturés aux heures de pointe, d'où plusieurs serveurs puis Nominatim.
const SERVEURS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

type Lieu = {
  osm_type?: string; osm_id?: number; lat: string; lon: string; name?: string
  address?: Record<string, string>; extratags?: Record<string, string> | null
}

/** Nominatim (le service qui trouve déjà la ville) : moins complet qu'Overpass, mais rarement saturé. */
export function lireLieux(lieux: Lieu[], ici: Point): Trouve[] {
  const vus = new Set<string>()
  return lieux
    .flatMap((l) => {
      const a = l.address ?? {}
      const nom = l.name || l.extratags?.brand
      const id = `osm-${l.osm_type ?? 'x'}-${l.osm_id ?? `${l.lat},${l.lon}`}`
      if (!nom || vus.has(id)) return []
      vus.add(id)
      const rue = [a.house_number, a.road].filter(Boolean).join(' ')
      const ville = a.city || a.town || a.village || a.municipality || ''
      const m = nouveauMagasin(nom, [rue, ville].filter(Boolean).join(', '), id)
      if (!m.enseigne && l.extratags?.brand) m.enseigne = enseigneDe(l.extratags.brand)?.id ?? ''
      return [{ magasin: m, km: distanceKm(ici, { lat: Number(l.lat), lon: Number(l.lon) }) }]
    })
    .sort((x, y) => x.km - y.km)
    .slice(0, 25)
}

async function parNominatim(ici: Point, f: typeof fetch): Promise<Trouve[]> {
  const d = 0.07 // environ 8 km autour : Nominatim rend 40 lieux au plus, une boîte plus grande perdrait les plus proches
  const boite = [ici.lon - d * 1.5, ici.lat + d, ici.lon + d * 1.5, ici.lat - d].map((x) => x.toFixed(4)).join(',')
  const trouves: Lieu[] = []
  for (const mot of ['supermarché', 'supérette']) {
    const p = new URLSearchParams({
      q: mot, format: 'jsonv2', limit: '40', viewbox: boite, bounded: '1',
      addressdetails: '1', extratags: '1', 'accept-language': 'fr',
    })
    const r = await f(`https://nominatim.openstreetmap.org/search?${p}`, { signal: AbortSignal.timeout(12_000) })
    if (r.ok) trouves.push(...((await r.json()) as Lieu[]))
    if (mot === 'supermarché') await new Promise((ok) => setTimeout(ok, 1100)) // une recherche par seconde au plus
  }
  return lireLieux(trouves, ici)
}

export async function magasinsAutour(ici: Point, f: typeof fetch = fetch): Promise<Trouve[]> {
  const autour = `(around:10000,${ici.lat.toFixed(4)},${ici.lon.toFixed(4)})`
  const requete = `[out:json][timeout:15];nwr${autour}[shop~"^(supermarket|convenience|frozen_food|wholesale)$"][name];out tags center 150;`
  // Les trois serveurs en même temps : le premier qui répond l'emporte (un seul est souvent debout aux heures de pointe).
  const essai = async (s: string) => {
    const r = await f(s, { method: 'POST', body: new URLSearchParams({ data: requete }), signal: AbortSignal.timeout(13_000) })
    if (!r.ok) throw new Error(String(r.status))
    const trouves = lireMagasins(((await r.json()) as { elements?: Element[] }).elements ?? [], ici)
    if (!trouves.length) throw new Error('vide')
    return trouves
  }
  try { return await Promise.any(SERVEURS.map(essai)) } catch { /* tous saturés ou injoignables : Nominatim */ }
  try {
    const trouves = await parNominatim(ici, f)
    if (trouves.length) return trouves
  } catch { /* on tombe sur le message ci-dessous */ }
  throw new Error('Aucun magasin trouvé pour le moment. Réessaie dans une minute, ou écris le nom de ton magasin.')
}

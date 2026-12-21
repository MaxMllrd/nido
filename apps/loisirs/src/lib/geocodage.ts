// Recherche d'adresse avec Nominatim (OpenStreetMap). Gratuit, sans clé, mais :
// 1 requête par seconde au plus, pas d'autocomplétion (recherche seulement quand on valide),
// attribution « © OpenStreetMap » obligatoire (affichée sur la carte). Résultats gardés en mémoire.
export type Lieu = { nom: string; lon: number; lat: number }

const cache = new Map<string, Lieu[]>()
let derniere = 0

export async function chercherLieu(q: string, f: typeof fetch = fetch): Promise<Lieu[]> {
  const cle = q.trim().toLowerCase()
  if (cle.length < 3) return []
  const deja = cache.get(cle)
  if (deja) return deja
  const attente = derniere + 1100 - Date.now()
  if (attente > 0) await new Promise((ok) => setTimeout(ok, attente))
  derniere = Date.now()
  const url = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: q.trim(), format: 'jsonv2', limit: '5', 'accept-language': 'fr' })}`
  const rep = await f(url)
  if (!rep.ok) throw new Error(`Recherche d'adresse indisponible (${rep.status}).`)
  const json = (await rep.json()) as { display_name: string; lon: string; lat: string }[]
  const res = json.map((r) => ({ nom: r.display_name, lon: Number(r.lon), lat: Number(r.lat) }))
    .filter((r) => Number.isFinite(r.lon) && Number.isFinite(r.lat))
  cache.set(cle, res)
  return res
}

/** Position de l'appareil (demande l'autorisation au navigateur). Rien n'est envoyé à un serveur. */
export function maPosition(): Promise<Lieu> {
  return new Promise((ok, ko) => {
    if (!navigator.geolocation) return ko(new Error('Ce navigateur ne donne pas la position.'))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ nom: 'Ma position', lon: Math.round(p.coords.longitude * 1e5) / 1e5, lat: Math.round(p.coords.latitude * 1e5) / 1e5 }),
      () => ko(new Error('Position refusée ou indisponible.')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  })
}

// Envoyer une balade vers une appli de navigation. Ce que chaque option permet vraiment :
//
// - GPX (le plus fidèle) : le tracé exact. OsmAnd (gratuit, Android et iPhone) sait suivre un tracé GPX
//   avec guidage vocal ; Calimoto, Kurviger, Scenic et les GPS moto Garmin / TomTom aussi.
// - Google Maps : lien « itinéraire » avec destination + étapes. Google n'accepte que 3 étapes par lien sur
//   téléphone (9 sur ordinateur) et recalcule sa route entre elles : on découpe donc la balade en parties
//   d'environ 40 km avec 3 points de guidage chacune, pour qu'il reste collé au tracé.
//   Doc : https://developers.google.com/maps/documentation/urls/get-started
// - Waze : une seule destination par lien, pas de tracé ni d'étapes (doc : developers.google.com/waze/api).
//   On propose donc des points tous les ~12 km à ouvrir l'un après l'autre ; entre deux, Waze choisit
//   sa propre route (sans autoroute ni péage, mode moto).
import { distance, type Point } from './geo'

/** Points régulièrement espacés le long du tracé (ni le départ ni l'arrivée), à `pas` mètres. */
export function pointsReguliers(trace: Point[], pas: number): { lon: number; lat: number; km: number }[] {
  const res: { lon: number; lat: number; km: number }[] = []
  if (trace.length < 2 || pas <= 0) return res
  let cumul = 0
  let prochain = pas
  for (let i = 1; i < trace.length; i++) {
    const d = distance(trace[i - 1], trace[i])
    while (d > 0 && cumul + d >= prochain) {
      const t = (prochain - cumul) / d
      const a = trace[i - 1], b = trace[i]
      res.push({ lon: a[0] + t * (b[0] - a[0]), lat: a[1] + t * (b[1] - a[1]), km: Math.round(prochain / 1000) })
      prochain += pas
    }
    cumul += d
  }
  // Pas de point collé à l'arrivée (moins d'un demi-pas) : l'arrivée est la destination finale.
  while (res.length && cumul - res[res.length - 1].km * 1000 < pas / 2) res.pop()
  return res
}

const ll = (p: { lon: number; lat: number }) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`

export type Partie = { titre: string; url: string }

/** Liens Google Maps, partie par partie (3 points de guidage + une destination par partie). */
export function liensGoogleMaps(trace: Point[], longueurPartie = 40000): Partie[] {
  if (trace.length < 2) return []
  const fin = trace[trace.length - 1]
  const guides = [...pointsReguliers(trace, longueurPartie / 4), { lon: fin[0], lat: fin[1], km: 0 }]
  const parties: Partie[] = []
  for (let i = 0; i < guides.length; i += 4) {
    const morceau = guides.slice(i, i + 4)
    const dest = morceau[morceau.length - 1]
    const etapes = morceau.slice(0, -1)
    const q = new URLSearchParams({ api: '1', destination: ll(dest), travelmode: 'driving', dir_action: 'navigate', avoid: 'highways,tolls' })
    if (etapes.length) q.set('waypoints', etapes.map(ll).join('|'))
    parties.push({ titre: '', url: `https://www.google.com/maps/dir/?${q.toString()}` })
  }
  const n = parties.length
  parties.forEach((p, i) => { p.titre = n === 1 ? 'Toute la balade' : `Partie ${i + 1} sur ${n}` })
  return parties
}

/** Lien Waze vers un seul point (Waze ne prend pas d'étapes). */
export function lienWaze(p: { lon: number; lat: number }): string {
  const q = new URLSearchParams({ ll: ll(p), navigate: 'yes', avoid_freeways: 't', avoid_tolls: 't', vehicle_type: 'motorcycle' })
  return `https://waze.com/ul?${q.toString()}`
}

/** Points Waze tous les ~12 km, plus l'arrivée. */
export function pointsWaze(trace: Point[], pas = 12000): { titre: string; url: string }[] {
  if (trace.length < 2) return []
  const fin = trace[trace.length - 1]
  const boucle = distance(trace[0], fin) < 300
  return [
    ...pointsReguliers(trace, pas).map((p) => ({ titre: `km ${p.km}`, url: lienWaze(p) })),
    { titre: boucle ? 'Retour' : 'Arrivée', url: lienWaze({ lon: fin[0], lat: fin[1] }) },
  ]
}

/** Points de route pour le GPX (balise rte) : un tous les 5 km, pour que les GPS qui recalculent restent sur le tracé. */
export function pointsRoute(trace: Point[], pas = 5000, max = 60): [number, number][] {
  if (trace.length < 2) return []
  const p = pointsReguliers(trace, pas)
  const garde = p.length > max - 2 ? p.filter((_, i) => i % Math.ceil(p.length / (max - 2)) === 0) : p
  const a = trace[0], b = trace[trace.length - 1]
  return [[a[0], a[1]], ...garde.map((x) => [x.lon, x.lat] as [number, number]), [b[0], b[1]]]
}

// Calculs géographiques purs (sans réseau) : distances, simplification d'un tracé,
// mesure des virages, points d'une boucle. Testés dans geo.test.ts.

/** [longitude, latitude] ou [longitude, latitude, altitude] — même ordre que GeoJSON. */
export type Point = [number, number] | [number, number, number]

const R = 6371008.8 // rayon moyen de la Terre (m)
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Distance à vol d'oiseau en mètres. */
export function distance(a: Point, b: Point): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function longueur(trace: Point[]): number {
  let d = 0
  for (let i = 1; i < trace.length; i++) d += distance(trace[i - 1], trace[i])
  return d
}

/** Cap de a vers b, en degrés (0 = nord, 90 = est). */
export function cap(a: Point, b: Point): number {
  const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]))
  const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]))
  return (deg(Math.atan2(y, x)) + 360) % 360
}

/** Point atteint en partant de p, vers le cap donné, sur d mètres. */
export function destination(p: Point, capDeg: number, d: number): [number, number] {
  const δ = d / R
  const θ = rad(capDeg)
  const φ1 = rad(p[1])
  const λ1 = rad(p[0])
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ))
  const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2))
  return [arrondi(((deg(λ2) + 540) % 360) - 180), arrondi(deg(φ2))]
}

const arrondi = (x: number) => Math.round(x * 1e6) / 1e6

/** Écart d'angle entre deux caps, de 0 à 180°. */
export function ecartAngle(a: number, b: number): number {
  const d = Math.abs(a - b) % 360
  return d > 180 ? 360 - d : d
}

/**
 * Simplifie un tracé (Douglas-Peucker) : garde la forme à `tolerance` mètres près.
 * Sert à alléger ce qu'on enregistre et à mesurer les virages sans le bruit des petits points.
 */
export function simplifier<T extends Point>(trace: T[], tolerance = 8): T[] {
  if (trace.length <= 2) return trace.slice()
  // Projection locale en mètres (suffisante à l'échelle d'une balade).
  const lat0 = rad(trace[0][1])
  const xy = trace.map((p) => [rad(p[0]) * R * Math.cos(lat0), rad(p[1]) * R] as const)
  const garder = new Uint8Array(trace.length)
  garder[0] = garder[trace.length - 1] = 1
  const pile: [number, number][] = [[0, trace.length - 1]]
  const t2 = tolerance * tolerance
  while (pile.length) {
    const [a, b] = pile.pop()!
    const [ax, ay] = xy[a]
    const [bx, by] = xy[b]
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    let max = -1
    let idx = -1
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i]
      let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0
      t = Math.max(0, Math.min(1, t))
      const ex = ax + t * dx - px
      const ey = ay + t * dy - py
      const d2 = ex * ex + ey * ey
      if (d2 > max) { max = d2; idx = i }
    }
    if (max > t2 && idx > 0) {
      garder[idx] = 1
      pile.push([a, idx], [idx, b])
    }
  }
  return trace.filter((_, i) => garder[i])
}

/**
 * Sinuosité : degrés de virage par kilomètre. On simplifie d'abord le tracé (15 m) pour ignorer le bruit,
 * et on ne compte pas les demi-tours (> 150°), qui viennent des points de passage et non de la route.
 * Repères : ~20 = grands axes droits, ~60 = routes de campagne, > 120 = routes de montagne.
 */
export function sinuosite(trace: Point[]): number {
  const s = simplifier(trace, 15)
  const km = longueur(s) / 1000
  if (km < 0.5) return 0
  let total = 0
  let precedent: number | null = null
  for (let i = 1; i < s.length; i++) {
    if (distance(s[i - 1], s[i]) < 10) continue
    const c = cap(s[i - 1], s[i])
    if (precedent !== null) {
      const e = ecartAngle(precedent, c)
      if (e <= 150) total += e
    }
    precedent = c
  }
  return Math.round((total / km) * 10) / 10
}

/** Note de 1 à 5 pour l'affichage (« virages : ★★★★☆ »). */
export function noteVirages(sin: number): number {
  if (sin >= 140) return 5
  if (sin >= 95) return 4
  if (sin >= 60) return 3
  if (sin >= 35) return 2
  return 1
}

/** Dénivelé positif cumulé, lissé (on ignore les oscillations de moins de `seuil` mètres). */
export function denivele(trace: Point[], seuil = 5): number {
  let total = 0
  let ref: number | null = null
  for (const p of trace) {
    const z = p[2]
    if (z === undefined || !Number.isFinite(z)) continue
    if (ref === null) { ref = z; continue }
    if (z - ref >= seuil) { total += z - ref; ref = z }
    else if (ref - z >= seuil) ref = z
  }
  return Math.round(total)
}

/**
 * Points de passage d'une boucle d'environ `km` kilomètres de route, partant et revenant à `depart`.
 * Les points sont posés sur un cercle qui passe par le départ, décalé vers `capDeg`.
 * La route réelle est plus longue que le polygone (détours) : on vise un facteur ~1,3,
 * puis l'appli recalibre si la première proposition est trop courte ou trop longue.
 */
export function pointsBoucle(depart: Point, km: number, capDeg: number, nb = 4, facteurRoute = 1.3): [number, number][] {
  const perimetre = (km * 1000) / facteurRoute
  // Polygone régulier de nb+1 sommets (départ compris) inscrit dans le cercle.
  const n = nb + 1
  const rayon = perimetre / (2 * n * Math.sin(Math.PI / n))
  const centre = destination(depart, capDeg, rayon)
  const capRetour = (capDeg + 180) % 360 // du centre vers le départ
  const pts: [number, number][] = []
  for (let i = 1; i <= nb; i++) pts.push(destination(centre, (capRetour + (360 * i) / n) % 360, rayon))
  return pts
}

/** Petit générateur pseudo-aléatoire reproductible (même graine = même boucle). */
export function aleatoire(graine: number): () => number {
  let s = graine >>> 0 || 1
  return () => {
    s ^= s << 13; s >>>= 0
    s ^= s >>> 17
    s ^= s << 5; s >>>= 0
    return s / 4294967296
  }
}

export function boite(trace: Point[]): [[number, number], [number, number]] {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity
  for (const p of trace) {
    if (p[0] < minLon) minLon = p[0]
    if (p[0] > maxLon) maxLon = p[0]
    if (p[1] < minLat) minLat = p[1]
    if (p[1] > maxLat) maxLat = p[1]
  }
  return [[minLat, minLon], [maxLat, maxLon]]
}

export function formatDistance(m: number): string {
  return m >= 10000 ? `${Math.round(m / 1000)} km` : `${(m / 1000).toFixed(1).replace('.', ',')} km`
}

export function formatDuree(s: number): string {
  const min = Math.round(s / 60)
  const h = Math.floor(min / 60)
  return h ? `${h} h ${String(min % 60).padStart(2, '0')}` : `${min} min`
}

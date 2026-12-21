// Génère des boucles moto : départ = arrivée, longueur choisie, direction choisie ou au hasard.
// Les étapes sont des villages calmes (villages.ts) et la route suit le profil « balade moto » (profilMoto.ts).
import { aleatoire, longueur, pointsBoucle, sinuosite, type Point } from './geo'
import { calculer, messageIle, noteBalade, sectionIsolee, type Itineraire, type Reglages } from './routage'
import { choisirEtapes, lieuxAutour, type Lieu } from './villages'

export type Direction = 'hasard' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO'
const CAPS: Record<Exclude<Direction, 'hasard'>, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SO: 225, O: 270, NO: 315 }

/** `etapes` : noms des villages traversés, dans l'ordre (sert à l'affichage et à l'envoi vers Waze). */
export type Proposition = Itineraire & { points: [number, number][]; cap: number; etapes?: string[] }

const NB_ETAPES = 4

/** Caps des propositions : autour de la direction choisie (±35°), ou répartis au hasard. */
export function capsPropositions(direction: Direction, nb: number, graine: number): number[] {
  const rnd = aleatoire(graine)
  if (direction === 'hasard') {
    const base = rnd() * 360
    return Array.from({ length: nb }, (_, i) => Math.round((base + (360 * i) / nb + (rnd() - 0.5) * 40 + 360) % 360))
  }
  const c = CAPS[direction]
  const ecarts = [0, -35, 35, -60, 60]
  return Array.from({ length: nb }, (_, i) => Math.round((c + ecarts[i % ecarts.length] + (rnd() - 0.5) * 10 + 360) % 360))
}

/** Rayon (m) du cercle sur lequel pointsBoucle pose les étapes. */
export function rayonBoucle(km: number, facteur: number, nb = NB_ETAPES): number {
  const n = nb + 1
  return (km * 1000) / facteur / (2 * n * Math.sin(Math.PI / n))
}

/** Distance (m) d'un point au segment [a, b], en projection locale. */
function distanceSegment(p: Point, a: Point, b: Point): number {
  const k = Math.cos((p[1] * Math.PI) / 180) * 111320
  const ax = (a[0] - p[0]) * k, ay = (a[1] - p[1]) * 111320
  const bx = (b[0] - p[0]) * k, by = (b[1] - p[1]) * 111320
  const dx = bx - ax, dy = by - ay
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
  return Math.hypot(ax + t * dx, ay + t * dy)
}

/**
 * Retire les allers-retours : quand la route va chercher une étape au fond d'un village (impasse, tour
 * de la place) et revient par le même chemin, le tracé revient à son point d'entrée après avoir refait
 * le même chemin en sens inverse. On saute cette portion si elle fait moins de `max` mètres.
 * Les lacets ne sont pas touchés : deux virages en épingle sont proches, mais le retour ne refait pas
 * le chemin de l'aller (il faut au moins 70 % de l'aller à moins de 8 m du retour).
 */
export function couperAllersRetours(trace: Point[], max = 5000, tol = 20): Point[] {
  const n = trace.length
  const cumul: number[] = [0]
  for (let i = 1; i < n; i++) cumul.push(cumul[i - 1] + longueur([trace[i - 1], trace[i]]))
  const proche = (a: Point, b: Point) => longueur([a, b]) < tol

  // L'aller est-il refait au retour ? On échantillonne l'aller tous les ~25 m et on mesure la part
  // qui est à moins de 8 m du retour (les deux sens d'une même route ; des lacets sont bien plus écartés).
  const refait = (i: number, k: number) => {
    const milieu = (cumul[i] + cumul[k]) / 2
    let m = i
    while (cumul[m] < milieu) m++
    let couvert = 0, total = 0
    for (let a = i; a < m; a++) {
      const lg = cumul[a + 1] - cumul[a]
      const nb = Math.max(1, Math.ceil(lg / 25))
      for (let s = 0; s < nb; s++) {
        const t = (s + 0.5) / nb
        const p: Point = [trace[a][0] + t * (trace[a + 1][0] - trace[a][0]), trace[a][1] + t * (trace[a + 1][1] - trace[a][1])]
        let dmin = Infinity
        for (let b = m - 1; b < k && dmin >= 8; b++) dmin = Math.min(dmin, distanceSegment(p, trace[b], trace[b + 1]))
        total += lg / nb
        if (dmin < 8) couvert += lg / nb
      }
    }
    return total > 0 && couvert >= 0.7 * total
  }

  const res: Point[] = []
  for (let i = 0; i < n; i++) {
    res.push(trace[i])
    let saut = i
    for (let k = i + 2; k < n && cumul[k] - cumul[i] <= max; k++) {
      if (cumul[k] - cumul[i] > 3 * tol && proche(trace[i], trace[k]) && refait(i, k)) saut = k
    }
    // Point d'avant proche du point d'après : on est au milieu d'un aller-retour plus long que `max`
    // (sinon on l'aurait sauté plus tôt), c'est un vrai bout de balade : on le garde.
    if (saut > i && i > 0 && saut + 1 < n && proche(trace[i - 1], trace[saut + 1])) saut = i
    i = saut
  }
  return res
}

/** Applique couperAllersRetours à une proposition et met distance, durée et virages à jour. */
function sansAllersRetours(p: Proposition): Proposition {
  const trace = couperAllersRetours(p.trace)
  if (trace.length === p.trace.length) return p
  const k = longueur(trace) / Math.max(1, longueur(p.trace))
  return { ...p, trace, distance_m: Math.round(p.distance_m * k), duree_s: Math.round(p.duree_s * k), sinuosite: sinuosite(trace) }
}

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

type Opts = { nb?: number; graine?: number; signal?: AbortSignal; f?: typeof fetch; attente?: number; progres?: (fait: number, total: number) => void }

/** Une boucle : étapes choisies dans les villages, et si l'une tombe sur une route isolée, on la retire. */
async function uneBoucle(depart: Point, km: number, cap: number, facteur: number, lieux: Lieu[], reglages: Reglages, opts: Opts): Promise<Proposition> {
  const d: [number, number] = [depart[0], depart[1]]
  const ideaux = pointsBoucle(depart, km, cap, NB_ETAPES, facteur)
  let { points, noms } = lieux.length
    ? choisirEtapes(ideaux, lieux, 0.35 * rayonBoucle(km, facteur))
    : { points: ideaux, noms: ideaux.map(() => 'Point de passage') }
  if (points.length < 2) { points = ideaux; noms = ideaux.map(() => 'Point de passage') }
  for (;;) {
    const pts = [d, ...points, d]
    try {
      const it = await calculer(pts, reglages, opts)
      return sansAllersRetours({ ...it, points: pts, cap, etapes: noms })
    } catch (e) {
      const s = sectionIsolee((e as Error).message)
      // Section s = du point s au point s + 1 ; dans pts, les étapes vont de 1 à points.length.
      if (s === null || s + 1 > points.length || points.length <= 2) throw messageIle(e, ['Le départ', ...noms, 'Le départ'])
      points = points.filter((_, i) => i !== s)
      noms = noms.filter((_, i) => i !== s)
    }
  }
}

/**
 * Calcule `nb` boucles d'environ `km` km. Si une boucle sort à plus de 20 % de la longueur voulue,
 * on recalibre une fois (le rapport route / vol d'oiseau dépend beaucoup du relief et du réseau).
 * Requêtes l'une après l'autre, une seconde d'écart : 1 requête Overpass + au plus 2 × nb requêtes BRouter.
 * Les propositions sont classées par note « balade » (petites routes, virages, peu de ville).
 */
export async function genererBoucles(depart: Point, km: number, direction: Direction, reglages: Reglages, opts: Opts = {}): Promise<Proposition[]> {
  const nb = opts.nb ?? 3
  const caps = capsPropositions(direction, nb, opts.graine ?? Date.now())
  const res: Proposition[] = []
  let facteur = 1.3
  const erreurs: string[] = []
  opts.progres?.(0, caps.length)
  const lieux = await lieuxAutour(depart, Math.min(90000, 2.4 * rayonBoucle(km, 1)), opts)
  for (let i = 0; i < caps.length; i++) {
    opts.progres?.(i, caps.length)
    try {
      let it = await uneBoucle(depart, km, caps[i], facteur, lieux, reglages, opts)
      const ecart = it.distance_m / (km * 1000)
      if (ecart < 0.8 || ecart > 1.2) {
        facteur = Math.min(3, Math.max(0.8, facteur * ecart)) // servira aussi aux boucles suivantes
        await pause(opts.attente ?? 1000)
        const it2 = await uneBoucle(depart, km, caps[i], facteur, lieux, reglages, opts)
        if (Math.abs(it2.distance_m - km * 1000) < Math.abs(it.distance_m - km * 1000)) it = it2
      }
      res.push(it)
    } catch (e) {
      if (opts.signal?.aborted) throw e
      erreurs.push((e as Error).message)
    }
    if (i < caps.length - 1) await pause(opts.attente ?? 1000)
  }
  opts.progres?.(caps.length, caps.length)
  if (!res.length) throw new Error(erreurs[0] ?? 'Aucune boucle trouvée.')
  return res.sort((a, b) => noteBalade(b) - noteBalade(a))
}

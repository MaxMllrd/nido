// Génère des boucles moto : départ = arrivée, longueur choisie, direction choisie ou au hasard.
import { aleatoire, pointsBoucle, type Point } from './geo'
import { calculer, type Itineraire, type Reglages } from './routage'

export type Direction = 'hasard' | 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SO' | 'O' | 'NO'
const CAPS: Record<Exclude<Direction, 'hasard'>, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SO: 225, O: 270, NO: 315 }

export type Proposition = Itineraire & { points: [number, number][]; cap: number }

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

const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/**
 * Calcule `nb` boucles d'environ `km` km. Si une boucle sort à plus de 20 % de la longueur voulue,
 * on recalibre une fois (le rapport route / vol d'oiseau dépend beaucoup du relief et du réseau).
 * Requêtes l'une après l'autre, une seconde d'écart : au plus 2 × nb requêtes.
 */
export async function genererBoucles(
  depart: Point, km: number, direction: Direction, reglages: Reglages,
  opts: { nb?: number; graine?: number; signal?: AbortSignal; f?: typeof fetch; attente?: number; progres?: (fait: number, total: number) => void } = {},
): Promise<Proposition[]> {
  const nb = opts.nb ?? 3
  const caps = capsPropositions(direction, nb, opts.graine ?? Date.now())
  const res: Proposition[] = []
  let facteur = 1.3
  const erreurs: string[] = []
  for (let i = 0; i < caps.length; i++) {
    opts.progres?.(i, caps.length)
    const depart2: [number, number] = [depart[0], depart[1]]
    try {
      let pts = [depart2, ...pointsBoucle(depart, km, caps[i], 4, facteur), depart2]
      let it = await calculer(pts, reglages, opts)
      const ecart = it.distance_m / (km * 1000)
      if (ecart < 0.8 || ecart > 1.2) {
        facteur = Math.min(3, Math.max(0.8, facteur * ecart)) // servira aussi aux boucles suivantes
        await pause(opts.attente ?? 1000)
        pts = [depart2, ...pointsBoucle(depart, km, caps[i], 4, facteur), depart2]
        const it2 = await calculer(pts, reglages, opts)
        if (Math.abs(it2.distance_m - km * 1000) < Math.abs(it.distance_m - km * 1000)) it = it2
      }
      res.push({ ...it, points: pts, cap: caps[i] })
    } catch (e) {
      if (opts.signal?.aborted) throw e
      erreurs.push((e as Error).message)
    }
    if (i < caps.length - 1) await pause(opts.attente ?? 1000)
  }
  opts.progres?.(caps.length, caps.length)
  if (!res.length) throw new Error(erreurs[0] ?? 'Aucune boucle trouvée.')
  return res.sort((a, b) => b.sinuosite - a.sinuosite)
}

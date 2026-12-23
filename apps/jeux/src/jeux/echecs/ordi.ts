import { attaquee, cle, de, enEchec, jouer, legaux, promo, pseudo, vers, type Coup, type Position } from './moteur'

/** Adversaire : recherche alpha-bêta. Aucun service extérieur, tout tourne sur l'appareil. */
export type Force = { nom: string; note: string; profondeur: number; ms: number; hasard: number; bevue: number }
export const FORCES: Force[] = [
  { nom: 'Oisillon', note: 'pour apprendre', profondeur: 1, ms: 300, hasard: 90, bevue: 0.3 },
  { nom: 'Moineau', note: 'facile', profondeur: 2, ms: 600, hasard: 45, bevue: 0.08 },
  { nom: 'Corbeau', note: 'moyen', profondeur: 3, ms: 1200, hasard: 12, bevue: 0 },
  { nom: 'Hibou', note: 'difficile', profondeur: 20, ms: 2000, hasard: 0, bevue: 0 },
]

const VALEUR = [0, 100, 320, 330, 500, 900, 0]
/* Bonus de placement vus par les blancs, case a8 en premier (tables « simplified evaluation », domaine public). */
const PLACE: number[][] = [
  [],
  [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
]
const ROI_FINALE = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]

/** Valeur de la position pour le camp au trait, en centièmes de pion. */
export function evaluer(p: Position): number {
  let s = 0
  let pieces = 0
  for (let i = 0; i < 64; i++) { const x = Math.abs(p.b[i]); if (x > 1 && x < 6) pieces += VALEUR[x] }
  const finale = pieces <= 2600
  for (let i = 0; i < 64; i++) {
    const x = p.b[i]
    if (!x) continue
    const k = Math.abs(x)
    const table = k === 6 && finale ? ROI_FINALE : PLACE[k]
    s += x > 0 ? VALEUR[k] + table[i] : -(VALEUR[k] + table[i ^ 56])
  }
  // En finale, le camp qui domine pousse le roi adverse vers le bord et rapproche le sien.
  if (finale && Math.abs(s) > 300) {
    const w = p.b.indexOf(6)
    const n = p.b.indexOf(-6)
    const perdant = s > 0 ? n : w
    const bord = Math.max(Math.abs((perdant & 7) - 3.5), Math.abs((perdant >> 3) - 3.5))
    const ecart = Math.abs((w & 7) - (n & 7)) + Math.abs((w >> 3) - (n >> 3))
    s += (s > 0 ? 1 : -1) * (bord * 14 + (14 - ecart) * 5)
  }
  return p.t === 0 ? s : -s
}

const MAT = 100_000
class Stop extends Error {}

const interet = (p: Position, c: Coup) => {
  const pris = Math.abs(p.b[vers(c)])
  return (pris ? 10 * VALEUR[pris] - VALEUR[Math.abs(p.b[de(c)])] / 10 + 1000 : 0) + (promo(c) ? VALEUR[promo(c)] : 0)
}
const ranger = (p: Position, l: Coup[], premier?: Coup) =>
  l.map((c) => ({ c, v: c === premier ? 1e9 : interet(p, c) })).sort((a, b) => b.v - a.v).map((x) => x.c)

/** Meilleur coup trouvé. `vues` : positions déjà rencontrées dans la partie (pour éviter ou chercher la répétition). */
export function chercher(p: Position, force: Force, vues: string[] = [], hasard: () => number = Math.random): Coup | null {
  const racine = legaux(p)
  if (!racine.length) return null
  if (force.bevue && hasard() < force.bevue) return racine[Math.floor(hasard() * racine.length)]
  const limite = Date.now() + force.ms
  const table = new Map<string, Coup>()
  let noeuds = 0
  const heure = () => { if ((++noeuds & 511) === 0 && Date.now() > limite) throw new Stop() }

  const calme = (q: Position, a: number, b: number, prof: number): number => {
    heure()
    const v = evaluer(q)
    if (v >= b || prof <= -8) return v
    let haut = Math.max(a, v)
    for (const c of ranger(q, pseudo(q, true))) {
      const s = jouer(q, c)
      if (enEchec(s, q.t)) continue
      const w = -calme(s, -b, -haut, prof - 1)
      if (w > haut) haut = w
      if (haut >= b) break
    }
    return haut
  }
  const arbre = (q: Position, prof: number, a: number, b: number, ply: number): number => {
    heure()
    if (q.d >= 100) return 0
    const echec = attaquee(q.b, q.b.indexOf(q.t === 0 ? 6 : -6), q.t === 0 ? 1 : 0)
    if (prof <= 0 && !(echec && ply < 12)) return calme(q, a, b, 0)
    const k = prof >= 2 ? q.b.join() + q.t + q.r + q.e : ''
    let haut = -Infinity
    let mieux: Coup | undefined
    for (const c of ranger(q, pseudo(q), k ? table.get(k) : undefined)) {
      const s = jouer(q, c)
      if (enEchec(s, q.t)) continue
      const w = -arbre(s, prof - 1, -b, -Math.max(a, haut), ply + 1)
      if (w > haut) { haut = w; mieux = c }
      if (haut >= b) break
    }
    if (haut === -Infinity) return echec ? -MAT + ply : 0
    if (k && mieux !== undefined) table.set(k, mieux)
    return haut
  }

  let ordre = ranger(p, racine)
  let choix = ordre[0]
  const deja = (s: Position) => vues.includes(cle(s))
  for (let prof = 1; prof <= force.profondeur; prof++) {
    const notes: { c: Coup; v: number }[] = []
    let haut = -Infinity
    try {
      for (const c of ordre) {
        const s = jouer(p, c)
        // Avec du hasard, il faut la note exacte de chaque coup : pas de coupure à la racine.
        const v = deja(s) ? 0 : -arbre(s, prof - 1, -Infinity, force.hasard ? Infinity : -haut, 1)
        notes.push({ c, v: v + (force.hasard ? (hasard() * 2 - 1) * force.hasard : 0) })
        haut = Math.max(haut, v)
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e
    }
    if (!notes.length) break
    // Recherche interrompue : le meilleur coup de l'étage précédent est passé en premier, donc le résultat reste sûr.
    choix = notes.reduce((m, x) => (x.v > m.v ? x : m)).c
    if (notes.length < ordre.length) break
    ordre = [choix, ...ordre.filter((c) => c !== choix)]
    if (Math.abs(haut) > MAT - 100 || racine.length === 1) break
  }
  return choix
}

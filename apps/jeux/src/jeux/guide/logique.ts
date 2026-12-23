import { alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'

/** Rôle 0 : marche dans le noir. Rôle 1 : voit la carte, guide et peut faire apparaître une flèche. */
export type Etat = {
  l: number; murs: string // une lettre par case : # mur, . sol
  pos: number; depart: number; sortie: number
  cles: number[]; prises: number[]
  pieges: number[]
  /** Trajet aller-retour du garde ; sa place se déduit du temps. */
  garde: number[]
  coeurs: number; limite: number
  /** Dernier choc, pour l'animation. */
  aie: { t: number; quoi: 'piege' | 'garde' } | null
  fleche: { d: number; t: number } | null
  bouge: number
}
export type Action = { type: 'aller'; d: 0 | 1 | 2 | 3 } | { type: 'fleche'; d: 0 | 1 | 2 | 3 }

export const PAS_GARDE = 800
const PLANS = [
  { l: 9, cles: 1, pieges: 5, garde: false, limite: 180 },
  { l: 11, cles: 2, pieges: 9, garde: false, limite: 240 },
  { l: 11, cles: 2, pieges: 8, garde: true, limite: 240 },
  { l: 13, cles: 3, pieges: 14, garde: true, limite: 300 },
  { l: 15, cles: 3, pieges: 16, garde: true, limite: 360 },
  { l: 15, cles: 4, pieges: 18, garde: true, limite: 360 },
]
const DELTA = (l: number) => [-l, 1, l, -1]

export const placeGarde = (g: number[], t: number) => {
  if (!g.length) return -1
  const tour = Math.max(1, 2 * (g.length - 1))
  const k = Math.floor(t / PAS_GARDE) % tour
  return g[k < g.length ? k : tour - k]
}

/** Le garde ne peut pas bloquer la partie : on cherche un chemin en comptant ses allées et venues. */
export function faisable(s: Etat): boolean {
  const tour = s.garde.length ? 2 * (s.garde.length - 1) : 1
  const plein = (1 << s.cles.length) - 1
  // Tableaux préparés d'avance : sur les grandes cartes, la recherche passe par des dizaines de milliers de cases.
  const ferme = Uint8Array.from(s.murs, (m, i) => (m === '#' || s.pieges.includes(i) ? 1 : 0))
  const cle = Uint8Array.from(s.murs, (_, i) => (s.cles.includes(i) ? 1 << s.cles.indexOf(i) : 0))
  const garde = Array.from({ length: tour }, (_, f) => placeGarde(s.garde, f * PAS_GARDE))
  const pas = [0, ...DELTA(s.l)]
  const num = (c: number, k: number, f: number) => (c * (plein + 1) + k) * tour + f
  const vus = new Uint8Array(s.murs.length * (plein + 1) * tour)
  vus[num(s.depart, 0, 0)] = 1
  const file = [s.depart, 0, 0]
  for (let i = 0; i < file.length; i += 3) {
    const c = file[i]
    const k = file[i + 1]
    const f = file[i + 2]
    if (c === s.sortie && k === plein) return true
    const g = (f + 1) % tour
    for (const d of pas) {
      const v = c + d
      if (ferme[v] || v === garde[f] || v === garde[g]) continue
      const n = num(v, k | cle[v], g)
      if (!vus[n]) { vus[n] = 1; file.push(v, k | cle[v], g) }
    }
  }
  return false
}

/** Sans compter le garde : les pièges ne doivent enfermer ni une clé ni la sortie. */
function accessible(s: Etat): boolean {
  const vus = new Set([s.depart])
  for (const c of vus) for (const d of DELTA(s.l)) if (s.murs[c + d] !== '#' && !s.pieges.includes(c + d)) vus.add(c + d)
  return [s.sortie, ...s.cles].every((c) => vus.has(c))
}

export function creer(niveau: number, graine: number): Etat {
  const a = alea(graine)
  const p = PLANS[niveau]
  const { l } = p
  const D = DELTA(l)
  for (;;) {
    const c = Array(l * l).fill('#') as string[]
    const debut = l + 1
    c[debut] = '.'
    const pile = [debut]
    while (pile.length) {
      const k = pile[pile.length - 1]
      const d = a.melange(D).find((d) => {
        const v = k + 2 * d
        const x = v % l
        return v > 0 && v < l * l && x > 0 && x < l - 1 && c[v] === '#' && (Math.abs(d) > 1 || Math.floor(v / l) === Math.floor(k / l))
      })
      if (d === undefined) { pile.pop(); continue }
      c[k + d] = c[k + 2 * d] = '.'
      pile.push(k + 2 * d)
    }
    // Quelques murs en moins : plusieurs chemins, donc de vrais choix à expliquer.
    for (let i = 0; i < l * 1.6; i++) {
      const k = a.entier(l * l)
      const x = k % l
      const y = Math.floor(k / l)
      if (x > 0 && y > 0 && x < l - 1 && y < l - 1 && (x + y) % 2) c[k] = '.'
    }
    const murs = c.join('')
    const libres = a.melange(c.flatMap((v, i) => (v === '.' && i !== debut ? [i] : [])))
    const loin = (i: number) => Math.abs((i % l) - 1) + Math.abs(Math.floor(i / l) - 1)
    const sortie = libres.reduce((m, i) => (loin(i) > loin(m) ? i : m))
    const reste = libres.filter((i) => i !== sortie)
    const cles = reste.filter((i) => loin(i) > 3).slice(0, p.cles)
    const garde: number[] = []
    if (p.garde) {
      const k = reste.find((i) => loin(i) > 5 && i !== sortie && D.some((d) => [1, 2, 3].every((n) => murs[i + n * d] === '.')))
      const d = k === undefined ? undefined : D.find((d) => [1, 2, 3].every((n) => murs[k + n * d] === '.'))
      if (k === undefined || d === undefined) continue
      for (let n = 0; n < 5 && murs[k + n * d] === '.'; n++) garde.push(k + n * d)
      if (garde.includes(sortie)) continue
    }
    const s: Etat = { l, murs, pos: debut, depart: debut, sortie, cles, prises: [], pieges: [], garde, coeurs: 3, limite: p.limite * 1000, aie: null, fleche: null, bouge: 0 }
    // Un piège n'est posé que s'il laisse un chemin : bien plus rapide que de jeter toute la carte.
    for (const i of reste) {
      if (s.pieges.length === p.pieges) break
      if (cles.includes(i) || garde.includes(i) || loin(i) <= 1) continue
      s.pieges.push(i)
      if (!accessible(s)) s.pieges.pop()
    }
    if (s.pieges.length === p.pieges && faisable(s)) return s
  }
}

const touche = (s: Etat, quoi: 'piege' | 'garde', t: number): Etat => ({ ...s, pos: s.depart, coeurs: s.coeurs - 1, aie: { t, quoi } })

export function agir(s: Etat, a: Action, role: Role, t: number): Etat {
  if (![0, 1, 2, 3].includes(a.d)) return s
  if (a.type === 'fleche') return role === 1 ? { ...s, fleche: { d: a.d, t } } : s
  if (a.type !== 'aller' || role !== 0 || t - s.bouge < 90) return s
  const v = s.pos + DELTA(s.l)[a.d]
  if (s.murs[v] !== '.') return s
  const n: Etat = { ...s, pos: v, bouge: t }
  if (s.pieges.includes(v)) return touche(n, 'piege', t)
  if (v === placeGarde(s.garde, t)) return touche(n, 'garde', t)
  return s.cles.includes(v) && !s.prises.includes(v) ? { ...n, prises: [...s.prises, v] } : n
}
export const tic = (s: Etat, t: number): Etat => (s.coeurs > 0 && s.pos === placeGarde(s.garde, t) ? touche(s, 'garde', t) : s)

export function bilan(s: Etat, t: number): Bilan | null {
  if (s.coeurs <= 0) return { gagne: false, etoiles: 0, score: s.prises.length * 10, texte: 'Plus de cœurs… On retente ?' }
  if (s.pos === s.sortie && s.prises.length === s.cles.length)
    return { gagne: true, etoiles: s.coeurs as 1 | 2 | 3, score: s.coeurs * 100 + Math.round(Math.max(0, s.limite - t) / 1000), texte: `Sorti du noir avec ${s.coeurs} cœur${s.coeurs > 1 ? 's' : ''} !` }
  if (t >= s.limite) return { gagne: false, etoiles: 0, score: s.prises.length * 10, texte: 'La lampe s’est éteinte : temps écoulé.' }
  return null
}

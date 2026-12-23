import type { Bilan, Role } from '../../noyau/types'
import { NIVEAUX } from './niveaux'

/**
 * Deux salles côte à côte. Le rôle 0 commande gauche/droite, le rôle 1 haut/bas, et les DEUX personnages bougent :
 * à droite, le second fait l'inverse. # mur · x trou · S sortie · 0 départ (un par salle).
 */
export type Salle = { l: number; c: string; depart: number }
export type Etat = { niveau: number; pos: [number, number]; coups: number; chutes: number; chute: number | null }
export type Action = { type: 'aller'; d: 0 | 1 | 2 | 3 } | { type: 'recommencer' }

export const lire = (plan: string[]): Salle => ({ l: plan[0].length, c: plan.join('').replace('0', '.'), depart: plan.join('').indexOf('0') })
export const PLANS = NIVEAUX.map((n) => ({ gauche: lire(n.gauche), droite: lire(n.droite), par: n.par }))

export function bouger(s: Salle, i: number, d: number): number {
  const x = i % s.l
  if ((d === 1 && x === s.l - 1) || (d === 3 && x === 0)) return i
  const v = i + [-s.l, 1, s.l, -1][d]
  return v < 0 || v >= s.c.length || s.c[v] === '#' ? i : v
}
export const MIROIR = [0, 3, 2, 1]

export const creer = (niveau: number): Etat => ({ niveau, pos: [PLANS[niveau].gauche.depart, PLANS[niveau].droite.depart], coups: 0, chutes: 0, chute: null })
export function agir(s: Etat, a: Action, role: Role, t: number): Etat {
  const p = PLANS[s.niveau]
  const debut: [number, number] = [p.gauche.depart, p.droite.depart]
  if (a.type === 'recommencer') return { ...s, pos: debut }
  // Chacun son axe : on ne s'en sort qu'à deux.
  if (![0, 1, 2, 3].includes(a.d) || (a.d % 2 === 1) !== (role === 0)) return s
  const pos: [number, number] = [bouger(p.gauche, s.pos[0], a.d), bouger(p.droite, s.pos[1], MIROIR[a.d])]
  if (pos[0] === s.pos[0] && pos[1] === s.pos[1]) return s
  if (p.gauche.c[pos[0]] === 'x' || p.droite.c[pos[1]] === 'x') return { ...s, pos: debut, coups: s.coups + 1, chutes: s.chutes + 1, chute: t }
  return { ...s, pos, coups: s.coups + 1 }
}
export function bilan(s: Etat): Bilan | null {
  const p = PLANS[s.niveau]
  if (p.gauche.c[s.pos[0]] !== 'S' || p.droite.c[s.pos[1]] !== 'S') return null
  const etoiles = s.chutes === 0 && s.coups <= p.par * 1.5 ? 3 : s.chutes <= 2 ? 2 : 1
  return { gagne: true, etoiles, score: Math.max(10, 200 - (s.coups - p.par) * 2 - s.chutes * 10), texte: `Réunis en ${s.coups} coups (le mieux : ${p.par}).` }
}
export function plusCourt(g: Salle, r: Salle): { n: number; chemin: number[] } | null {
  const debut = `${g.depart},${r.depart}`
  const pere = new Map<string, [string, number] | null>([[debut, null]])
  let front: [number, number][] = [[g.depart, r.depart]]
  for (let n = 0; front.length; n++) {
    const suite: typeof front = []
    for (const [i, j] of front) {
      if (g.c[i] === 'S' && r.c[j] === 'S') {
        const chemin: number[] = []
        for (let k = pere.get(`${i},${j}`); k; k = pere.get(k[0])) chemin.unshift(k[1])
        return { n, chemin }
      }
      for (let d = 0; d < 4; d++) {
        const a = bouger(g, i, d)
        const b = bouger(r, j, MIROIR[d])
        const k = `${a},${b}`
        if (g.c[a] === 'x' || r.c[b] === 'x' || pere.has(k)) continue
        pere.set(k, [`${i},${j}`, d])
        suite.push([a, b])
      }
    }
    front = suite
  }
  return null
}

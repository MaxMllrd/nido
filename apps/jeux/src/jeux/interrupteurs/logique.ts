import type { Bilan, Role } from '../../noyau/types'
import { NIVEAUX } from './niveaux'

/**
 * Vue de dessus. # mur · a b c plaques · A B C portes (ouvertes tant que la plaque de la même couleur est appuyée)
 * m : dalle où seul le rôle 0 (Miel) passe · n : seulement le rôle 1 (Prune) · 0 1 départs · S sorties.
 */
export type Etat = { niveau: number; pos: [number, number]; pas: number }
export type Action = { type: 'aller'; d: 0 | 1 | 2 | 3 } | { type: 'recommencer' }
export type Plan = { l: number; h: number; c: string; departs: [number, number]; par: number }

export function lire(n: { plan: string[]; par: number }): Plan {
  const l = n.plan[0].length
  const brut = n.plan.join('')
  return { l, h: n.plan.length, c: brut.replace(/[01]/g, '.'), departs: [brut.indexOf('0'), brut.indexOf('1')], par: n.par }
}
export const PLANS = NIVEAUX.map(lire)
export const appui = (p: Plan, pos: readonly number[]) => pos.map((i) => p.c[i]).filter((c) => 'abc'.includes(c)).join('')

export function peut(p: Plan, pos: readonly number[], role: Role, vers: number): boolean {
  const c = p.c[vers]
  if (c === undefined || c === '#') return false
  if (c === 'm') return role === 0
  if (c === 'n') return role === 1
  if ('ABC'.includes(c)) return appui(p, pos).includes(c.toLowerCase())
  return true
}
/** Case visée, ou -1 si le pas est impossible. */
export function voisin(p: Plan, i: number, d: number): number {
  const x = i % p.l
  if ((d === 1 && x === p.l - 1) || (d === 3 && x === 0)) return -1
  const v = i + [-p.l, 1, p.l, -1][d]
  return v >= 0 && v < p.c.length ? v : -1
}

export const creer = (niveau: number): Etat => ({ niveau, pos: PLANS[niveau].departs, pas: 0 })
export function agir(s: Etat, a: Action, role: Role): Etat {
  const p = PLANS[s.niveau]
  if (a.type === 'recommencer') return { ...s, pos: p.departs }
  const v = voisin(p, s.pos[role], a.d)
  if (v < 0 || !peut(p, s.pos, role, v)) return s
  return { ...s, pos: role === 0 ? [v, s.pos[1]] : [s.pos[0], v], pas: s.pas + 1 }
}
export function bilan(s: Etat): Bilan | null {
  const p = PLANS[s.niveau]
  if (!s.pos.every((i) => p.c[i] === 'S')) return null
  const etoiles = s.pas <= p.par * 1.25 ? 3 : s.pas <= p.par * 2 ? 2 : 1
  return { gagne: true, etoiles, score: Math.max(10, 200 - Math.max(0, s.pas - p.par)), texte: `Sortis en ${s.pas} pas (le mieux : ${p.par}).` }
}

/** Nombre de pas du plus court chemin à deux, ou null (outil de création et tests). */
export function plusCourt(p: Plan): number | null {
  const n = p.c.length
  const vus = new Uint8Array(n * n)
  const debut = p.departs[0] * n + p.departs[1]
  vus[debut] = 1
  let front = [debut]
  for (let k = 0; front.length; k++) {
    const suite: number[] = []
    for (const e of front) {
      const pos = [Math.floor(e / n), e % n]
      if (p.c[pos[0]] === 'S' && p.c[pos[1]] === 'S') return k
      for (const r of [0, 1] as const) for (let d = 0; d < 4; d++) {
        const v = voisin(p, pos[r], d)
        if (v < 0 || !peut(p, pos, r, v)) continue
        const f = r === 0 ? v * n + pos[1] : pos[0] * n + v
        if (!vus[f]) { vus[f] = 1; suite.push(f) }
      }
    }
    front = suite
  }
  return null
}

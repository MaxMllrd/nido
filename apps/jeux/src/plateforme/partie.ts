import type { Bilan, Role } from '../noyau/types'
import { lireNiveau, memePortail, type Niveau, type Point, type Portail, type Portails } from './moteur'

/** Ce que les deux appareils partagent pendant un niveau de plateforme (le reste se déduit des positions). */
export type Etat = {
  niveau: number
  portails: Portails
  pelotes: number[]
  morts: number
  /** Fil Rouge : augmente quand le duo repart du dernier point de reprise. */
  retours: number
  reprise: number // -1 = départ
  dedans: [boolean, boolean]
}
export type Action =
  | { type: 'mort' } | { type: 'pelote'; i: number } | { type: 'reprise'; i: number }
  | { type: 'portail'; p: Portail } | { type: 'sortie'; oui: boolean }

const deux = <T,>(l: [T, T], r: Role, v: T): [T, T] => (r === 0 ? [v, l[1]] : [l[0], v])

export function regles(niveaux: Niveau[], fil: boolean) {
  const mondes = niveaux.map(lireNiveau)
  return {
    creer: (niveau: number): Etat => ({ niveau, portails: [null, null], pelotes: [], morts: 0, retours: 0, reprise: -1, dedans: [false, false] }),
    agir(s: Etat, a: Action, role: Role): Etat {
      const m = mondes[s.niveau]
      switch (a.type) {
        case 'mort': return { ...s, morts: s.morts + 1, retours: fil ? s.retours + 1 : s.retours, dedans: fil ? [false, false] : deux(s.dedans, role, false) }
        case 'pelote': return m.pelotes[a.i] && !s.pelotes.includes(a.i) ? { ...s, pelotes: [...s.pelotes, a.i] } : s
        case 'reprise': return m.reprises[a.i] && a.i > s.reprise ? { ...s, reprise: a.i } : s
        case 'portail': {
          const p = a.p
          if (fil || !p || m.cases[p.y]?.[p.x] !== '=' || Math.abs(p.nx) + Math.abs(p.ny) !== 1) return s
          if (memePortail(p, s.portails[0]) || memePortail(p, s.portails[1])) return s
          return { ...s, portails: deux(s.portails, role, { x: p.x, y: p.y, nx: p.nx, ny: p.ny }) }
        }
        case 'sortie': return s.dedans[role] === a.oui ? s : { ...s, dedans: deux(s.dedans, role, a.oui) }
        default: return s
      }
    },
    bilan(s: Etat, t: number): Bilan | null {
      if (!s.dedans[0] || !s.dedans[1]) return null
      const sec = Math.round(t / 1000)
      if (fil) {
        const toutes = s.pelotes.length === mondes[s.niveau].pelotes.length
        const propre = s.morts <= 2
        return {
          gagne: true, etoiles: toutes && propre ? 3 : toutes || propre ? 2 : 1, score: Math.max(10, 300 - sec - s.morts * 10 + s.pelotes.length * 50),
          texte: `Arrivés ensemble, ${s.morts} chute${s.morts > 1 ? 's' : ''}, ${toutes ? 'pelote ramassée' : 'pelote oubliée'}.`,
        }
      }
      return { gagne: true, etoiles: sec <= 120 && s.morts <= 2 ? 3 : sec <= 300 ? 2 : 1, score: Math.max(10, 400 - sec - s.morts * 10), texte: `Sortis en ${Math.floor(sec / 60)} min ${sec % 60} s.` }
    },
  }
}

export function depart(niveau: Niveau, s: Etat, role: Role): Point {
  const m = lireNiveau(niveau)
  const r = m.reprises[s.reprise]
  return r ? { x: r.x + (role === 0 ? -0.35 : 0.35), y: r.y } : m.departs[role]
}

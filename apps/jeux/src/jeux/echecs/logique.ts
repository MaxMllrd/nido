import type { Bilan, Role } from '../../noyau/types'
import { cle, coup, de, depart, finDe, jouer, legaux, notation, peutMater, vers, type Coup, type Fin, type Position } from './moteur'

/** Partie d'échecs, seul ou à deux. Rôle 0 = blancs, rôle 1 = noirs. */
export type Etat = {
  p: Position
  coups: { c: Coup; n: string }[]
  /** Positions depuis le dernier coup irréversible, pour la triple répétition. */
  cles: string[]
  /** Temps restant de chacun en ms, ou null sans pendule. */
  reste: [number, number] | null
  /** Temps de jeu au dernier coup : la pendule du camp au trait tourne depuis. */
  depuis: number
  /** Qui propose la nulle. */
  nulle: Role | null
  fin: Fin | null
}
export type Action =
  | { type: 'jouer'; de: number; vers: number; promo?: number; n: number }
  | { type: 'abandonner' }
  | { type: 'nulle'; oui: boolean }

/** Minutes par personne ; 0 = sans pendule. */
export const CADENCES = [0, 10, 5]

export const creer = (niveau: number): Etat => {
  const p = depart()
  const ms = (CADENCES[niveau] ?? 0) * 60_000
  return { p, coups: [], cles: [cle(p)], reste: ms ? [ms, ms] : null, depuis: 0, nulle: null, fin: null }
}

/** Temps restant de ce camp à l'instant t. */
export const pendule = (s: Etat, qui: Role, t: number) =>
  s.reste ? Math.max(0, s.reste[qui] - (s.p.t === qui && !s.fin ? Math.max(0, t - s.depuis) : 0)) : null

const tombee = (s: Etat, t: number): Fin | null =>
  s.reste && pendule(s, s.p.t, t) === 0
    ? peutMater(s.p.b, s.p.t === 0 ? 1 : 0) ? { gagnant: s.p.t === 0 ? 1 : 0, raison: 'Temps écoulé' } : { gagnant: null, raison: 'Temps écoulé, mais plus assez de pièces pour mater' }
    : null

export function appliquer(s: Etat, c: Coup, t: number): Etat {
  const p = jouer(s.p, c)
  const cles = p.d === 0 ? [cle(p)] : [...s.cles, cle(p)]
  const reste: [number, number] | null = s.reste && [pendule(s, 0, t)!, pendule(s, 1, t)!]
  return { p, coups: [...s.coups, { c, n: notation(s.p, c) }], cles, reste, depuis: t, nulle: s.nulle === s.p.t ? s.nulle : null, fin: finDe(p, cles) }
}

export function agir(s: Etat, a: Action, role: Role, t: number): Etat {
  if (s.fin) return s
  if (a.type === 'abandonner') return { ...s, fin: { gagnant: role === 0 ? 1 : 0, raison: 'Abandon' } }
  if (a.type === 'nulle') {
    if (a.oui) return s.nulle === null ? { ...s, nulle: role } : s.nulle === role ? s : { ...s, fin: { gagnant: null, raison: 'Nulle d’un commun accord' } }
    return s.nulle === null ? s : { ...s, nulle: null }
  }
  // `n` = nombre de coups vus par celui qui joue : un message en retard ou en double est ignoré.
  if (a.type !== 'jouer' || s.p.t !== role || a.n !== s.coups.length || tombee(s, t)) return s
  const voulu = legaux(s.p).filter((c) => de(c) === a.de && vers(c) === a.vers)
  const c = voulu.length > 1 ? voulu.find((x) => x === coup(a.de, a.vers, a.promo ?? 5)) : voulu[0]
  return c === undefined ? s : appliquer(s, c, t)
}
export function tic(s: Etat, t: number): Etat {
  const fin = s.fin ? null : tombee(s, t)
  return fin ? { ...s, reste: [pendule(s, 0, t)!, pendule(s, 1, t)!], fin } : s
}
/** Un duel n'a pas d'étoiles. Score : 1 = les blancs gagnent, -1 = les noirs, 0 = nulle. */
export const bilan = (s: Etat): Bilan | null => s.fin && {
  gagne: s.fin.gagnant !== null, gagnant: s.fin.gagnant, etoiles: 0,
  score: s.fin.gagnant === null ? 0 : s.fin.gagnant === 0 ? 1 : -1,
  texte: `${s.fin.raison}, en ${Math.ceil(s.coups.length / 2)} coup${s.coups.length > 2 ? 's' : ''}.`,
}

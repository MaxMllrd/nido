import { alea } from '../../noyau/alea'
import { EXCUSE, TOUTES, estBout, trier, valeur, type Carte } from './cartes'
import {
  CARTES_CHIEN, CARTES_MAIN, appelables, cartesPoignee, compter, ecartValide, jouables, maitre, petitSec, taillePoignee,
  type Compte, type Nombre, type Pli, type Pose,
} from './regles'

/**
 * Déroulé d'une partie, en fonctions pures : la table applique `agir`, chaque joueur ne reçoit que `vuePour`.
 *   encheres → (appel, à cinq) → chien (retourné) → ecart (et chelem) → jeu → compte → donne suivante
 */
export type Phase = 'encheres' | 'passee' | 'appel' | 'chien' | 'ecart' | 'jeu' | 'compte' | 'fin'
export type Poignee = { j: number; taille: 1 | 2 | 3; cartes: Carte[] }
export type Etat = {
  n: Nombre
  /** Nombre de donnes prévues, 0 = sans fin. */
  total: number
  donne: number
  graine: number
  donneur: number
  phase: Phase
  /** À qui de jouer ; -1 : la table attend (chien retourné, pli à ramasser, comptes). */
  tour: number
  mains: Carte[][]
  chien: Carte[]
  /** null = n'a pas encore parlé. */
  encheres: (number | null)[]
  preneur: number | null
  contrat: number
  appelee: Carte | null
  partenaire: number | null
  /** Le partenaire est connu de tous (la carte appelée est tombée). */
  devoile: boolean
  ecart: Carte[]
  chelem: boolean
  poignees: Poignee[]
  plis: Pli[]
  /** Pli en cours ; complet, il reste sur la table jusqu'à `ramasser`. */
  pli: Pose[]
  scores: number[]
  comptes: (Compte & { preneur: number; partenaire: number | null; contrat: number; chelemAnnonce: boolean })[]
  /** Joueurs prêts pour la donne suivante. */
  prets: number[]
}
export type Action =
  | { type: 'encherir'; e: number }
  | { type: 'appeler'; c: Carte }
  | { type: 'ecarter'; cartes: Carte[]; chelem?: boolean }
  | { type: 'jouer'; c: Carte; poignee?: boolean }
  | { type: 'pret' }
/** Actions de la table elle-même, après un temps d'affichage. */
export type Passage = 'prendre-chien' | 'ramasser' | 'redonner' | 'suivante'

export const DUREES = [3, 5, 10, 0]
const suivant = (e: { n: number }, j: number) => (j + 1) % e.n

export function creer(n: Nombre, total: number, graine: number, donneur = graine % n): Etat {
  return donner({ n, total, graine, donneur, donne: 0, scores: Array(n).fill(0), comptes: [] })
}

function donner(s: Pick<Etat, 'n' | 'total' | 'graine' | 'donneur' | 'donne' | 'scores' | 'comptes'>): Etat {
  let graine = s.graine
  let mains: Carte[][], chien: Carte[]
  // Petit sec : la donne est annulée, on redistribue aussitôt.
  do {
    graine = (Math.imul(graine, 1103515245) + 12345) >>> 0
    const paquet = alea(graine).melange(TOUTES)
    const k = CARTES_MAIN[s.n]
    mains = Array.from({ length: s.n }, (_, j) => trier(paquet.slice(j * k, (j + 1) * k)))
    chien = trier(paquet.slice(s.n * k))
  } while (mains.some(petitSec) || chien.length !== CARTES_CHIEN[s.n])
  return {
    ...s, graine, donne: s.donne + 1, phase: 'encheres', tour: suivant(s, s.donneur), mains, chien,
    encheres: Array(s.n).fill(null), preneur: null, contrat: 0, appelee: null, partenaire: null, devoile: false, ecart: [], chelem: false,
    poignees: [], plis: [], pli: [], prets: [],
  }
}

/** Carte dont la couleur est interdite à l'entame du premier pli, à cinq. */
export const interditeA = (e: Pick<Etat, 'plis' | 'pli' | 'appelee'>) => (!e.plis.length && !e.pli.length ? e.appelee : null)

/** Applique l'action du joueur `j`. Rend le même objet si elle n'est pas permise. */
export function agir(e: Etat, a: Action, j: number): Etat {
  if (a.type === 'pret') return e.phase === 'compte' && !e.prets.includes(j) ? { ...e, prets: [...e.prets, j] } : e
  if (e.tour !== j) return e
  if (a.type === 'encherir' && e.phase === 'encheres') {
    if (!Number.isInteger(a.e) || a.e < 0 || a.e > 4 || (a.e > 0 && a.e <= e.contrat)) return e
    const encheres = e.encheres.map((x, i) => (i === j ? a.e : x))
    const s = { ...e, encheres, ...(a.e > 0 && { contrat: a.e, preneur: j }) }
    if (a.e < 4 && encheres.some((x) => x === null)) return { ...s, tour: suivant(e, j) }
    if (s.preneur === null) return { ...s, phase: 'passee', tour: -1 }
    if (e.n === 5) return { ...s, phase: 'appel', tour: s.preneur }
    return ouvrirChien(s)
  }
  if (a.type === 'appeler' && e.phase === 'appel') {
    if (!appelables(e.mains[j]).includes(a.c)) return e
    const p = e.mains.findIndex((m) => m.includes(a.c))
    return ouvrirChien({ ...e, appelee: a.c, partenaire: p < 0 || p === j ? null : p })
  }
  if (a.type === 'ecarter' && e.phase === 'ecart' && Array.isArray(a.cartes)) {
    const s = { ...e, chelem: a.chelem === true, phase: 'jeu' as const, tour: a.chelem === true ? j : suivant(e, e.donneur) }
    if (e.contrat > 2) return s
    if (!ecartValide(e.mains[j], a.cartes, e.chien.length, e.appelee)) return e
    return { ...s, ecart: [...a.cartes], mains: e.mains.map((m, i) => (i === j ? m.filter((c) => !a.cartes.includes(c)) : m)) }
  }
  if (a.type === 'jouer' && e.phase === 'jeu') {
    const main = e.mains[j]
    if (!main.includes(a.c) || !jouables(main, e.pli, interditeA(e)).includes(a.c)) return e
    const taille = a.poignee === true && !e.plis.length ? taillePoignee(main, e.n) : 0
    const pli = [...e.pli, { j, c: a.c }]
    return {
      ...e, pli, mains: e.mains.map((m, i) => (i === j ? m.filter((c) => c !== a.c) : m)), devoile: e.devoile || a.c === e.appelee,
      poignees: taille ? [...e.poignees, { j, taille, cartes: trier(cartesPoignee(main, e.n, taille)) }] : e.poignees,
      tour: pli.length === e.n ? -1 : suivant(e, j),
    }
  }
  return e
}

function ouvrirChien(e: Etat): Etat {
  // Garde sans et garde contre : personne ne voit le chien avant les comptes.
  return e.contrat > 2 ? { ...e, phase: 'ecart', tour: e.preneur! } : { ...e, phase: 'chien', tour: -1 }
}

const attaque = (e: Etat, j: number) => j === e.preneur || j === e.partenaire

/** Qui emporte le pli posé sur la table. */
export function gagnant(e: Etat): number {
  const x = e.pli.find((p) => p.c === EXCUSE)
  // L'Excuse gagne la dernière levée de celui dont le camp a fait toutes les autres (chelem).
  if (x && e.plis.length === CARTES_MAIN[e.n] - 1 && e.plis.every((p) => attaque(e, p.g) === attaque(e, x.j))) return x.j
  return maitre(e.pli).j
}

/** Ce que la table doit faire toute seule, et après combien de temps d'affichage. */
export function passage(e: Etat): { p: Passage; ms: number } | null {
  if (e.phase === 'chien') return { p: 'prendre-chien', ms: 6000 }
  if (e.phase === 'passee') return { p: 'redonner', ms: 2200 }
  if (e.phase === 'jeu' && e.pli.length === e.n) return { p: 'ramasser', ms: 1500 }
  return null
}

export function passer(e: Etat, p: Passage): Etat {
  if (p === 'prendre-chien' && e.phase === 'chien')
    return { ...e, phase: 'ecart', tour: e.preneur!, mains: e.mains.map((m, i) => (i === e.preneur ? trier([...m, ...e.chien]) : m)) }
  if (p === 'redonner' && e.phase === 'passee') return donner({ ...e, donneur: suivant(e, e.donneur), donne: e.donne - 1 })
  if (p === 'ramasser' && e.phase === 'jeu' && e.pli.length === e.n) {
    const g = gagnant(e)
    const plis = [...e.plis, { cartes: e.pli, g }]
    if (plis.length < CARTES_MAIN[e.n]) return { ...e, plis, pli: [], tour: g }
    const c = compter({ n: e.n, preneur: e.preneur!, partenaire: e.partenaire, contrat: e.contrat, plis, ecart: e.ecart, chien: e.chien, poignees: e.poignees, chelemAnnonce: e.chelem })
    return {
      ...e, plis, pli: [], tour: -1, phase: 'compte', prets: [], devoile: true, scores: e.scores.map((s, i) => s + c.gains[i]),
      comptes: [...e.comptes.slice(-49), { ...c, preneur: e.preneur!, partenaire: e.partenaire, contrat: e.contrat, chelemAnnonce: e.chelem }],
    }
  }
  if (p === 'suivante' && e.phase === 'compte')
    return e.total && e.donne >= e.total ? { ...e, phase: 'fin' } : donner({ ...e, donneur: suivant(e, e.donneur) })
  return e
}

export type Camp = 'attaque' | 'defense' | null
/** Camp d'un joueur, tel que `v.moi` peut le connaître. À cinq, le partenaire reste secret (null) jusqu'à ce que la carte appelée se montre. */
export function campDe(v: Vue, j: number): Camp {
  if (v.preneur === null || v.phase === 'encheres' || v.phase === 'passee' || v.phase === 'appel') return null
  if (j === v.preneur || j === v.partenaire) return 'attaque'
  const connu = v.n < 5 || v.devoile || v.partenaire !== null || v.chien.includes(v.appelee!) || (v.moi === v.preneur && v.main.includes(v.appelee!))
  return connu || j === v.moi ? 'defense' : null
}

/** Ce qu'un joueur a le droit de voir. Les ordinateurs jouent avec cette vue, eux aussi : ils ne trichent pas. */
/** Points visibles de chaque camp dans les plis déjà ramassés, en demi-points. Avant que le partenaire soit connu, « attaque » ne compte que le preneur. */
export type PointsCamps = { attaque: number; reste: number; bouts: number; /** Les camps sont-ils tous connus ? */ surs: boolean }
export function pointsCamps(v: Vue): PointsCamps {
  const attaque = (j: number) => j === v.preneur || j === v.partenaire
  const r = { attaque: 0, reste: 0, bouts: 0, surs: v.tailles.every((_, j) => campDe(v, j) !== null) }
  const donner = (a: boolean, demis: number) => { if (a) r.attaque += demis; else r.reste += demis }
  // Le preneur connaît son écart ; les autres le découvrent aux comptes.
  if (v.moi === v.preneur && v.contrat <= 2) for (const c of v.ecart) donner(true, valeur(c))
  for (const p of v.plis)
    for (const { j, c } of p.cartes) {
      const a = attaque(c === EXCUSE ? j : p.g) // l'Excuse reste à son camp, contre une petite carte
      donner(a, valeur(c))
      if (a && estBout(c)) r.bouts++
      if (c === EXCUSE && a !== attaque(p.g)) { donner(a, -1); donner(!a, 1) }
    }
  return r
}
export type Vue = Omit<Etat, 'mains' | 'graine'> & { moi: number; main: Carte[]; tailles: number[]; /** Cartes jouables, si c'est à moi. */ ok: Carte[] }
export function vuePour(e: Etat, moi: number): Vue {
  const { mains, graine: _g, ...s } = e
  const fini = e.phase === 'compte' || e.phase === 'fin'
  const chienVu = fini || ((e.contrat === 1 || e.contrat === 2) && e.phase !== 'encheres' && e.phase !== 'appel')
  return {
    ...s, moi, main: mains[moi], tailles: mains.map((m) => m.length),
    chien: chienVu ? e.chien : [],
    ecart: fini || moi === e.preneur ? e.ecart : e.ecart.filter((c) => c >= 56), // un atout écarté se montre
    partenaire: e.devoile || moi === e.partenaire ? e.partenaire : null,
    ok: e.phase === 'jeu' && e.tour === moi ? jouables(mains[moi], e.pli, interditeA(e)) : [],
  }
}

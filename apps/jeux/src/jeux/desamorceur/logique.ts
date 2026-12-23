import { alea, type Alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'

/** Rôle 0 : devant la bombe. Rôle 1 : le manuel. Tout le manuel est tiré au sort à chaque partie. */
export const COULEURS = ['rouge', 'bleu', 'jaune', 'vert', 'blanc'] as const
export type Couleur = (typeof COULEURS)[number]
export const SYMBOLES = ['☾', '★', '♣', '♞', '⚓', '☂', '✿', '⚡', '♜', '☯', '✈', '♫', '☀', '❄', '♥', '✂', '☎', '⚙', '♛', '☘'] as const
const MOTS = ['STOP', 'NID', 'BOUM', 'CALME', 'ŒUF'] as const

export type Condition =
  | { type: 'aucun'; c: Couleur } | { type: 'plusieurs'; c: Couleur } | { type: 'dernier'; c: Couleur }
  | { type: 'premier'; c: Couleur } | { type: 'pair' } | { type: 'nombre'; n: number }
export type RegleFil = { si: Condition | null; couper: number } // couper : 0 = premier, 1, 2…, -1 = dernier

export type Module =
  | { type: 'fils'; fils: Couleur[]; coupes: number[]; ok: boolean }
  | { type: 'symboles'; touches: string[]; faits: string[]; ok: boolean }
  | { type: 'code'; lampe: Couleur; lettre: string; ok: boolean }
  | { type: 'bouton'; couleur: Couleur; mot: string; ok: boolean }
  | { type: 'labyrinthe'; repere: string; pos: number; but: number; ok: boolean }

export type Manuel = {
  fils: RegleFil[]
  colonnes: string[][]
  codes: { lampes: Couleur[]; lettres: string[]; table: string[][] }
  boutons: { couleur: Couleur; chiffre: number }[]
  motInverse: string
  labyrinthes: { repere: string; murs: number[] }[]
}

export type Etat = { serie: string; modules: Module[]; manuel: Manuel; erreurs: number; max: number; limite: number; derniere: number | null }
export type Action =
  | { m: number; type: 'couper'; fil: number } | { m: number; type: 'touche'; s: string } | { m: number; type: 'code'; code: string }
  | { m: number; type: 'appuyer'; reste: number } | { m: number; type: 'bouger'; d: 0 | 1 | 2 | 3 }

export const LAB = 5
/** Murs d'une case : bit 0 haut, 1 droite, 2 bas, 3 gauche. */
export const VOISIN = [-LAB, 1, LAB, -1]

function labyrinthe(a: Alea): number[] {
  const murs = Array(LAB * LAB).fill(15) as number[]
  const vus = new Set([a.entier(murs.length)])
  const pile = [...vus]
  while (pile.length) {
    const c = pile[pile.length - 1]
    const d = a.melange([0, 1, 2, 3]).find((k) => voisin(c, k) >= 0 && !vus.has(voisin(c, k)))
    if (d === undefined) { pile.pop(); continue }
    const v = voisin(c, d)
    murs[c] &= ~(1 << d)
    murs[v] &= ~(1 << ((d + 2) % 4))
    vus.add(v)
    pile.push(v)
  }
  return murs
}
export function voisin(c: number, d: number): number {
  const x = c % LAB
  if ((d === 1 && x === LAB - 1) || (d === 3 && x === 0)) return -1
  const v = c + VOISIN[d]
  return v >= 0 && v < LAB * LAB ? v : -1
}

export function vraie(c: Condition | null, fils: Couleur[], serie: string): boolean {
  if (!c) return true
  const n = (k: Couleur) => fils.filter((f) => f === k).length
  switch (c.type) {
    case 'aucun': return n(c.c) === 0
    case 'plusieurs': return n(c.c) > 1
    case 'dernier': return fils[fils.length - 1] === c.c
    case 'premier': return fils[0] === c.c
    case 'pair': return +serie[serie.length - 1] % 2 === 0
    case 'nombre': return fils.length === c.n
  }
}
export function filACouper(m: Manuel, fils: Couleur[], serie: string): number {
  const r = m.fils.find((x) => vraie(x.si, fils, serie))!
  return r.couper < 0 ? fils.length - 1 : r.couper
}
export const colonneDe = (m: Manuel, touches: string[]) => m.colonnes.find((c) => touches.every((t) => c.includes(t)))!
/** Chiffre que le chronomètre doit montrer (n'importe où) pour appuyer sur le bouton. */
export const chiffreBouton = (m: Manuel, b: { couleur: Couleur; mot: string }) => {
  const n = m.boutons.find((x) => x.couleur === b.couleur)!.chiffre
  return b.mot === m.motInverse ? (n + 1) % 6 : n
}
export const chrono = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const PLANS: { modules: Module['type'][]; limite: number; max: number }[] = [
  { modules: ['fils', 'symboles', 'code'], limite: 240, max: 3 },
  { modules: ['fils', 'symboles', 'code', 'bouton'], limite: 240, max: 3 },
  { modules: ['fils', 'symboles', 'code', 'bouton', 'labyrinthe'], limite: 240, max: 3 },
  { modules: ['fils', 'symboles', 'labyrinthe', 'bouton', 'code', 'fils'], limite: 210, max: 2 },
  { modules: ['fils', 'code', 'labyrinthe', 'symboles', 'bouton', 'fils', 'code', 'symboles'], limite: 270, max: 2 },
  { modules: ['labyrinthe', 'fils', 'symboles', 'code', 'bouton', 'fils', 'labyrinthe', 'code'], limite: 240, max: 1 },
]

export function creer(niveau: number, graine: number): Etat {
  const a = alea(graine)
  const plan = PLANS[niveau]
  const c3 = a.melange(COULEURS)
  const sorte: Condition[] = a.melange<Condition>([
    { type: 'aucun', c: c3[0] }, { type: 'plusieurs', c: c3[1] }, { type: 'dernier', c: c3[2] },
    { type: 'premier', c: c3[3] }, { type: 'pair' }, { type: 'nombre', n: 3 + a.entier(3) },
  ])
  const symb = a.melange(SYMBOLES)
  // Quatre colonnes de six symboles qui se ressemblent : deux symboles communs d'une colonne à l'autre.
  const colonnes = [0, 1, 2, 3].map((i) => a.melange([0, 1, 2, 3, 4, 5].map((k) => symb[(i * 4 + k) % 16])))
  const lampes = a.melange(COULEURS).slice(0, 4)
  const lettres = a.melange(['A', 'E', 'K', 'M', 'R', 'T', 'X', 'Z']).slice(0, 4)
  const reperes = a.melange(['●', '■', '▲', '◆'])
  const manuel: Manuel = {
    fils: [...sorte.slice(0, 4).map((si) => ({ si, couper: a.choix([0, 1, 2, -1]) })), { si: null, couper: a.choix([0, 1, -1]) }],
    colonnes,
    codes: { lampes, lettres, table: lampes.map(() => lettres.map(() => String(100 + a.entier(900)))) },
    boutons: COULEURS.map((couleur) => ({ couleur, chiffre: a.entier(6) })),
    motInverse: a.choix(MOTS),
    labyrinthes: reperes.map((repere) => ({ repere, murs: labyrinthe(a) })),
  }
  const serie = a.choix(['NB', 'KX', 'LM', 'QZ']) + (10 + a.entier(90)) + '-' + (100 + a.entier(900))
  const modules = plan.modules.map((type): Module => {
    switch (type) {
      case 'fils': return { type, fils: Array.from({ length: 3 + a.entier(3) }, () => a.choix(COULEURS)), coupes: [], ok: false }
      case 'symboles': return { type, touches: a.melange(a.choix(colonnes)).slice(0, 4), faits: [], ok: false }
      case 'code': return { type, lampe: a.choix(lampes), lettre: a.choix(lettres), ok: false }
      case 'bouton': return { type, couleur: a.choix(COULEURS), mot: a.choix(MOTS), ok: false }
      case 'labyrinthe': {
        const coins = a.melange([0, LAB - 1, LAB * (LAB - 1), LAB * LAB - 1])
        return { type, repere: a.choix(reperes), pos: coins[0], but: coins[1], ok: false }
      }
    }
  })
  return { serie, modules, manuel, erreurs: 0, max: plan.max, limite: plan.limite * 1000, derniere: null }
}

export function agir(s: Etat, a: Action, role: Role, t: number): Etat {
  const m = s.modules[a.m]
  if (role !== 0 || !m || m.ok) return s
  const poser = (n: Module): Etat => ({ ...s, modules: s.modules.map((x, i) => (i === a.m ? n : x)) })
  const rate = (n: Module = m): Etat => ({ ...poser(n), erreurs: s.erreurs + 1, derniere: t })
  if (a.type === 'couper' && m.type === 'fils') {
    if (!(a.fil in m.fils) || m.coupes.includes(a.fil)) return s
    const n = { ...m, coupes: [...m.coupes, a.fil] }
    return a.fil === filACouper(s.manuel, m.fils, s.serie) ? poser({ ...n, ok: true }) : rate(n)
  }
  if (a.type === 'touche' && m.type === 'symboles') {
    if (!m.touches.includes(a.s) || m.faits.includes(a.s)) return s
    const ordre = colonneDe(s.manuel, m.touches).filter((x) => m.touches.includes(x))
    if (ordre[m.faits.length] !== a.s) return rate({ ...m, faits: [] })
    const faits = [...m.faits, a.s]
    return poser({ ...m, faits, ok: faits.length === ordre.length })
  }
  if (a.type === 'code' && m.type === 'code') {
    const { lampes, lettres, table } = s.manuel.codes
    return a.code === table[lampes.indexOf(m.lampe)][lettres.indexOf(m.lettre)] ? poser({ ...m, ok: true }) : rate()
  }
  if (a.type === 'appuyer' && m.type === 'bouton') {
    // Le chrono vu par la personne au moment du geste, si l'écart avec le nôtre est crédible (réseau).
    const vu = Math.abs(a.reste - (s.limite - t)) < 1500 ? a.reste : s.limite - t
    return chrono(vu).includes(String(chiffreBouton(s.manuel, m))) ? poser({ ...m, ok: true }) : rate()
  }
  if (a.type === 'bouger' && m.type === 'labyrinthe') {
    const v = voisin(m.pos, a.d)
    if (v < 0) return s
    const { murs } = s.manuel.labyrinthes.find((l) => l.repere === m.repere)!
    if (murs[m.pos] & (1 << a.d)) return rate()
    return poser({ ...m, pos: v, ok: v === m.but })
  }
  return s
}

export function bilan(s: Etat, t: number): Bilan | null {
  if (s.modules.every((m) => m.ok)) {
    const reste = Math.max(0, s.limite - t)
    const etoiles = s.erreurs === 0 && reste > s.limite * 0.25 ? 3 : s.erreurs <= 1 ? 2 : 1
    return { gagne: true, etoiles, score: Math.round(reste / 1000) * 10 + (s.max - s.erreurs) * 100, texte: `Bombe désamorcée, il restait ${chrono(reste)} !` }
  }
  if (s.erreurs >= s.max) return { gagne: false, etoiles: 0, score: 0, texte: 'Une erreur de trop… BOUM !' }
  if (t >= s.limite) return { gagne: false, etoiles: 0, score: 0, texte: 'Le temps est écoulé… BOUM !' }
  return null
}

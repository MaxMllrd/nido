import { alea, type Alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'

/** Chaque serrure montre à chacun une moitié de l'indice. N'importe qui peut entrer la réponse. */
export type Serrure = {
  type: 'chiffre' | 'segments' | 'chemin' | 'balance' | 'commun'
  /** Indice de chaque rôle. */
  vues: [unknown, unknown]
  reponse: string
}
export type VueChiffre = { table?: [string, number][]; suite?: string[] }
export type VueSegments = { traits: string[] } // par chiffre, les segments visibles (lettres a à g)
export type VueChemin = { grille?: string[]; depart?: number; pas?: string[] }
export type VueBalance = { lignes: string[]; demande?: string[] }
export type VueCommun = { images: string[] }

export type Etat = { serrures: Serrure[]; n: number; erreurs: number; ratee: { texte: string; t: number } | null }
export type Action = { type: 'repondre'; n: number; texte: string }

export const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg']
const FORMES = ['▲', '●', '■', '◆', '★', '✚', '♥', '☾']
const IMAGES = ['🦊', '🐸', '🦉', '🐝', '🐙', '🦋', '🐢', '🐧', '🍓', '🍋', '🥐', '🍄', '🌵', '🌻', '⛵', '🚲', '🎈', '🔑', '🎸', '🧦', '🪁', '🧭', '☂️', '⏰']
const MOTS = ['NUIT', 'LUNE', 'AMIE', 'PLUME', 'BISOU', 'OISEAU', 'CADEAU', 'SOLEIL', 'VOYAGE', 'JARDIN', 'CHATON', 'ETOILE', 'BRIOCHE', 'CABANE', 'MARIN', 'TRESOR']

function chiffre(a: Alea): Serrure {
  const formes = a.melange(FORMES).slice(0, 6)
  const nombres = a.melange([1, 2, 3, 4, 5, 6, 7, 8, 9])
  const table = formes.map((f, i) => [f, nombres[i]] as [string, number])
  const suite = Array.from({ length: 4 }, () => a.choix(formes))
  const vues: [VueChiffre, VueChiffre] = [{ table }, { suite }]
  return { type: 'chiffre', vues, reponse: suite.map((f) => table.find((l) => l[0] === f)![1]).join('') }
}
function segments(a: Alea): Serrure {
  const code = Array.from({ length: 4 }, () => a.entier(10))
  const gauche: string[] = []
  const droite: string[] = []
  for (const c of code) {
    const m = a.melange([...SEGMENTS[c]])
    const k = Math.ceil(m.length / 2)
    gauche.push(m.slice(0, k).join(''))
    droite.push(m.slice(k).join(''))
  }
  return { type: 'segments', vues: [{ traits: gauche }, { traits: droite }], reponse: code.join('') }
}
const FLECHES: [string, number, number][] = [['↑', 0, -1], ['→', 1, 0], ['↓', 0, 1], ['←', -1, 0]]
function chemin(a: Alea): Serrure {
  const mot = a.choix(MOTS)
  for (;;) {
    const cases: string[] = Array(25).fill('')
    let c = a.entier(25)
    const depart = c
    const pas: string[] = []
    cases[c] = mot[0]
    for (const l of mot.slice(1)) {
      const d = a.melange(FLECHES).find(([, x, y]) => {
        const nx = (c % 5) + x
        const ny = Math.floor(c / 5) + y
        return nx >= 0 && ny >= 0 && nx < 5 && ny < 5 && !cases[ny * 5 + nx]
      })
      if (!d) break
      c += d[1] + d[2] * 5
      cases[c] = l
      pas.push(d[0])
    }
    if (pas.length < mot.length - 1) continue
    const grille = cases.map((x) => x || a.choix([...'AEIOUBCDLMNPRST']))
    return { type: 'chemin', vues: [{ grille }, { depart, pas }], reponse: mot }
  }
}
function balance(a: Alea): Serrure {
  const [x, y, z] = a.melange(FORMES)
  const vy = 1 + a.entier(4)
  const vx = vy + 1 + a.entier(4)
  const vz = 1 + a.entier(9)
  const v0: VueBalance = { lignes: [`${x} + ${y} = ${vx + vy}`, `${z} + ${y} = ${vz + vy}`] }
  const v1: VueBalance = { lignes: [`${x} − ${y} = ${vx - vy}`], demande: [x, y, z] }
  return { type: 'balance', vues: [v0, v1], reponse: `${vx}${vy}${vz}` }
}
function commun(a: Alea): Serrure {
  const l = a.melange(IMAGES)
  const c = l[0]
  return { type: 'commun', vues: [{ images: a.melange([c, ...l.slice(1, 9)]) }, { images: a.melange([c, ...l.slice(9, 17)]) }], reponse: c }
}

const PLANS: ((a: Alea) => Serrure)[][] = [
  [commun, chiffre, segments],
  [segments, chemin, commun, chiffre],
  [chiffre, balance, segments, chemin, commun],
  [chemin, balance, segments, chiffre, balance, segments, chemin],
  [commun, chemin, chiffre, balance, segments, commun, balance, chemin],
  [balance, segments, chemin, chiffre, balance, commun, segments, chemin, chiffre, balance],
]
const inverser = (s: Serrure): Serrure => ({ ...s, vues: [s.vues[1], s.vues[0]] })

export function creer(niveau: number, graine: number): Etat {
  const a = alea(graine)
  return { serrures: PLANS[niveau].map((f, i) => (i % 2 ? inverser(f(a)) : f(a))), n: 0, erreurs: 0, ratee: null }
}

const propre = (t: string) => t.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f\s]/g, '')

export function agir(s: Etat, a: Action, _role: Role, t: number): Etat {
  const serrure = s.serrures[s.n]
  // `n` : une réponse déjà en route pour la serrure d'avant ne compte pas.
  if (a.type !== 'repondre' || !serrure || a.n !== s.n || typeof a.texte !== 'string') return s
  if (propre(a.texte) === propre(serrure.reponse)) return { ...s, n: s.n + 1, ratee: null }
  return { ...s, erreurs: s.erreurs + 1, ratee: { texte: a.texte.slice(0, 12), t } }
}

export function bilan(s: Etat, t: number): Bilan | null {
  if (s.n < s.serrures.length) return null
  // 15 s de pénalité par erreur.
  const sec = Math.round(t / 1000) + s.erreurs * 15
  const par = s.serrures.length
  const etoiles = sec <= par * 35 ? 3 : sec <= par * 70 ? 2 : 1
  return { gagne: true, etoiles, score: Math.max(0, par * 100 - sec), texte: `Porte ouverte${s.erreurs ? ` avec ${s.erreurs} erreur${s.erreurs > 1 ? 's' : ''}` : ' sans une erreur'} !` }
}

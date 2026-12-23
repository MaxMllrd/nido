import { alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'
import { dejaVues } from './memoire'
import { NOTRES, THEMES, TOUTES, type Question } from './questions'

export type Manche = { q: Question; /** De qui parle la question. */ sujet: Role; choix: [number | null, number | null] }
export type Etat = { manches: Manche[]; n: number; montre: boolean }
export type Action = { type: 'choisir'; n: number; r: number } | { type: 'suite'; n: number }
export const NB = 10

export function creer(niveau: number, graine: number, perso?: unknown): Etat {
  const a = alea(graine)
  const premier = a.entier(2)
  // D'abord les questions jamais posées sur cet appareil, puis les plus anciennes.
  const vues = new Map(dejaVues().map((q, i) => [q, i]))
  const rang = (q: Question) => vues.get(q.q) ?? -1
  const tirer = (l: Question[]) => a.melange(l).sort((x, y) => rang(x) - rang(y)).slice(0, NB)
  let choisies = niveau === NOTRES ? tirer((perso as Question[] | undefined) ?? []) : tirer(THEMES[niveau].questions)
  // Moins de dix questions à vous : on complète avec celles de Nido, mélangées aux vôtres.
  if (choisies.length < NB) choisies = a.melange([...choisies, ...tirer(TOUTES).slice(0, NB - choisies.length)])
  return {
    manches: choisies.map((q, i) => ({ q, sujet: ((premier + i) % 2) as Role, choix: [null, null] })),
    n: 0, montre: false,
  }
}
export function agir(s: Etat, a: Action, role: Role): Etat {
  const m = s.manches[s.n]
  if (!m || a.n !== s.n) return s
  if (a.type === 'choisir') {
    if (s.montre || m.choix[role] !== null || !(a.r in m.q.r)) return s
    const choix: Manche['choix'] = role === 0 ? [a.r, m.choix[1]] : [m.choix[0], a.r]
    return { ...s, manches: s.manches.map((x, i) => (i === s.n ? { ...m, choix } : x)), montre: choix[0] !== null && choix[1] !== null }
  }
  return a.type === 'suite' && s.montre ? { ...s, n: s.n + 1, montre: false } : s
}
export const accords = (s: Etat) => s.manches.filter((m) => m.choix[0] !== null && m.choix[0] === m.choix[1]).length

export function bilan(s: Etat): Bilan | null {
  if (s.n < s.manches.length) return null
  const n = accords(s)
  const etoiles = n >= 8 ? 3 : n >= 5 ? 2 : n >= 3 ? 1 : 0
  const texte = n >= 9 ? 'Vous ne faites qu’un !' : n >= 7 ? 'Vous vous connaissez par cœur.' : n >= 5 ? 'Belle complicité !' : n >= 3 ? 'Encore des choses à découvrir…' : 'Il est temps de discuter un peu !'
  return { gagne: n >= 3, etoiles, score: n * 10, texte: `${n} sur ${s.manches.length}. ${texte}` }
}

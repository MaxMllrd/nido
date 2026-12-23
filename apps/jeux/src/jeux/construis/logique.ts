import { alea } from '../../noyau/alea'
import type { Bilan, Role } from '../../noyau/types'

/** Rôle 0 : voit le modèle. Rôle 1 : construit. Une construction = une pile de couleurs par case. */
export type Piles = number[][]
export type Etat = { cote: number; hauteur: number; couleurs: number; modele: Piles; piles: Piles; essais: number; max: number; dernier: number | null; limite: number }
export type Action = { type: 'poser'; c: number; couleur: number } | { type: 'retirer'; c: number } | { type: 'vider' } | { type: 'verifier' }

export const TEINTES = [
  { nom: 'rouge', c: '#ef4444' }, { nom: 'bleu', c: '#3b82f6' }, { nom: 'jaune', c: '#facc15' },
  { nom: 'vert', c: '#22c55e' }, { nom: 'violet', c: '#a855f7' },
]
const PLANS = [
  { cote: 3, hauteur: 2, blocs: 6, couleurs: 3, limite: 240 },
  { cote: 3, hauteur: 3, blocs: 10, couleurs: 4, limite: 300 },
  { cote: 4, hauteur: 3, blocs: 14, couleurs: 5, limite: 360 },
  { cote: 4, hauteur: 4, blocs: 20, couleurs: 5, limite: 420 },
  { cote: 5, hauteur: 3, blocs: 26, couleurs: 5, limite: 540 },
  { cote: 5, hauteur: 4, blocs: 34, couleurs: 5, limite: 660 },
]

export function creer(niveau: number, graine: number): Etat {
  const a = alea(graine)
  const p = PLANS[niveau]
  const modele: Piles = Array.from({ length: p.cote ** 2 }, () => [])
  for (let n = 0; n < p.blocs; ) {
    const c = a.entier(modele.length)
    if (modele[c].length >= p.hauteur) continue
    modele[c].push(a.entier(p.couleurs))
    n++
  }
  return { cote: p.cote, hauteur: p.hauteur, couleurs: p.couleurs, modele, piles: modele.map(() => []), essais: 0, max: 5, dernier: null, limite: p.limite * 1000 }
}

/** Part de blocs justes, de 0 à 1 (un bloc en trop compte comme une faute). */
export function justesse(modele: Piles, piles: Piles): number {
  let bons = 0
  let total = 0
  modele.forEach((m, i) => {
    const h = Math.max(m.length, piles[i].length)
    total += h
    for (let k = 0; k < h; k++) if (m[k] === piles[i][k]) bons++
  })
  return total ? bons / total : 1
}

export function agir(s: Etat, a: Action, role: Role): Etat {
  if (role !== 1) return s
  const changer = (c: number, f: (p: number[]) => number[]): Etat => ({ ...s, piles: s.piles.map((p, i) => (i === c ? f(p) : p)), dernier: null })
  switch (a.type) {
    case 'poser':
      return s.piles[a.c] && s.piles[a.c].length < s.hauteur && Number.isInteger(a.couleur) && a.couleur >= 0 && a.couleur < s.couleurs
        ? changer(a.c, (p) => [...p, a.couleur]) : s
    case 'retirer': return s.piles[a.c]?.length ? changer(a.c, (p) => p.slice(0, -1)) : s
    case 'vider': return s.piles.some((p) => p.length) ? { ...s, piles: s.piles.map(() => []), dernier: null } : s
    case 'verifier': return s.piles.some((p) => p.length) && s.dernier === null ? { ...s, essais: s.essais + 1, dernier: justesse(s.modele, s.piles) } : s
    default: return s
  }
}

export function bilan(s: Etat, t: number): Bilan | null {
  if (s.dernier === 1) {
    const etoiles = s.essais === 1 && t < s.limite / 2 ? 3 : s.essais <= 2 ? 2 : 1
    return { gagne: true, etoiles, score: Math.round((s.limite - Math.min(t, s.limite)) / 1000) + (s.max - s.essais) * 50, texte: `Copie conforme en ${s.essais} essai${s.essais > 1 ? 's' : ''} !` }
  }
  if (s.essais >= s.max || t >= s.limite) {
    const j = Math.round(justesse(s.modele, s.piles) * 100)
    return { gagne: false, etoiles: 0, score: j, texte: `${t >= s.limite ? 'Temps écoulé' : 'Plus d’essai'} : ${j} % du modèle était juste.` }
  }
  return null
}

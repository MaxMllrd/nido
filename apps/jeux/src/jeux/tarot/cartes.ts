/**
 * Les 78 cartes du tarot, un nombre chacune :
 * 0 à 55 = quatre couleurs de 14 cartes (1 à 10, valet, cavalier, dame, roi), 56 à 76 = atouts 1 à 21, 77 = l'Excuse.
 */
export type Carte = number
export const COULEURS = ['pique', 'cœur', 'trèfle', 'carreau'] as const
export const SIGNES = ['♠', '♥', '♣', '♦'] as const
export const ATOUT = 4
export const PETIT = 56
export const VINGT_ET_UN = 76
export const EXCUSE = 77
export const TOUTES: Carte[] = Array.from({ length: 78 }, (_, i) => i)

/** 0 à 3 = couleur, 4 = atout, 5 = Excuse. */
export const famille = (c: Carte) => (c < 56 ? Math.floor(c / 14) : c < 77 ? ATOUT : 5)
/** 1 à 14 dans une couleur (11 valet, 12 cavalier, 13 dame, 14 roi), 1 à 21 à l'atout. */
export const rang = (c: Carte) => (c < 56 ? (c % 14) + 1 : c < 77 ? c - 55 : 0)
export const roi = (couleur: number): Carte => couleur * 14 + 13
export const estRoi = (c: Carte) => c < 56 && c % 14 === 13
export const estBout = (c: Carte) => c === PETIT || c === VINGT_ET_UN || c === EXCUSE
export const estAtout = (c: Carte) => c >= 56 && c < 77
/** Valeur en DEMI-points, pour ne compter qu'avec des entiers : 182 en tout, soit 91 points. */
export const valeur = (c: Carte) => (estBout(c) ? 9 : c >= 56 ? 1 : c % 14 >= 10 ? (c % 14 - 9) * 2 + 1 : 1)

const FIGURES = ['', 'Valet', 'Cavalier', 'Dame', 'Roi']
export function nomCarte(c: Carte): string {
  if (c === EXCUSE) return 'l’Excuse'
  if (c >= 56) return c === PETIT ? 'le Petit (1 d’atout)' : `${rang(c)} d’atout`
  const r = rang(c)
  return `${r > 10 ? FIGURES[r - 10] : r === 1 ? 'As' : r} de ${COULEURS[famille(c)]}`
}

/** Ordre dans la main : atouts d'abord (Excuse, puis du plus fort au plus faible), puis les couleurs en alternant noir et rouge. */
export const trier = (l: readonly Carte[]): Carte[] =>
  [...l].sort((a, b) => (a >= 56 || b >= 56 ? b - a : famille(a) - famille(b) || b - a))

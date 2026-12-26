import { alea, nouvelleGraine } from '../../noyau/alea'

/** Joueurs inventés, tirés au sort à chaque partie. Les portraits sont créés par une IA : personne n'existe vraiment. */
export type Siege = { nom: string; avatar: string; /** Nom du portrait, par exemple « f03 ». */ photo?: string }

const PRENOMS = {
  f: ['Léna', 'Inès', 'Chloé', 'Manon', 'Jade', 'Camille', 'Sarah', 'Zoé', 'Louna', 'Anaïs', 'Clara', 'Romane', 'Nina', 'Lola', 'Alice', 'Maya', 'Élise', 'Charlotte'],
  m: ['Hugo', 'Théo', 'Lucas', 'Nathan', 'Enzo', 'Mathis', 'Yanis', 'Noah', 'Adam', 'Jules', 'Rayan', 'Tom', 'Antoine', 'Maxence', 'Bastien', 'Kévin', 'Malo', 'Quentin'],
}
export const PORTRAITS = 12

/** `n` personnages différents ; jamais le prénom de celui qui joue. */
export function tirer(n: number, sauf = '', graine = nouvelleGraine()): Siege[] {
  const a = alea(graine)
  const pareil = (x: string) => x.localeCompare(sauf.trim(), 'fr', { sensitivity: 'base' }) === 0
  const noms = { f: a.melange(PRENOMS.f.filter((x) => !pareil(x))), m: a.melange(PRENOMS.m.filter((x) => !pareil(x))) }
  const tous = (['f', 'm'] as const).flatMap((g) => Array.from({ length: PORTRAITS }, (_, i) => ({ g, photo: `${g}${String(i + 1).padStart(2, '0')}` })))
  return a.melange(tous).slice(0, n).map(({ g, photo }) => ({ nom: noms[g].pop()!, avatar: '', photo }))
}

import { MEUBLE, type Meuble } from './catalogue'

/** Terrain carré. Les murs sont sur les bords des cases : `n` = bord du haut (côté y), `o` = bord de gauche (côté x). */
export const L = 14
export const CASES = L * L
/** Par où l'on part au travail et d'où l'on revient. */
export const SORTIE = 13 * L + 5
export type Maison = { /** Une lettre par case, « . » = pelouse. */ sols: string; /** (L+1)×L bords. */ n: string; /** L×(L+1) bords. */ o: string }
/** r = quarts de tour. `plat` : repas posé dessus, avec ses parts et sa qualité. `pousse` : potager, 0 à 100. */
export type Objet = { i: number; id: string; c: number; r: number; t?: number; panne?: boolean; plat?: { parts: number; q: number }; pousse?: number; faim?: number }
export type Cote = 'n' | 'o'

export const xDe = (c: number) => c % L
export const yDe = (c: number) => Math.floor(c / L)
export const mettre = (s: string, i: number, v: string) => s.slice(0, i) + v + s.slice(i + 1)
export const taille = (m: Meuble, r: number): [number, number] => (r % 2 ? [m.p, m.l] : [m.l, m.p])

/** Point du repère du meuble vers le terrain. */
export function tourner(m: Meuble, r: number, x: number, y: number): [number, number] {
  return r === 0 ? [x, y] : r === 1 ? [m.p - y, x] : r === 2 ? [m.l - x, m.p - y] : [y, m.l - x]
}
export const FACE: [number, number][] = [[0, 1], [-1, 0], [0, -1], [1, 0]]

export function empreinte(m: Meuble, c: number, r: number): number[] | null {
  const [l, p] = taille(m, r)
  const x = xDe(c)
  const y = yDe(c)
  if (x + l > L || y + p > L) return null
  return Array.from({ length: l * p }, (_, k) => c + (k % l) + Math.floor(k / l) * L)
}

/** Numéro du bord entre deux cases voisines : d = 0 haut, 1 droite, 2 bas, 3 gauche. */
export function bord(c: number, d: number): [Cote, number] {
  const x = xDe(c)
  const y = yDe(c)
  return d === 0 ? ['n', y * L + x] : d === 2 ? ['n', (y + 1) * L + x] : ['o', y * (L + 1) + x + (d === 1 ? 1 : 0)]
}
export function voisine(c: number, d: number): number {
  const x = xDe(c) + [0, 1, 0, -1][d]
  const y = yDe(c) + [-1, 0, 1, 0][d]
  return x < 0 || y < 0 || x >= L || y >= L ? -1 : y * L + x
}
export const passe = (m: Maison, c: number, d: number) => { const [k, i] = bord(c, d); return m[k][i] === '.' || m[k][i] === 'P' }

export function occupees(objets: Objet[], sauf?: number): Set<number> {
  const s = new Set<number>()
  for (const o of objets) if (o.i !== sauf && !MEUBLE[o.id].plat) for (const c of empreinte(MEUBLE[o.id], o.c, o.r) ?? []) s.add(c)
  return s
}

/** Plus court chemin à pied jusqu'à l'une des cases de `buts`, sans la case de départ. null = inaccessible. */
export function chemin(m: Maison, pris: Set<number>, de: number, buts: Set<number>): number[] | null {
  if (buts.has(de)) return []
  const pere = new Int16Array(CASES).fill(-2)
  pere[de] = -1
  const file = [de]
  for (const c of file) for (let d = 0; d < 4; d++) {
    const v = voisine(c, d)
    if (v < 0 || pere[v] !== -2 || pris.has(v) || !passe(m, c, d)) continue
    pere[v] = c
    if (buts.has(v)) {
      const l: number[] = []
      for (let k = v; k !== de; k = pere[k]) l.unshift(k)
      return l
    }
    file.push(v)
  }
  return null
}

/** Cases d'où l'on touche un meuble : devant d'abord, sinon tout autour. */
export function abords(m: Maison, pris: Set<number>, o: Objet): [devant: Set<number>, autour: Set<number>] {
  const def = MEUBLE[o.id]
  const dedans = empreinte(def, o.c, o.r)!
  const devant = new Set<number>()
  const autour = new Set<number>()
  const face = [2, 3, 0, 1][o.r]
  for (const c of dedans) {
    if (def.plat) { if (!pris.has(c)) devant.add(c); continue }
    for (let d = 0; d < 4; d++) {
      const v = voisine(c, d)
      if (v < 0 || dedans.includes(v) || pris.has(v) || !passe(m, c, d)) continue
      autour.add(v)
      if (d === face) devant.add(v)
    }
  }
  return [devant, autour]
}

/** Pourquoi on ne peut pas poser ce meuble ici, ou null si c'est bon. */
export function gene(m: Maison, objets: Objet[], gens: number[], id: string, c: number, r: number, sauf?: number): string | null {
  const def = MEUBLE[id]
  const e = empreinte(def, c, r)
  if (!e) return 'Ça dépasse du terrain.'
  for (const k of e) for (const d of [1, 2]) { // pas de mur au milieu du meuble
    if (!e.includes(voisine(k, d))) continue
    const [q, i] = bord(k, d)
    if (m[q][i] !== '.') return 'Un mur passe au milieu.'
  }
  if (def.plat) return objets.some((o) => o.i !== sauf && MEUBLE[o.id].plat && o.id !== 'flaque' && empreinte(MEUBLE[o.id], o.c, o.r)!.some((k) => e.includes(k))) ? 'Il y a déjà un tapis ici.' : null
  const pris = occupees(objets, sauf)
  if (e.some((k) => pris.has(k))) return 'La place est déjà prise.'
  if (e.some((k) => gens.includes(k))) return 'Quelqu’un est juste là.'
  if (e.includes(SORTIE)) return 'Il faut laisser la sortie libre.'
  return null
}

/** Cases à l'abri : celles qu'on ne peut pas atteindre depuis le bord du terrain sans passer un mur ou une porte. */
export function interieur(m: Maison): boolean[] {
  const dehors = Array<boolean>(CASES).fill(false)
  const file: number[] = []
  const voir = (c: number) => { if (!dehors[c]) { dehors[c] = true; file.push(c) } }
  for (let c = 0; c < CASES; c++) for (let d = 0; d < 4; d++) if (voisine(c, d) < 0) { const [k, i] = bord(c, d); if (m[k][i] === '.') voir(c) }
  for (const c of file) for (let d = 0; d < 4; d++) { const v = voisine(c, d); const [k, i] = bord(c, d); if (v >= 0 && m[k][i] === '.') voir(v) }
  return dehors.map((d) => !d)
}

/** Les bords du tour d'un rectangle de cases. */
export function tour(a: number, b: number): [Cote, number][] {
  const [x0, x1] = [xDe(a), xDe(b)].sort((p, q) => p - q)
  const [y0, y1] = [yDe(a), yDe(b)].sort((p, q) => p - q)
  const l: [Cote, number][] = []
  for (let x = x0; x <= x1; x++) l.push(['n', y0 * L + x], ['n', (y1 + 1) * L + x])
  for (let y = y0; y <= y1; y++) l.push(['o', y * (L + 1) + x0], ['o', y * (L + 1) + x1 + 1])
  return l
}
export function rectangle(a: number, b: number): number[] {
  const [x0, x1] = [xDe(a), xDe(b)].sort((p, q) => p - q)
  const [y0, y1] = [yDe(a), yDe(b)].sort((p, q) => p - q)
  const l: number[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) l.push(y * L + x)
  return l
}

/** La petite maison du début : une pièce à vivre, une chambre, une salle de bain. */
export function maisonDeDepart(): { maison: Maison; objets: Objet[] } {
  const m: Maison = { sols: '.'.repeat(CASES), n: '.'.repeat(CASES + L), o: '.'.repeat(CASES + L) }
  const k = (x: number, y: number) => y * L + x
  const piece = (x0: number, y0: number, x1: number, y1: number, sol: string) => {
    for (const [q, i] of tour(k(x0, y0), k(x1, y1))) m[q] = mettre(m[q], i, '#')
    for (const c of rectangle(k(x0, y0), k(x1, y1))) m.sols = mettre(m.sols, c, sol)
  }
  piece(2, 2, 7, 9, 'a')
  piece(8, 2, 11, 5, 'c')
  piece(8, 6, 11, 9, 'b')
  const ouvrir = (q: Cote, i: number, v: string) => { m[q] = mettre(m[q], i, v) }
  ouvrir('n', 10 * L + 5, 'P')
  ouvrir('o', 4 * (L + 1) + 8, 'P')
  ouvrir('o', 8 * (L + 1) + 8, 'P')
  for (const [q, i] of [['n', 2 * L + 4], ['n', 2 * L + 9], ['o', 7 * (L + 1) + 2], ['o', 4 * (L + 1) + 2]] as [Cote, number][]) ouvrir(q, i, 'F')
  for (let y = 10; y < L; y++) m.sols = mettre(m.sols, k(5, y), 'e')
  const poses: [string, number, number, number, number?][] = [
    ['frigo', 2, 2, 0], ['plan', 3, 2, 0, 0], ['cuisiniere', 4, 2, 0], ['evier', 5, 2, 0, 0], ['table', 3, 4, 0],
    ['tele', 2, 7, 3], ['canape', 5, 7, 1, 0], ['plante', 7, 9, 0], ['lampe', 2, 9, 0],
    ['litdouble', 9, 2, 0, 1], ['biblio', 11, 5, 1], ['toilettes', 9, 6, 0], ['lavabo', 10, 6, 0], ['douche', 11, 6, 0], ['arbre', 12, 12, 0],
  ]
  return { maison: m, objets: poses.map(([id, x, y, r, t], i) => ({ i: i + 1, id, c: k(x, y), r, ...(t !== undefined && { t }) })) }
}

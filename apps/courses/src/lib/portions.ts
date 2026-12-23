// Règle de 3 sur les ingrédients, avec des arrondis de cuisine :
//  - ce qui se coupe (oignon, citron, poivron, cuillère…) : au quart près (¼, ½, ¾, 1, 1 ¼…), jamais 0 ;
//  - ce qui ne se coupe pas (œuf, pincée, sachet…) : à l'unité, au moins 1 ;
//  - les poids et volumes (g, ml, cl…) : proportionnels aux arrondis faits sur les ingrédients à l'unité, pour
//    garder l'équilibre de la recette (si on met 2 oignons au lieu de 1,5, le reste suit), puis arrondis proprement.
import type { Ingredient, Recette } from './recette'

export type Quantite = {
  valeur: number
  /** Deuxième nombre d'une fourchette (« 2 à 3 »). */
  max?: number
  /** Ce qui suit le nombre : « g », « c. à soupe », « gousses »… */
  unite: string
  /** Ce qui précède le nombre, rare (« environ »). */
  avant: string
  /** « (estimé) » et autres remarques entre parenthèses, gardées telles quelles. */
  note: string
}

const FRACTIONS: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 }
// Ordre important : « 1 1/2 » et « 1 ½ » avant « 1 », « 1/2 » avant « 1 ».
const NOMBRE = String.raw`(\d+\s+\d+\/\d+|\d+\/\d+|\d*\s*[¼½¾⅓⅔⅛]|\d+(?:[.,]\d+)?)`

function nombre(t: string): number {
  t = t.trim()
  let total = 0
  for (const c of Object.keys(FRACTIONS)) {
    if (t.includes(c)) {
      total += FRACTIONS[c]
      t = t.replace(c, '').trim()
    }
  }
  for (const morceau of t.split(/\s+/).filter(Boolean)) {
    const f = morceau.match(/^(\d+)\/(\d+)$/)
    total += f ? Number(f[1]) / Math.max(Number(f[2]), 1) : Number(morceau.replace(',', '.'))
  }
  return total
}

/** Lit « 200 g », « 1 ½ », « 2-3 gousses », « 1/2 c. à café (estimé) ». null si pas de nombre (« un peu »). */
export function lireQuantite(texte: string): Quantite | null {
  const notes = texte.match(/\([^)]*\)/g) ?? []
  const sans = texte.replace(/\([^)]*\)/g, '').trim()
  const m = sans.match(new RegExp(String.raw`^(.*?)${NOMBRE}(?:\s*(?:-|à|–)\s*${NOMBRE})?\s*(.*)$`))
  if (!m || (m[1].trim() && !/^(environ|env\.|~|≈)$/i.test(m[1].trim()))) return null
  const valeur = nombre(m[2])
  if (!(valeur > 0)) return null
  return { avant: m[1].trim(), valeur, max: m[3] ? nombre(m[3]) : undefined, unite: m[4].trim(), note: notes.join(' ') }
}

type Genre = 'poids' | 'quart' | 'entier'

const POIDS = /^(k?g|mg|grammes?|kilos?|kilogrammes?|[mcd]?l|millilitres?|centilitres?|litres?)\b/i
const ENTIERS = /(œufs?|oeufs?|jaunes?|blancs?|pincées?|sachets?|boîtes?|boites?|conserves?|feuilles?|tranches?|bocaux?|bocal|briques?|pots?|paquets?|cubes?|biscuits?|galettes?|wraps?|tortillas?|pâtes? feuilletée|pâtes? brisée)/i

export function genre(q: Quantite, nom: string): Genre {
  if (POIDS.test(q.unite)) return 'poids'
  if (ENTIERS.test(q.unite) || ENTIERS.test(nom)) return 'entier'
  return 'quart'
}

const auQuart = (v: number) => Math.max(0.25, Math.round(v * 4) / 4)
const aLUnite = (v: number) => Math.max(1, Math.round(v))

/** Arrondi propre d'un poids ou d'un volume : 7 g, 45 g, 230 g, 1 250 g ; 12,5 cl. */
function arrondiPoids(v: number, unite: string): number {
  const u = unite.toLowerCase()
  if (/^(cl|dl|l|litres?|centilitres?|kg|kilos?|kilogrammes?)\b/.test(u)) {
    if (v < 1) return Math.max(0.25, Math.round(v * 4) / 4)
    if (v < 10) return Math.round(v * 2) / 2
    return Math.round(v)
  }
  if (v < 20) return Math.max(1, Math.round(v))
  if (v < 100) return Math.round(v / 5) * 5
  if (v < 1000) return Math.round(v / 10) * 10
  return Math.round(v / 50) * 50
}

/** 1.5 → « 1 ½ », 0.75 → « ¾ », 12.5 → « 12,5 ». */
export function ecrireNombre(v: number, quarts: boolean): string {
  if (quarts) {
    const entier = Math.floor(v + 1e-9)
    const reste = Math.round((v - entier) * 4)
    const frac = ['', '¼', '½', '¾'][reste] ?? ''
    if (!entier) return frac || '0'
    return frac ? `${entier} ${frac}` : String(entier)
  }
  return String(Math.round(v * 100) / 100).replace('.', ',')
}

/** « 1 gousses » → « 1 gousse », « 2 pincée » → « 2 pincées » (unités d'un seul mot seulement). */
function accorder(unite: string, valeur: number): string {
  if (!/^[a-zàâçéèêëîïôûùüÿœ]+$/i.test(unite) || POIDS.test(unite)) return unite
  if (valeur >= 2 && !/[sx]$/i.test(unite)) return unite + 's'
  if (valeur < 2 && /[^s]s$/i.test(unite)) return unite.slice(0, -1)
  return unite
}

function ecrire(q: Quantite, valeur: number, max: number | undefined, quarts: boolean): string {
  const n = max !== undefined ? `${ecrireNombre(valeur, quarts)} à ${ecrireNombre(max, quarts)}` : ecrireNombre(valeur, quarts)
  return [q.avant, n, accorder(q.unite, max ?? valeur), q.note].filter(Boolean).join(' ')
}

/** Nombre de personnes de la recette d'origine (champ « personnes » de l'IA, sinon lu dans « portions »). */
export function personnesDe(r: Recette): number | null {
  if (r.personnes > 0) return r.personnes
  const m = r.portions.match(/(\d+)/)
  return m ? Number(m[1]) : null
}

/** La recette recalculée pour `cible` personnes (la recette d'origine si c'est le même nombre). */
export function ajusterRecette(r: Recette, base: number, cible: number): Recette {
  if (!(base > 0) || !(cible > 0) || base === cible) return r
  const facteur = cible / base
  const lus = r.ingredients.map((i) => {
    const q = lireQuantite(i.quantite)
    return { i, q, g: q ? genre(q, i.nom) : null }
  })
  // 1. Ingrédients à l'unité, arrondis ; on mesure de combien l'arrondi a déplacé la recette.
  const ratios: number[] = []
  const unites = lus.map(({ i, q, g }): Ingredient | null => {
    if (!q || g === 'poids') return null
    const arrondir = g === 'entier' ? aLUnite : auQuart
    const v = arrondir(q.valeur * facteur)
    const max = q.max !== undefined ? arrondir(q.max * facteur) : undefined
    if (g === 'quart') ratios.push(v / q.valeur) // seuls les ingrédients qui se coupent donnent le ton
    return { ...i, quantite: ecrire(q, v, max !== undefined && max > v ? max : undefined, g === 'quart') }
  })
  // 2. Poids et volumes : même proportion que ce qu'on mettra vraiment (moyenne des arrondis des ingrédients
  //    qui se coupent : oignon, poivron, cuillères… ; les œufs et pincées, arrondis à l'unité, n'entrent pas), bornée à ±25 %
  //    de la règle de 3 exacte pour ne pas fausser une recette où un seul ingrédient à l'unité s'arrondit fort.
  const moyenne = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : facteur
  const effectif = Math.min(Math.max(moyenne, facteur * 0.75), facteur * 1.25)
  const ingredients = lus.map(({ i, q, g }, k): Ingredient => {
    if (unites[k]) return unites[k]!
    if (!q || g !== 'poids') return i
    const v = arrondiPoids(q.valeur * effectif, q.unite)
    const max = q.max !== undefined ? arrondiPoids(q.max * effectif, q.unite) : undefined
    return { ...i, quantite: ecrire(q, v, max !== undefined && max > v ? max : undefined, false) }
  })
  return { ...r, ingredients, personnes: cible, portions: `${cible} personne${cible > 1 ? 's' : ''}` }
}

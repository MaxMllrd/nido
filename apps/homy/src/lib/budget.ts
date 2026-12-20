// Calculs du budget, sans accès réseau (testés par budget.test.ts).

export type Genre = 'variable' | 'fixe' | 'cagnotte'

export type Categorie = {
  id: string
  foyer_id: string
  nom: string
  portee: 'commun' | 'perso'
  personne: string | null
  genre: Genre
  montant: number
  periodicite: 'mensuel' | 'annuel'
  jour: number | null
  couleur: string
  icone: string
  ordre: number
  archivee: boolean
}

export type Depense = {
  id: string
  foyer_id: string
  categorie_id: string
  montant: number
  le: string // AAAA-MM-JJ
  paye_par: string | null
  note: string | null
}

// « commun », ou l'id de la personne dont on regarde les frais perso.
export type Portee = string

export const mois = (d: Date) => d.getFullYear() * 12 + d.getMonth()
export const moisDe = (le: string) => Number(le.slice(0, 4)) * 12 + Number(le.slice(5, 7)) - 1
export const debutMois = (m: number) => `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`

export const dansPortee = (c: Categorie, p: Portee) => (p === 'commun' ? c.portee === 'commun' : c.personne === p)

// Ce que la catégorie pèse dans le mois : budget, charge (annuelle = 1/12), rien pour une cagnotte.
export function budgetMensuel(c: Categorie) {
  if (c.genre === 'cagnotte') return 0
  if (c.genre === 'fixe' && c.periodicite === 'annuel') return Math.round((c.montant / 12) * 100) / 100
  return c.montant
}

// Une charge mensuelle est prélevée une fois son jour passé ; les provisions annuelles comptent tout le mois.
export function prelevee(c: Categorie, m: number, aujourdhui: Date) {
  const courant = mois(aujourdhui)
  if (m !== courant) return m < courant
  return c.periodicite === 'annuel' || (c.jour ?? 1) <= aujourdhui.getDate()
}

export function depenseCategorie(c: Categorie, deps: Depense[], m: number, aujourdhui: Date) {
  if (c.genre === 'fixe') return prelevee(c, m, aujourdhui) ? budgetMensuel(c) : 0
  return deps.filter((d) => d.categorie_id === c.id && moisDe(d.le) === m).reduce((s, d) => s + d.montant, 0)
}

export function resume(cats: Categorie[], deps: Depense[], p: Portee, m: number, aujourdhui: Date) {
  const vis = cats.filter((c) => !c.archivee && c.genre !== 'cagnotte' && dansPortee(c, p))
  const budget = vis.reduce((s, c) => s + budgetMensuel(c), 0)
  const depense = vis.reduce((s, c) => s + depenseCategorie(c, deps, m, aujourdhui), 0)
  return { budget: arrondi(budget), depense: arrondi(depense), reste: arrondi(budget - depense) }
}

export const arrondi = (n: number) => Math.round(n * 100) / 100

const entier = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const centimes = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2 })
// « 400 € », mais « 129,50 € » dès qu'il y a des centimes.
export const euros = (n: number) => (Number.isInteger(arrondi(n)) ? entier : centimes).format(arrondi(n))

// « 12,5 » ou « 12.50 » → 12.5 ; null si ce n'est pas un montant valable.
export function lireMontant(s: string): number | null {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? arrondi(n) : null
}

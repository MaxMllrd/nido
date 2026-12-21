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
  theme: string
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

// Vrai montant d'une charge fixe pour un mois (mois = AAAA-MM-01).
export type Reel = { categorie_id: string; mois: string; montant: number }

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

// Charge fixe : le vrai montant du mois s'il est saisi, sinon l'estimation une fois prélevée.
// Une charge annuelle dont un vrai montant est saisi dans l'année ne compte plus que ses vrais montants.
export function depenseCategorie(c: Categorie, deps: Depense[], m: number, aujourdhui: Date, reels: Reel[] = []) {
  if (c.genre === 'fixe') {
    const siens = reels.filter((r) => r.categorie_id === c.id)
    const r = siens.find((x) => moisDe(x.mois) === m)
    if (r) return r.montant
    if (c.periodicite === 'annuel' && siens.some((x) => Math.floor(moisDe(x.mois) / 12) === Math.floor(m / 12))) return 0
    return prelevee(c, m, aujourdhui) ? budgetMensuel(c) : 0
  }
  return deps.filter((d) => d.categorie_id === c.id && moisDe(d.le) === m).reduce((s, d) => s + d.montant, 0)
}

const suivies = (cats: Categorie[], p: Portee) => cats.filter((c) => !c.archivee && c.genre !== 'cagnotte' && dansPortee(c, p))

export function resume(cats: Categorie[], deps: Depense[], p: Portee, m: number, aujourdhui: Date, reels: Reel[] = []) {
  const vis = suivies(cats, p)
  const budget = vis.reduce((s, c) => s + budgetMensuel(c), 0)
  const depense = vis.reduce((s, c) => s + depenseCategorie(c, deps, m, aujourdhui, reels), 0)
  return { budget: arrondi(budget), depense: arrondi(depense), reste: arrondi(budget - depense) }
}

// Ce que la catégorie est prévue coûter sur une année (les cagnottes n'en font pas partie).
export const prevuAnnuel = (c: Categorie) =>
  c.genre === 'cagnotte' ? 0 : c.genre === 'fixe' && c.periodicite === 'annuel' ? c.montant : c.montant * 12

// Vue de l'année civile : prévu (et lissé sur 12 mois), réel mois par mois, répartition par thème.
export function annee(cats: Categorie[], deps: Depense[], reels: Reel[], p: Portee, an: number, aujourdhui: Date) {
  const vis = suivies(cats, p)
  const courant = mois(aujourdhui)
  const prevu = arrondi(vis.reduce((s, c) => s + prevuAnnuel(c), 0))
  const mensuel = Array.from({ length: 12 }, (_, i) => {
    const m = an * 12 + i
    const reel = arrondi(vis.reduce((s, c) => s + depenseCategorie(c, deps, m, aujourdhui, reels), 0))
    return { m, reel, futur: m > courant }
  })
  const parTheme = new Map<string, { theme: string; prevu: number; reel: number }>()
  for (const c of vis) {
    const t = parTheme.get(c.theme) ?? { theme: c.theme, prevu: 0, reel: 0 }
    t.prevu += prevuAnnuel(c)
    t.reel += mensuel.reduce((s, x) => s + depenseCategorie(c, deps, x.m, aujourdhui, reels), 0)
    parTheme.set(c.theme, t)
  }
  const themes = [...parTheme.values()].map((t) => ({ ...t, prevu: arrondi(t.prevu), reel: arrondi(t.reel) }))
    .sort((a, b) => b.prevu - a.prevu)
  const ecoules = mensuel.filter((x) => !x.futur)
  const reelADate = arrondi(ecoules.reduce((s, x) => s + x.reel, 0))
  return { prevu, lisse: arrondi(prevu / 12), mensuel, themes, reelADate, prevuADate: arrondi((prevu / 12) * ecoules.length) }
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

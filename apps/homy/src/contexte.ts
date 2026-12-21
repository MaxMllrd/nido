import type { Depense, Portee } from './lib/budget'
import type { Etat, Membre } from './lib/donnees'

export type Ecran =
  | { nom: 'maison' }
  | { nom: 'budget' }
  | { nom: 'categorie'; id: string }
  | { nom: 'saisie'; categorie?: string; depense?: Depense }
  | { nom: 'reels'; id: string; an: number }
  | { nom: 'reglages' }
  | { nom: 'groupe' }
  | { nom: 'editer'; id?: string; portee: Portee }

// Ce que chaque écran reçoit de App.
export type Ctx = {
  etat: Etat
  moi: Membre
  portee: Portee
  setPortee(p: Portee): void
  mois: number
  setMois(m: number): void
  aller(e: Ecran): void
  recharger(): Promise<void>
}

const TEINTES = ['lilas', 'menthe', 'peche', 'glacier', 'rose']
export const teinteMembre = (etat: Etat, id: string | null) => {
  const i = etat.membres.findIndex((m) => m.user_id === id)
  return TEINTES[(i < 0 ? 4 : i) % TEINTES.length]
}
export const nomMembre = (etat: Etat, id: string | null) => etat.membres.find((m) => m.user_id === id)?.nom ?? '?'

export const NOMS_MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']
export const nomMois = (m: number) => NOMS_MOIS[m % 12]
export const dateCourte = (le: string) => new Date(le + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
export type { Membre }

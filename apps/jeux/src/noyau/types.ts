import type { ComponentType } from 'react'

/** 0 = joueur A (Miel), 1 = joueur B (Prune). Dans un jeu, « role » tient déjà compte de l'échange des rôles. */
export type Role = 0 | 1
export const autre = (r: Role): Role => (r === 0 ? 1 : 0)

export type Bilan = {
  gagne: boolean
  /** 0 si perdu, sinon 1 à 3. */
  etoiles: 0 | 1 | 2 | 3
  score: number
  texte: string
  /** Duel : le rôle qui gagne, ou null si la partie est nulle. */
  gagnant?: Role | null
}

/** Canal rapide, non enregistré : positions, gestes. Peut perdre un message sans gravité. */
export type Reel = {
  envoyer(donnees: unknown): void
  ecouter(fn: (donnees: unknown) => void): () => void
}

export type PropsVue<S, A> = {
  etat: S
  role: Role
  agir: (a: A) => void
  /** Temps de jeu en ms (arrêté pendant une pause), le même sur les deux appareils à la latence près. */
  temps: () => number
  /** Prénoms rangés par rôle dans le jeu. */
  noms: [string, string]
  reel: Reel
  /** false pendant une pause ou une fois la partie finie : ne plus rien envoyer. */
  actif: boolean
}

/**
 * Un jeu = des fonctions pures + un écran. L'appareil de l'hôte applique les actions (`agir`, `tic`)
 * et envoie l'état ; l'autre appareil envoie ses actions et affiche l'état reçu.
 * `agir` et `tic` renvoient le MÊME objet quand rien ne change (rien n'est alors envoyé).
 */
export type Jeu<S = any, A = any> = { // eslint-disable-line @typescript-eslint/no-explicit-any
  id: string
  nom: string
  emoji: string
  couleur: string
  accroche: string
  duree: string
  /** Ce que fait chacun ; identique pour les deux si le jeu est symétrique. */
  roles: [string, string]
  asymetrique: boolean
  regles: string[]
  niveaux: string[]
  /** Jeu à tableaux : après une victoire on propose le suivant sans repasser par les règles. */
  enchaine?: boolean
  /** Duel : l'un contre l'autre. Pas d'étoiles, et on échange les camps à chaque manche. */
  duel?: boolean
  /** `perso` : ce que le duo a écrit pour ce jeu (questions du quiz), connu de l'appareil de l'hôte. */
  creer(niveau: number, graine: number, perso?: unknown): S
  agir(s: S, a: A, role: Role, t: number): S
  tic?(s: S, t: number): S
  bilan(s: S, t: number): Bilan | null
  Vue: ComponentType<PropsVue<S, A>>
}

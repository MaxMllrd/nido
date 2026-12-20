import { createContext, useContext } from 'react'
import type { Profile, Review, GameType, Session } from './types'

export type Screen =
  | { name: 'home' }
  | { name: 'play' }
  | { name: 'lexicon' }
  | { name: 'progress' }
  | { name: 'placement' }
  | { name: 'onboarding' }
  | { name: 'game'; game: GameType; session: Session; resume?: any }
  | { name: 'review'; game: GameType; review: Review; xp: number; session: Session; scenario?: any; scenarioSaved?: boolean; extra?: any }

export interface Store {
  profile: Profile
  setProfile: (p: Profile) => void
  go: (s: Screen) => void
  flash: (msg: string, error?: boolean) => void
  /** Avatar emoji choisi dans « Mes ateliers » (vide si aucun) */
  avatar: string
}

export const StoreCtx = createContext<Store>(null as unknown as Store)
export const useStore = () => useContext(StoreCtx)

import type { ReactNode } from 'react'

const Trait = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
)
export const Menu = () => <Trait><path d="M4 7h16M4 12h16M4 17h10" /></Trait>
export const Plus = () => <Trait><path d="M12 5v14M5 12h14" /></Trait>
export const Croix = () => <Trait><path d="M6 6l12 12M18 6L6 18" /></Trait>
export const Fleche = () => <Trait><path d="M12 19V5M6 11l6-6 6 6" /></Trait>
export const Haut = () => <Trait><path d="M6 15l6-6 6 6" /></Trait>
export const Poubelle = () => <Trait><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></Trait>
export const Stop = () => <Trait><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></Trait>
export const Retour = () => <Trait><path d="M15 5l-7 7 7 7" /></Trait>

// Accès au kit commun chargé par index.html (window.Ateliers).
// Détail des fonctions : apps/portail/public/ateliers/kit.js.
type Kit = {
  displayName(): string
  dark(): boolean
  login(): void
  onChange(fn: () => void): () => void
}

export const kit = (): Kit | undefined => (window as unknown as { Ateliers?: Kit }).Ateliers

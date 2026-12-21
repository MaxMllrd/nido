import { euros } from './lib/budget'

// Gros montant façon appli bancaire : les euros en gras, les centimes et le symbole plus petits.
export function Montant({ v, className = '' }: { v: number; className?: string }) {
  const m = euros(v).match(/^(.+?)(,\d+)?\s*€$/)
  if (!m) return <span className={`chiffre ${className}`}>{euros(v)}</span>
  return <span className={`chiffre ${className}`}>{m[1]}<small>{m[2] ?? ''} €</small></span>
}

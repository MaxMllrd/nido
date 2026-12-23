import { useId } from 'react'

/** L'assistant de Nido : un oisillon dans son nid. Chacun choisit le nom et la couleur du sien. */
export const NOM = 'Plume'
export const COULEURS = [['ciel', 'Bleu ciel'], ['menthe', 'Menthe'], ['peche', 'Pêche'], ['lilas', 'Lilas'], ['citron', 'Citron']] as const
/** Une couleur enregistrée qui n'existe plus retombe sur la première. */
export const teinte = (couleur?: string) => `mm-t-${COULEURS.some(([id]) => id === couleur) ? couleur : 'ciel'}`

/** `rond` : dans sa pastille. Sinon l'oiseau et son nid seuls, posés sur ce qu'il y a derrière. */
export function Avatar({ couleur, occupe = false, rond = true }: { couleur?: string; occupe?: boolean; rond?: boolean }) {
  const id = useId()
  return (
    <svg className={`mm-avatar ${teinte(couleur)}${occupe ? ' occupe' : ''}`} viewBox={rond ? '0 0 96 96' : '10 8 76 80'} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop className="haut" /><stop offset="1" className="bas" /></linearGradient>
        <linearGradient id={`${id}n`} x1="0" y1="0" x2="0" y2="1"><stop className="nid-haut" /><stop offset="1" className="nid-bas" /></linearGradient>
        <radialGradient id={`${id}o`} cx=".4" cy=".3" r=".8"><stop offset=".55" stopColor="#fff" /><stop offset="1" className="plume" /></radialGradient>
      </defs>
      {rond && <circle cx="48" cy="48" r="48" fill={`url(#${id}f)`} />}
      <g className="oiseau">
        <path d="M46 23c-5-3-6-8-3-11 1 4 4 5 6 9 0-4 2-7 6-8 0 5-2 8-5 11z" fill="#fff" />
        <path d="M48 20c14 0 23 11 23 25 0 13-9 23-23 23s-23-10-23-23c0-14 9-25 23-25z" fill={`url(#${id}o)`} />
        <circle cx="39.5" cy="42" r="2.9" className="oeil" /><circle cx="56.5" cy="42" r="2.9" className="oeil" />
        <circle cx="40.5" cy="41" r=".9" fill="#fff" /><circle cx="57.5" cy="41" r=".9" fill="#fff" />
        <ellipse cx="33.5" cy="49" rx="3.6" ry="2.3" fill="#ffc2b8" /><ellipse cx="62.5" cy="49" rx="3.6" ry="2.3" fill="#ffc2b8" />
        <path d="M43.8 46.500c2.5-1.6 5.9-1.6 8.4 0L48.8 52c-.4.6-1.2.6-1.6 0z" fill="#ffa94d" />
      </g>
      <path d="M17 58c0-2 2-3 4-2.5 17 4 37 4 54 0 2-.5 4 .5 4 2.5 0 15-13 26-31 26S17 73 17 58z" fill={`url(#${id}n)`} />
      <path d="M22 64c13 5 34 5 50-1M27 72c12 4 28 4 40-1M38 79c7 1.5 14 1 20-1" className="brins" />
    </svg>
  )
}

/** L'assistant de Nido : un oisillon dans son nid. Chacun choisit le nom et la couleur du sien. */
export const NOM = 'Plume'
export const COULEURS = [['nuit', 'Bleu nuit'], ['foret', 'Vert forêt'], ['terre', 'Terre cuite'], ['prune', 'Prune'], ['ocre', 'Ocre']] as const

export function Avatar({ couleur = 'nuit', occupe = false }: { couleur?: string; occupe?: boolean }) {
  return (
    <svg className={`mm-avatar${occupe ? ' occupe' : ''}`} data-couleur={couleur} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="24" className="fond" />
      <g className="oiseau">
        <path d="M24 11c-1-3 1-5 4-6-1 2 0 3-1 6z" fill="#fff" />
        <circle cx="24" cy="22" r="11.5" fill="#fff" />
        <circle cx="19.8" cy="20.5" r="1.7" className="oeil" />
        <circle cx="28.2" cy="20.5" r="1.7" className="oeil" />
        <path d="M21.6 23.4h4.8L24 27z" fill="#f2a33a" />
      </g>
      <path d="M8.5 29.5h31C38 37 32 41 24 41S10 37 8.5 29.5z" fill="#d9b483" />
      <path d="M12 33.500c8 2 16-1.5 25-.5M14.5 37c6 1.5 12-1 19-.5" fill="none" stroke="#a87c48" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

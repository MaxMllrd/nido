type Props = {
  emoji: string
  nom: string
  detail: string
  place: string
  pris: boolean
  attente: boolean
  bloque: boolean
  onClick: () => void
  onPlus: () => void
}

/** Au magasin : une grande ligne à cocher d'une main ; le bouton de droite ouvre le produit. */
export function Ligne({ emoji, nom, detail, place, pris, attente, bloque, onClick, onPlus }: Props) {
  return (
    <div className={`ligne${pris ? ' pris' : ''}`}>
      <button className="corps" onClick={onClick} disabled={bloque} aria-label={`${nom}${detail ? `, ${detail}` : ''} : ${pris ? 'pris' : 'à prendre'}`}>
        <span className="case" aria-hidden>{pris ? '✓' : ''}</span>
        <span className="mots">
          <b>{nom}</b>
          {(detail || place || attente) && <small>{[detail, place && `📍 ${place}`, attente && 'vérifie…'].filter(Boolean).join(' · ')}</small>}
        </span>
        <span className="emoji" aria-hidden>{emoji}</span>
      </button>
      <button className="plus" onClick={onPlus} aria-label={`Détail de ${nom}`}>⋯</button>
    </div>
  )
}

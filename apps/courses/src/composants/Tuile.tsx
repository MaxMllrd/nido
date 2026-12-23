import type { CSSProperties } from 'react'

type Props = {
  emoji: string
  nom: string
  detail?: string
  teinte: number
  /** liste : à prendre ; pris : dans le chariot ; dispo : proposé, pas dans la liste. */
  etat: 'liste' | 'pris' | 'dispo'
  ligne?: boolean
  place?: string
  recette?: string
  attente?: boolean
  bloque?: boolean
  onClick: () => void
  onPlus?: () => void
  plus?: string
  titrePlus?: string
}

/** Un produit : une touche pour l'ajouter ou le prendre, le petit bouton du coin pour le détail. */
export function Tuile({ emoji, nom, detail, teinte, etat, ligne, place, recette, attente, bloque, onClick, onPlus, plus = '⋯', titrePlus }: Props) {
  const action = etat === 'liste' ? 'à prendre' : etat === 'pris' ? 'pris' : 'ajouter'
  return (
    <div className={`${ligne ? 'ligne-article' : 'tuile'} ${etat}`} style={{ '--t': teinte } as CSSProperties}>
      <button className="corps" onClick={onClick} disabled={bloque} aria-label={`${nom}${detail ? `, ${detail}` : ''} : ${action}`}>
        {ligne && <span className="case" aria-hidden>{etat === 'pris' ? '✓' : ''}</span>}
        <span className="emoji" aria-hidden>{emoji}</span>
        <span className="mots">
          <b>{nom}</b>
          {detail && <small>{detail}</small>}
          {place && <small className="place">📍 {place}</small>}
          {attente && <small className="attente-ia">✨ vérifie…</small>}
        </span>
        {recette && <span className="signe" title={`Pour : ${recette}`} aria-hidden>🍳</span>}
      </button>
      {onPlus && <button className="plus" onClick={onPlus} aria-label={titrePlus ?? `Détail de ${nom}`}>{plus}</button>}
    </div>
  )
}

import type { CSSProperties } from 'react'

type Props = {
  emoji: string
  nom: string
  detail?: string
  teinte: number
  /** liste : déjà dans la liste (en couleur) ; dispo : proposé (blanc, avec un +). */
  etat: 'liste' | 'dispo'
  /** Ce que fait une touche. */
  action: 'ouvrir' | 'ajouter' | 'enlever' | 'oublier'
  attente?: boolean
  onClick: () => void
}
const SIGNES = { ouvrir: '', ajouter: '+', enlever: '✓', oublier: '✕' }
const DIRE = { ouvrir: 'modifier', ajouter: 'ajouter', enlever: 'dans la liste, enlever', oublier: 'oublier' }

/** Un produit. Une seule touche possible, et le petit signe du coin dit ce qu'elle fait. */
export function Tuile({ emoji, nom, detail, teinte, etat, action, attente, onClick }: Props) {
  return (
    <button className={`tuile ${etat} ${action}`} style={{ '--t': teinte } as CSSProperties} onClick={onClick} aria-label={`${nom}${detail ? `, ${detail}` : ''} : ${DIRE[action]}`}>
      {SIGNES[action] && <span className="signe" aria-hidden>{SIGNES[action]}</span>}
      <span className="emoji" aria-hidden>{emoji}</span>
      <b>{nom}</b>
      {attente ? <small className="attente-ia">vérifie…</small> : detail && <small>{detail}</small>}
    </button>
  )
}

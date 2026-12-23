import { regler, useReglagesSons } from '../noyau/sons'

/** Coupe ou remet tout le son (effets et musique). */
export function BoutonSon() {
  const { son } = useReglagesSons()
  return (
    <button type="button" className="btn doux petit bouton-son" aria-pressed={!son} aria-label={son ? 'Couper le son' : 'Remettre le son'} title={son ? 'Couper le son' : 'Remettre le son'}
      onClick={() => regler({ son: !son })}>{son ? '🔊' : '🔇'}</button>
  )
}
/** La musique seule, en gardant les effets. */
export function BoutonMusique() {
  const { son, musique } = useReglagesSons()
  const oui = son && musique
  return (
    <button type="button" className="btn doux petit" aria-pressed={oui} onClick={() => regler(oui ? { musique: false } : { son: true, musique: true })}>
      🎵 Musique : {oui ? 'oui' : 'non'}
    </button>
  )
}

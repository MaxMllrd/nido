import { useEffect, useState } from 'react'

export const INACTIF = 15 * 60_000
export const CACHE = 5 * 60_000

/**
 * Referme la mémoire après 15 minutes sans toucher l'écran ou 5 minutes hors de l'appli, et masque l'écran dès qu'on la
 * quitte (aperçu du sélecteur d'applis). Les minuteries dorment en arrière-plan sur iPhone : on compare donc des heures.
 */
export function useVerrou(ouvert: boolean, verrouiller: () => void): boolean {
  const [voile, setVoile] = useState(false)
  useEffect(() => {
    if (!ouvert) return
    let dernier = Date.now()
    let cache = 0
    const verifier = () => {
      const t = Date.now()
      if (t - dernier >= INACTIF || (cache && t - cache >= CACHE)) verrouiller()
    }
    const touche = () => {
      verifier()
      dernier = Date.now()
    }
    const visibilite = () => {
      if (document.visibilityState === 'hidden') {
        cache = Date.now()
        setVoile(true)
      } else {
        verifier()
        cache = 0
        setVoile(false)
      }
    }
    const minuterie = setInterval(verifier, 5_000)
    document.addEventListener('visibilitychange', visibilite)
    window.addEventListener('pointerdown', touche, true)
    window.addEventListener('keydown', touche, true)
    // Page gardée en mémoire par le navigateur puis rouverte : on repart mémoire fermée.
    window.addEventListener('pagehide', verrouiller)
    return () => {
      clearInterval(minuterie)
      document.removeEventListener('visibilitychange', visibilite)
      window.removeEventListener('pointerdown', touche, true)
      window.removeEventListener('keydown', touche, true)
      window.removeEventListener('pagehide', verrouiller)
      setVoile(false)
    }
  }, [ouvert, verrouiller])
  return voile
}

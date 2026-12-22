import { useCallback, useRef, useState } from 'react'

export const euros = (centimes: number, signe = false) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', signDisplay: signe ? 'exceptZero' : 'auto' }).format(centimes / 100)

const dateLocale = (iso: string) => new Date(`${iso}T12:00:00Z`)
export const jourLong = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dateLocale(iso))
export const jourCourt = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(dateLocale(iso))
export const nomMois = (mois: string) =>
  new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dateLocale(`${mois}-01`))

export const Chargement = () => <p className="bq-attente" role="status">Chargement…</p>

export function Erreur({ texte, onReessayer }: { texte: string; onReessayer?: () => unknown }) {
  return (
    <div className="bq-erreur" role="alert">
      <p>{texte}</p>
      {onReessayer && <button type="button" className="bq-lien" onClick={() => void onReessayer()}>Réessayer</button>}
    </div>
  )
}

/** Lance une action une seule fois à la fois, et garde son message d'erreur. */
export function useAction() {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const enCours = useRef(false)
  const lancer = useCallback(async (f: () => Promise<unknown>) => {
    if (enCours.current) return
    enCours.current = true
    setOccupe(true)
    setErreur(null)
    try {
      await f()
    } catch (e) {
      setErreur((e as Error).message)
    } finally {
      enCours.current = false
      setOccupe(false)
    }
  }, [])
  return { occupe, erreur, lancer }
}

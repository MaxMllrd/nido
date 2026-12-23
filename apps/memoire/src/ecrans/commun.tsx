import { useCallback, useRef, useState } from 'react'

const memeAnnee = (d: Date) => d.getFullYear() === new Date().getFullYear()
export const jour = (iso: string) => {
  const d = new Date(iso)
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', ...(!memeAnnee(d) && { year: 'numeric' }) }).format(d)
}
export const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`

export const Chargement = () => <p className="mm-attente" role="status">Chargement…</p>

export function Erreur({ texte, onReessayer }: { texte: string; onReessayer?: () => unknown }) {
  return (
    <div className="mm-erreur" role="alert">
      <p>{texte}</p>
      {onReessayer && <button type="button" className="mm-lien" onClick={() => void onReessayer()}>Réessayer</button>}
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

import { useEffect, useRef, type ReactNode } from 'react'

/** Fenêtre qui monte du bas sur téléphone, au centre sur ordinateur. Échap, ✕ ou un clic à côté la ferment. */
export function Feuille({ titre, fermer, children }: { titre: string; fermer: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} className="feuille" aria-label={titre} onCancel={(e) => { e.preventDefault(); fermer() }} onMouseDown={(e) => e.target === ref.current && fermer()}>
      <div className="feuille-corps">
        <div className="titre">
          <h2>{titre}</h2>
          <button className="rond" onClick={fermer} aria-label="Fermer">✕</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

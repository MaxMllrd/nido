import { useState } from 'react'
import type { Fiche } from '../lib/fiches'

type Envoi = Pick<Fiche, 'id' | 'titre' | 'contenu'>
/** Ce que Recettes sait de Nido Courses. */
export type PontCourses = {
  pret: boolean
  injoignable: boolean
  listes: { id: string; nom: string }[]
  liste: string
  choisirListe: (id: string) => void
  /** Nombre de personnes si la recette est déjà dans la liste visée, sinon null. */
  personnes: (fiche: string) => number | null
  envoyer: (fiche: Envoi, personnes: number) => Promise<unknown>
  retirer: (fiche: string) => Promise<unknown>
}

/** « Envoyer dans Courses » : les ingrédients de la recette, pour le nombre de personnes affiché. */
export function VersCourses({ fiche, personnes, pont }: { fiche: Envoi; personnes: number; pont: PontCourses }) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState('')
  const deja = pont.personnes(fiche.id)
  const pour = (n: number) => `${n} personne${n > 1 ? 's' : ''}`
  const lancer = async (action: () => Promise<unknown>) => {
    setOccupe(true)
    setErreur('')
    try {
      await action()
    } catch (e) {
      console.warn('[recettes] envoi dans Courses impossible', e)
      setErreur("La liste n'a pas pu être modifiée. Vérifie ta connexion et réessaie.")
    } finally {
      setOccupe(false)
    }
  }

  return (
    <section className="vers-courses" aria-label="Envoyer dans Courses">
      {deja !== null && <p aria-live="polite"><b>✓ Dans Courses</b> pour {pour(deja)}</p>}
      {deja !== personnes && (
        <button className="principal" disabled={occupe || !pont.pret} onClick={() => void lancer(() => pont.envoyer(fiche, personnes))}>
          {occupe ? 'Envoi…' : deja === null ? '🛒 Envoyer dans Courses' : `Passer à ${pour(personnes)}`}
        </button>
      )}
      {deja !== null && <a className="bouton" href="/courses/">Ouvrir Courses</a>}
      {deja !== null && <button className="lien danger" disabled={occupe} onClick={() => void lancer(() => pont.retirer(fiche.id))}>Retirer</button>}
      {pont.listes.length > 1 && (
        <label>
          Liste
          <select value={pont.liste} disabled={occupe} onChange={(e) => pont.choisirListe(e.target.value)}>
            {pont.listes.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
          </select>
        </label>
      )}
      {pont.injoignable && <p className="discret">Courses ne répond pas pour le moment.</p>}
      {erreur && <p className="erreur" role="alert">{erreur}</p>}
    </section>
  )
}

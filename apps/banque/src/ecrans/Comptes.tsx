import { useState } from 'react'
import { SUJET } from '../Banque'
import { supprimerCompte, type Donnees, type Session } from '../coeur/depot'
import { apresEcriture } from '../lib/serveur'
import { Erreur, useAction } from './commun'

/** Les comptes d'un coffre, avec leur suppression. */
export function Comptes({ session, donnees }: { session: Session; donnees: Donnees }) {
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const { occupe, erreur, lancer } = useAction()
  return (
    <>
      <h2>Comptes</h2>
      <ul className="bq-liste">
        {donnees.comptes.map((c) => (
          <li key={c.id}>
            <span><b>{c.nom}</b></span>
            <button type="button" className="bq-lien danger" disabled={occupe} onClick={() => aConfirmer === c.id
              ? void lancer(async () => { try { await apresEcriture(() => supprimerCompte(session, c.id), SUJET) } finally { setAConfirmer(null) } })
              : setAConfirmer(c.id)}>{aConfirmer === c.id ? 'Confirmer : tout supprimer' : 'Supprimer'}</button>
          </li>
        ))}
      </ul>
      {!donnees.comptes.length && <p className="bq-note">Aucun compte pour l’instant.</p>}
      {erreur && <Erreur texte={erreur} />}
    </>
  )
}

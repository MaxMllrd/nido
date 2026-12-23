import { useState } from 'react'
import type { Local } from '../coeur/local'
import { Erreur, pluriel, useAction } from './commun'

/** Se déconnecter efface la copie de cet appareil : on prévient s'il reste des notes que le serveur n'a pas. */
export function Sortie({ local, onSortir }: { local: Local; onSortir: () => Promise<void> }) {
  const [aPerdre, setAPerdre] = useState(0)
  const { occupe, erreur, lancer } = useAction()
  return (
    <>
      {aPerdre > 0 && <Erreur texte={`${pluriel(aPerdre, 'changement')} pas encore sur le serveur : te déconnecter maintenant ${aPerdre > 1 ? 'les' : 'le'} perdrait. Attends que le serveur réponde.`} />}
      {erreur && <Erreur texte={erreur} />}
      <button type="button" className="mm-lien mm-discret" disabled={occupe} onClick={() => void lancer(async () => {
        const n = aPerdre ? 0 : (await local.attentes()).length
        if (n) setAPerdre(n)
        else await onSortir()
      })}>{aPerdre ? 'Me déconnecter et les perdre' : 'Me déconnecter'}</button>
    </>
  )
}

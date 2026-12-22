import { useState } from 'react'
import { cleDeBlocs, ouvrir, ouvrirAvecCode } from '../coeur/coffre'
import { passkeysIci, secretPasskey } from '../coeur/passkey'
import type { Coffre } from '../coeur/types'
import { Erreur, useAction } from './commun'

/** Rend la clé brute du coffre avec la clé d'accès de l'appareil. */
export async function ouvrirAvecPasskey(coffre: Coffre, utilisateur: string) {
  const { credential, secret } = await secretPasskey(coffre)
  const e = passkeysIci(coffre).find((x) => x.credential === credential)
  if (!e) throw new Error("Cette clé d'accès n'ouvre pas ce coffre.")
  return ouvrir(e, secret, utilisateur).catch(() => { throw new Error("Cette clé d'accès n'ouvre pas ce coffre.") })
}

export function Deverrouillage({ coffre, utilisateur, onOuvert, onSortir }: {
  coffre: Coffre; utilisateur: string; onOuvert: (cle: CryptoKey) => void; onSortir?: () => void
}) {
  const aPasskey = passkeysIci(coffre).length > 0
  const [parCode, setParCode] = useState(!aPasskey)
  const [saisie, setSaisie] = useState('')
  const { occupe, erreur, lancer } = useAction()
  const ouvrirPar = (f: () => Promise<Uint8Array<ArrayBuffer>>) => lancer(async () => {
    const brute = await f()
    const cle = await cleDeBlocs(brute)
    brute.fill(0)
    onOuvert(cle)
  })
  return (
    <main className="bq-seul">
      <h1>Nido Banque</h1>
      {parCode ? (
        <form onSubmit={(e) => { e.preventDefault(); void ouvrirPar(() => ouvrirAvecCode(coffre, saisie, utilisateur)) }}>
          {!aPasskey && <p>Aucune clé d’accès n’est enregistrée à cette adresse. Ouvre avec ton code, puis ajoute cet appareil dans les réglages.</p>}
          <label className="bq-champ">
            <span>Code de secours</span>
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required />
          </label>
          {erreur && <Erreur texte={erreur} />}
          <button className="bq-bouton" disabled={occupe}>Ouvrir</button>
          {aPasskey && <button type="button" className="bq-lien" onClick={() => setParCode(false)}>Utiliser Face ID</button>}
        </form>
      ) : (
        <section>
          <p>Ton coffre est fermé.</p>
          {erreur && <Erreur texte={erreur} />}
          <button type="button" className="bq-bouton" disabled={occupe} onClick={() => void ouvrirPar(() => ouvrirAvecPasskey(coffre, utilisateur))}>
            Ouvrir avec Face ID
          </button>
          <button type="button" className="bq-lien" onClick={() => setParCode(true)}>Utiliser le code de secours</button>
        </section>
      )}
      {onSortir && <button type="button" className="bq-lien bq-discret" onClick={onSortir}>Me déconnecter</button>}
    </main>
  )
}

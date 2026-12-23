import { useCallback, useEffect, useState } from 'react'
import { lire, type Session } from './coeur/depot'
import type { Retour } from './coeur/banques'
import type { Magasin } from './coeur/magasin'
import type { Relais } from './coeur/relais'
import type { Coffre } from './coeur/types'
import { useServeur } from './lib/serveur'
import { useVerrou } from './ecrans/verrou'
import { Banques, RetourEnAttente } from './ecrans/Banques'
import { Creation } from './ecrans/Creation'
import { Deverrouillage } from './ecrans/Deverrouillage'
import { Import } from './ecrans/Import'
import { Operations } from './ecrans/Operations'
import { Reglages } from './ecrans/Reglages'
import { Erreur, Chargement } from './ecrans/commun'
import './banque.css'

export const SUJET = 'banque'

/**
 * Tout le module bancaire. Il ne connaît ni l'appli qui l'accueille, ni Supabase : on lui donne un magasin.
 * `relais` (facultatif) ajoute la connexion aux banques, `retour` est ce que la banque a mis dans l'adresse au retour.
 * C'est ce composant qu'une autre appli affichera pour l'intégrer.
 */
export function Banque({ magasin, utilisateur, relais, retour = null, onRetourPris, onSortir }: {
  magasin: Magasin; utilisateur: string; relais?: Relais
  retour?: Retour | null; onRetourPris?: () => void; onSortir?: () => void
}) {
  const [coffre, setCoffre] = useState<Coffre | null | undefined>(undefined)
  const [erreur, setErreur] = useState<string | null>(null)
  const [cle, setCle] = useState<CryptoKey | null>(null)

  const relireCoffre = useCallback(async () => {
    try {
      setCoffre(await magasin.lireCoffre())
      setErreur(null)
    } catch (e) {
      setErreur((e as Error).message)
    }
  }, [magasin])
  useEffect(() => void relireCoffre(), [relireCoffre])

  const verrouiller = useCallback(() => setCle(null), [])
  const retourPris = useCallback(() => onRetourPris?.(), [onRetourPris])
  const voile = useVerrou(cle !== null, verrouiller)

  let ecran
  if (erreur) ecran = <Erreur texte={`Impossible de lire ton coffre : ${erreur}`} onReessayer={relireCoffre} />
  else if (coffre === undefined) ecran = <Chargement />
  else if (coffre === null) {
    ecran = <Creation magasin={magasin} utilisateur={utilisateur} onFini={async (k) => { await relireCoffre(); setCle(k) }} />
  } else if (!cle) {
    ecran = (
      <>
        {retour && <RetourEnAttente />}
        <Deverrouillage coffre={coffre} utilisateur={utilisateur} onOuvert={setCle} onSortir={onSortir} />
      </>
    )
  }
  else {
    ecran = (
      <Ouvert
        session={{ magasin, cle, utilisateur }} coffre={coffre} verrouiller={verrouiller}
        relais={relais} retour={retour} onRetourPris={retourPris}
        relireCoffre={relireCoffre} onEfface={async () => { setCle(null); await relireCoffre() }} onSortir={onSortir}
      />
    )
  }
  return <div className={`banque${voile ? ' voile' : ''}`}>{ecran}</div>
}

type Onglet = 'operations' | 'banques' | 'import' | 'reglages'

function Ouvert({ session, coffre, verrouiller, relais, retour, onRetourPris, relireCoffre, onEfface, onSortir }: {
  session: Session; coffre: Coffre; verrouiller: () => void
  relais?: Relais; retour: Retour | null; onRetourPris: () => void
  relireCoffre: () => Promise<void>; onEfface: () => Promise<void>; onSortir?: () => void
}) {
  const [onglet, setOnglet] = useState<Onglet>(relais && retour ? 'banques' : 'operations')
  const [visite, setVisite] = useState(0) // toucher un onglet repart de son début
  const { donnees, erreur, recharger } = useServeur(session.utilisateur, () => lire(session), { sujets: [SUJET] })
  return (
    <>
      <header className="bq-tete">
        <h1>Nido Banque</h1>
        <button type="button" className="bq-lien" onClick={verrouiller}>Verrouiller</button>
      </header>
      <main className="bq-page">
        {erreur ? <Erreur texte={`Mise à jour impossible : ${(erreur as Error).message}`} onReessayer={recharger} /> : null}
        {!donnees ? (erreur ? null : <Chargement />) : (
          <>
            {donnees.abimes > 0 && (
              <Erreur texte={`${donnees.abimes} partie(s) de ton historique ne peuvent pas être lues. Elles ont été abîmées ou modifiées hors de l'appli.`} />
            )}
            {onglet === 'operations' && (
              <Operations session={session} donnees={donnees} relais={relais} onImporter={() => setOnglet('import')} onConnecter={() => setOnglet('banques')} />
            )}
            {onglet === 'banques' && relais && (
              <Banques key={visite} session={session} donnees={donnees} relais={relais} retour={retour} onRetourPris={onRetourPris} onVoir={() => setOnglet('operations')} />
            )}
            {onglet === 'import' && <Import key={visite} session={session} donnees={donnees} onFini={() => setOnglet('operations')} />}
            {onglet === 'reglages' && (
              <Reglages session={session} relais={relais} coffre={coffre} donnees={donnees} relireCoffre={relireCoffre} onEfface={onEfface} onSortir={onSortir} />
            )}
          </>
        )}
      </main>
      <nav className="bq-onglets" aria-label="Rubriques">
        {([['operations', 'Opérations'], ['banques', 'Banques'], ['import', 'Importer'], ['reglages', 'Réglages']] as const)
          .filter(([id]) => id !== 'banques' || relais).map(([id, nom]) => (
          <button key={id} type="button" aria-current={onglet === id ? 'page' : undefined} onClick={() => { setOnglet(id); setVisite((n) => n + 1) }}>{nom}</button>
        ))}
      </nav>
    </>
  )
}

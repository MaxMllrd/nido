import { useCallback, useEffect, useMemo, useState } from 'react'
import { lire, ouvrirSession, type Donnees, type Session } from './coeur/depot'
import type { Local } from './coeur/local'
import { HorsLigne, type Magasin } from './coeur/magasin'
import { BasePerdue, rendreLaBase, synchroniser } from './coeur/synchro'
import type { Coffre } from './coeur/types'
import { useServeur } from './lib/serveur'
import { Creation } from './ecrans/Creation'
import { Deverrouillage } from './ecrans/Deverrouillage'
import { Dialogue } from './ecrans/Dialogue'
import { Editeur, type Ouverte } from './ecrans/Editeur'
import { Notes } from './ecrans/Notes'
import { Reglages } from './ecrans/Reglages'
import { Sortie } from './ecrans/Sortie'
import { useVerrou } from './ecrans/verrou'
import { Chargement, Erreur, pluriel, useAction } from './ecrans/commun'
import './memoire.css'

const SUJET = 'memoire'

/** Toute la mémoire. Elle ne connaît ni Supabase ni la tour : on lui donne un magasin et la copie de l'appareil. */
export function Memoire({ magasin, local, durable, utilisateur, prenom, avecIa, onSortir }: {
  magasin: Magasin; local: Local; durable: boolean; utilisateur: string; prenom: string
  /** Le serveur propose un OpenCode par personne. */
  avecIa: boolean; onSortir: () => Promise<void>
}) {
  const [coffre, setCoffre] = useState<Coffre | null | undefined>(undefined)
  const [erreur, setErreur] = useState<string | null>(null)
  const [cle, setCle] = useState<CryptoKey | null>(null)

  /** La copie de l'appareil d'abord : l'écran de déverrouillage s'affiche tout de suite, même serveur éteint. */
  const relireCoffre = useCallback(async () => {
    setErreur(null)
    const garde = await local.lireCoffre().catch(() => null)
    if (garde) setCoffre(garde)
    try {
      const distant = await magasin.lireCoffre()
      if (distant) await local.garderCoffre(distant)
      if (distant || !garde) setCoffre(distant)
    } catch (e) {
      if (!garde) setErreur((e as Error).message)
    }
  }, [magasin, local])
  useEffect(() => void relireCoffre(), [relireCoffre])

  const verrouiller = useCallback(() => setCle(null), [])
  const voile = useVerrou(cle !== null, verrouiller)
  const session = useMemo(() => cle && ouvrirSession(utilisateur, magasin, local, cle), [cle, utilisateur, magasin, local])
  const sortie = <Sortie local={local} onSortir={onSortir} />

  let ecran
  if (erreur) ecran = <main className="mm-seul"><Erreur texte={`Impossible d’ouvrir ta mémoire : ${erreur}`} onReessayer={relireCoffre} />{sortie}</main>
  else if (coffre === undefined) ecran = <Chargement />
  else if (coffre === null) ecran = <Creation magasin={magasin} local={local} utilisateur={utilisateur} onDepose={relireCoffre} onFini={async (k) => { await relireCoffre(); setCle(k) }} />
  else if (!session) ecran = <Deverrouillage coffre={coffre} utilisateur={utilisateur} onOuvert={setCle} sortie={sortie} />
  else {
    ecran = (
      <Ouverture session={session} coffre={coffre} durable={durable} prenom={prenom} avecIa={avecIa} verrouiller={verrouiller} relireCoffre={relireCoffre}
        onEfface={async () => { await local.vider(); setCle(null); await relireCoffre() }} sortie={sortie} />
    )
  }
  return <div className={`memoire${voile ? ' voile' : ''}`}>{ecran}</div>
}

export type Vue = { nom: 'notes' } | { nom: 'reglages' } | { nom: 'demander' } | { nom: 'note'; ouverte: Ouverte }

function Ouverture({ session, coffre, durable, prenom, avecIa, verrouiller, relireCoffre, onEfface, sortie }: {
  session: Session; coffre: Coffre; durable: boolean; prenom: string; avecIa: boolean; verrouiller: () => void
  relireCoffre: () => Promise<void>; onEfface: () => Promise<void>; sortie: React.ReactNode
}) {
  const [vue, setVue] = useState<Vue>({ nom: 'notes' })
  const [souci, setSouci] = useState<Error | null>(null)
  const { donnees, erreur, recharger, remplacer } = useServeur<Donnees>(session.utilisateur, async () => {
    try {
      await synchroniser(session)
      setSouci(null)
    } catch (e) {
      setSouci(e as Error)
    }
    return lire(session)
  }, { sujets: [SUJET], periode: 60_000 })

  /** Après une écriture : l'écran montre tout de suite la copie de l'appareil, puis on l'envoie au serveur. */
  const change = useCallback(async () => {
    const d = await lire(session)
    remplacer(() => d)
    void recharger()
  }, [session, remplacer, recharger])
  useEffect(() => {
    void lire(session).then((d) => remplacer((avant) => avant ?? d)).catch(() => {})
    // Demande au navigateur de ne pas effacer cette copie quand il manque de place.
    void navigator.storage?.persist?.().catch(() => {})
  }, [session, remplacer])

  if (!donnees) return erreur ? <main className="mm-seul"><Erreur texte={(erreur as Error).message} onReessayer={recharger} /></main> : <Chargement />

  const avis = (
    <>
      {!durable && <Erreur texte="Ce navigateur ne garde rien (navigation privée ?). Reste en ligne pour que tes notes soient enregistrées." />}
      <Etat souci={souci} donnees={donnees} session={session} onReessayer={recharger} onRendu={change} />
    </>
  )
  if (vue.nom === 'note') {
    return <Editeur key={vue.ouverte.cle} session={session} donnees={donnees} ouverte={vue.ouverte} prenom={prenom} avis={avis} onChange={change} onFermer={() => setVue({ nom: 'notes' })} />
  }
  if (vue.nom === 'demander' && donnees.ia) {
    return <Dialogue session={session} donnees={donnees} ia={donnees.ia} onChange={change} onFermer={() => setVue({ nom: 'notes' })} />
  }
  if (vue.nom === 'reglages') {
    return (
      <Reglages avecIa={avecIa} session={session} coffre={coffre} donnees={donnees} avis={avis} onChange={change} relireCoffre={relireCoffre}
        onEfface={onEfface} onFermer={() => setVue({ nom: 'notes' })} sortie={sortie} />
    )
  }
  return <Notes donnees={donnees} prenom={prenom} avis={avis} onOuvrir={(ouverte) => setVue({ nom: 'note', ouverte })} onReglages={() => setVue({ nom: 'reglages' })} verrouiller={verrouiller}
    onDemander={avecIa && donnees.ia?.actif ? () => setVue({ nom: 'demander' }) : undefined} />
}

/** Une ligne, seulement quand il y a quelque chose à savoir. */
function Etat({ souci, donnees, session, onReessayer, onRendu }: {
  souci: Error | null; donnees: Donnees; session: Session; onReessayer: () => Promise<void>; onRendu: () => Promise<void>
}) {
  const { occupe, erreur, lancer } = useAction()
  const n = donnees.enAttente
  return (
    <>
      {donnees.abimes > 0 && <Erreur texte={`${pluriel(donnees.abimes, 'note')} ne ${donnees.abimes > 1 ? 'peuvent' : 'peut'} pas être lue${donnees.abimes > 1 ? 's' : ''} : abîmée ou modifiée hors de l’appli.`} />}
      {souci instanceof BasePerdue ? (
        <div className="mm-erreur" role="alert">
          <p>{souci.message} Les notes de cet appareil sont intactes.</p>
          <p>Si c’est un nouveau serveur, ou s’il a été réinstallé, envoie-les lui. Si tu as tout effacé ou quitté la base commune depuis un autre appareil, retire-la dans les réglages.</p>
          {erreur && <p>{erreur}</p>}
          <button type="button" className="mm-lien" disabled={occupe} onClick={() => void lancer(async () => { try { await rendreLaBase(session, souci.espace) } finally { await onRendu() } })}>Envoyer mes notes à ce serveur</button>
        </div>
      ) : souci instanceof HorsLigne ? (
        <p className="mm-etat" role="status">Serveur injoignable. {n ? `${pluriel(n, 'changement')} partir${n > 1 ? 'ont' : 'a'} dès qu’il répondra.` : 'Tu peux lire et écrire quand même.'}</p>
      ) : souci ? <Erreur texte={`Tes notes sont sur cet appareil, mais pas encore sur le serveur : ${souci.message}`} onReessayer={onReessayer} /> : null}
    </>
  )
}

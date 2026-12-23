import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { lire, ouvrirSession, type Donnees, type Session } from './coeur/depot'
import type { Local } from './coeur/local'
import { HorsLigne, type Magasin } from './coeur/magasin'
import { BasePerdue, rendreLaBase, synchroniser } from './coeur/synchro'
import { oublierPassages } from './coeur/passages'
import type { Coffre } from './coeur/types'
import { useServeur } from './lib/serveur'
import { Avatar, NOM } from './ecrans/Avatar'
import { Creation } from './ecrans/Creation'
import { Deverrouillage } from './ecrans/Deverrouillage'
import { Dialogue } from './ecrans/Dialogue'
import { Editeur, type Ouverte } from './ecrans/Editeur'
import { Icone } from './ecrans/icones'
import { Notes, type Lieu } from './ecrans/Notes'
import { Organiser } from './ecrans/Organiser'
import { MonIa, Reglages } from './ecrans/Reglages'
import { Sortie } from './ecrans/Sortie'
import { useVerrou } from './ecrans/verrou'
import { Chargement, Erreur, pluriel, useAction } from './ecrans/commun'
import './memoire.css'

const SUJET = 'memoire'

/** Sur ordinateur, la liste et la note côte à côte ; sinon, un écran à la fois. */
const GRAND = matchMedia('(min-width: 1000px)')
const useGrand = () => useSyncExternalStore((f) => { GRAND.addEventListener('change', f); return () => GRAND.removeEventListener('change', f) }, () => GRAND.matches)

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

  const verrouiller = useCallback(() => { oublierPassages(); setCle(null) }, [])
  const voile = useVerrou(cle !== null, verrouiller)
  const session = useMemo(() => cle && ouvrirSession(utilisateur, magasin, local, cle), [cle, utilisateur, magasin, local])
  const sortie = <Sortie local={local} onSortir={onSortir} />

  let ecran
  if (erreur) ecran = <main className="mm-seul"><Erreur texte={`Impossible d’ouvrir ta mémoire : ${erreur}`} onReessayer={relireCoffre} />{sortie}</main>
  else if (coffre === undefined) ecran = <Chargement />
  else if (coffre === null) ecran = <Creation magasin={magasin} local={local} utilisateur={utilisateur} onDepose={relireCoffre} onFini={async (k) => { await relireCoffre(); setCle(k) }} />
  else if (!session) ecran = <Deverrouillage magasin={magasin} coffre={coffre} utilisateur={utilisateur} relireCoffre={relireCoffre} onOuvert={setCle} sortie={sortie} />
  else {
    ecran = (
      <Ouverture session={session} coffre={coffre} durable={durable} prenom={prenom} avecIa={avecIa} verrouiller={verrouiller} relireCoffre={relireCoffre}
        onEfface={async () => { await local.vider(); setCle(null); await relireCoffre() }} sortie={sortie} />
    )
  }
  return <div className={`memoire${voile ? ' voile' : ''}`}>{ecran}</div>
}

export type Vue = { nom: 'notes' } | { nom: 'reglages' } | { nom: 'organiser' } | { nom: 'note'; ouverte: Ouverte }

function Ouverture({ session, coffre, durable, prenom, avecIa, verrouiller, relireCoffre, onEfface, sortie }: {
  session: Session; coffre: Coffre; durable: boolean; prenom: string; avecIa: boolean; verrouiller: () => void
  relireCoffre: () => Promise<void>; onEfface: () => Promise<void>; sortie: React.ReactNode
}) {
  const [vue, setVue] = useState<Vue>({ nom: 'notes' })
  const [onglet, setOnglet] = useState<'memoire' | 'plume'>('memoire')
  const [lieu, setLieu] = useState<Lieu>({ base: 'tout', dossier: '' })
  const [souci, setSouci] = useState<Error | null>(null)
  const grand = useGrand()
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

  // Chaque écran garde sa hauteur : ouvrir Plume depuis le bas des réglages ne doit pas en cacher le haut.
  const lieuEcran = onglet === 'plume' ? 'plume' : vue.nom
  const hauteurs = useRef({ ici: lieuEcran as string, notes: 0 })
  useEffect(() => {
    const noter = () => { if (hauteurs.current.ici === 'notes') hauteurs.current.notes = scrollY }
    addEventListener('scroll', noter, { passive: true })
    return () => removeEventListener('scroll', noter)
  }, [])
  useLayoutEffect(() => {
    if (hauteurs.current.ici === lieuEcran) return
    hauteurs.current.ici = lieuEcran
    scrollTo({ top: lieuEcran === 'notes' ? hauteurs.current.notes : 0 })
  }, [lieuEcran])

  if (!donnees) return erreur ? <main className="mm-seul"><Erreur texte={(erreur as Error).message} onReessayer={recharger} /></main> : <Chargement />

  const avis = (
    <>
      {!durable && <Erreur texte="Ce navigateur ne garde rien (navigation privée ?). Reste en ligne pour que tes notes soient enregistrées." />}
      <Etat souci={souci} donnees={donnees} session={session} onReessayer={recharger} onRendu={change} />
    </>
  )
  const retour = () => setVue({ nom: 'notes' })
  const editeur = vue.nom === 'note' && <Editeur key={vue.ouverte.cle} session={session} donnees={donnees} ouverte={vue.ouverte} prenom={prenom} avis={grand ? null : avis} avecFichiers={avecIa}
    onChange={change} onFermer={retour} />
  const ouvrirNote = (id: string) => {
    for (const b of [donnees.perso, ...(donnees.commun ? [donnees.commun] : [])]) {
      const note = b.notes.find((n) => n.id === id && !n.supprimeeLe)
      if (note) { setVue({ nom: 'note', ouverte: { cle: id, note, espace: b.espace, neuve: false } }); setOnglet('memoire'); return }
    }
  }

  let memoire
  if (editeur && !grand) memoire = editeur
  else if (vue.nom === 'reglages') {
    memoire = <Reglages avecIa={avecIa} session={session} coffre={coffre} donnees={donnees} avis={avis} onChange={change} relireCoffre={relireCoffre} onEfface={onEfface} onFermer={retour} sortie={sortie} />
  } else if (vue.nom === 'organiser') {
    memoire = <Organiser session={session} donnees={donnees} depart={lieu.base === 'commun' ? 'commun' : 'perso'} onChange={change} onFermer={retour} />
  } else {
    const notes = <Notes donnees={donnees} avecFichiers={avecIa} ouverte={vue.nom === 'note' ? vue.ouverte.cle : undefined} prenom={prenom} avis={avis} lieu={lieu} setLieu={setLieu}
      onOuvrir={(ouverte) => setVue({ nom: 'note', ouverte })} onReglages={() => setVue({ nom: 'reglages' })} onOrganiser={() => setVue({ nom: 'organiser' })} verrouiller={verrouiller} />
    memoire = grand ? (
      <div className="mm-deux">
        <aside>{notes}</aside>
        <div>{editeur || <section className="mm-vide"><Avatar couleur={donnees.ia?.couleur} rond={false} /><p>Choisis une note, ou écris-en une nouvelle.</p></section>}</div>
      </div>
    ) : notes
  }
  const nom = donnees.ia?.nom ?? NOM
  // Sur téléphone, écrire une note prend tout l'écran.
  const seul = Boolean(editeur) && !grand && onglet === 'memoire'
  return (
    <div className={`mm-appli${seul ? ' seul' : ''}`}>
      {!seul && (
        <nav className="mm-onglets" aria-label="Onglets">
          <button type="button" aria-current={onglet === 'memoire' ? 'page' : undefined} onClick={() => (onglet === 'memoire' ? retour() : setOnglet('memoire'))}><Icone nom="cahier" />Mémoire</button>
          <button type="button" aria-current={onglet === 'plume' ? 'page' : undefined} onClick={() => setOnglet('plume')}><Avatar couleur={donnees.ia?.couleur} />{nom}</button>
        </nav>
      )}
      {/* Les deux restent en place : on passe de l'un à l'autre sans perdre une question à moitié tapée. */}
      <div hidden={onglet !== 'memoire'}>{memoire}</div>
      <div hidden={onglet !== 'plume'}>
        {donnees.ia?.actif && avecIa
          ? <Dialogue session={session} donnees={donnees} ia={donnees.ia} visible={onglet === 'plume'} onChange={change} onOuvrir={ouvrirNote} />
          : (
            <main className="mm-page mm-reglages mm-relier">
              <Avatar couleur={donnees.ia?.couleur} rond={false} />
              <h1 className="mm-grand">{nom} t’attend</h1>
              <MonIa session={session} donnees={donnees} avecIa={avecIa} onChange={change} />
            </main>
          )}
      </div>
    </div>
  )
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

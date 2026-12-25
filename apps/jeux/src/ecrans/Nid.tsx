import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Etat } from '../jeux/nid/logique'
import { Vue, type SouvenirDate } from '../jeux/nid/Vue'
import { messageErreur } from '../lib/salons'
import { Foyer } from '../noyau/foyer'
import type { Reseau } from '../noyau/reseau'
import type { Role } from '../noyau/types'
import { BoutonSon } from './BoutonsSon'
import { Papote } from './Papote'

type Props = {
  qui: Role; moi: string; autre: string
  reseau: () => Reseau
  lire: () => Promise<Etat | null>
  sauver: (e: Etat) => Promise<boolean>
  album: () => Promise<SouvenirDate[]>
  inviter: () => Promise<unknown>
  arrive: () => void
  quitter: () => void
}

/** « Notre nid » : le foyer du duo, qui continue d'une fois sur l'autre. */
export function Nid(props: Props) {
  const p = useRef(props)
  p.current = props
  const [foyer, setFoyer] = useState<Foyer | null>(null)
  useEffect(() => {
    const f = new Foyer({ reseau: () => p.current.reseau(), qui: p.current.qui, lire: () => p.current.lire(), sauver: (e) => p.current.sauver(e) })
    if (import.meta.env.DEV) (window as unknown as { __foyer: Foyer }).__foyer = f // pour les tests automatiques en local
    setFoyer(f)
    // Page cachée : on range et on laisse la main à l'autre appareil, puis on reprend au retour.
    const vue = () => (document.visibilityState === 'hidden' ? f.fermer() : f.ouvrir())
    document.addEventListener('visibilitychange', vue)
    addEventListener('pagehide', f.fermer)
    return () => { document.removeEventListener('visibilitychange', vue); removeEventListener('pagehide', f.fermer); f.detruire() }
  }, [])
  return foyer ? <Dedans {...props} foyer={foyer} /> : <p className="attente">Ouverture du nid…</p>
}

function Dedans({ foyer, qui, moi, autre, album, inviter, arrive, quitter }: Props & { foyer: Foyer }) {
  const { etat, statut, autreLa, mots, ailleurs, alerte, erreur } = useSyncExternalStore(foyer.abonner, foyer.lire)
  const [invite, setInvite] = useState(false)
  const lireAlbum = useRef(album)
  lireAlbum.current = album
  const albumFixe = useCallback(() => lireAlbum.current(), [])
  useEffect(() => { if (autreLa) arrive() }, [autreLa]) // eslint-disable-line react-hooks/exhaustive-deps
  const hors = statut !== 'ouvert'

  const tete = (
    <header className="salon-tete">
      <button className="btn doux petit" onClick={quitter}>‹ Jeux</button>
      <span className={`presence${!hors && autreLa ? ' la' : ''}`} role="status"><i />{hors ? 'Connexion…' : autreLa ? `${autre} est là` : `${autre} n’est pas là`}</span>
      {!hors && !autreLa && <button className="btn doux petit" disabled={invite} onClick={() => { setInvite(true); void inviter().catch(() => {}).finally(() => setTimeout(() => setInvite(false), 10_000)) }}>{invite ? 'Invité ✓' : 'Inviter'}</button>}
      <BoutonSon />
    </header>
  )
  if (ailleurs || erreur || !etat)
    return (
      <main className="accueil">{tete}
        {ailleurs ? <section className="carte centre"><h2>Le nid est ouvert ailleurs</h2><p>Il est ouvert sur un autre appareil ou un autre onglet avec ton compte.</p><button className="btn" onClick={foyer.reprendre}>Continuer ici</button></section>
          : erreur ? <section className="carte centre"><h2>Le nid n’a pas pu s’ouvrir</h2><p>{messageErreur(new Error(erreur))} Votre partie n’a pas bougé.</p><button className="btn" onClick={foyer.reprendre}>Réessayer</button></section>
            : <p className="attente">Ouverture du nid…</p>}
      </main>
    )
  return (
    <>
      <Vue etat={etat} moi={qui} temps={foyer.temps} agir={foyer.agir} noms={[moi, autre]} autreLa={autreLa} album={albumFixe} garder={foyer.garder} tete={tete} />
      {(hors || alerte) && <p className="nid-coupure" role="status">{hors ? 'Reconnexion… Le temps est arrêté.' : 'La sauvegarde n’est pas passée. Nouvel essai dans un instant.'}</p>}
      {autreLa && <Papote mots={mots} qui={qui} nom={autre} dire={foyer.dire} />}
    </>
  )
}

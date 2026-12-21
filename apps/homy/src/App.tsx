import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { IconHome, IconPlus } from '@tabler/icons-react'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { mois as moisDe, type Portee } from './lib/budget'
import { charger, chargerFoyer, type Etat, type Foyer } from './lib/donnees'
import type { Ctx, Ecran } from './contexte'
import { Accueil } from './ecrans/Accueil'
import { Maison } from './ecrans/Maison'
import { Reels } from './ecrans/Reels'
import { Bienvenue } from './ecrans/Bienvenue'
import { Categorie } from './ecrans/Categorie'
import { Saisie } from './ecrans/Saisie'
import { EditerCategorie, Reglages } from './ecrans/Reglages'
import { MonGroupe } from './ecrans/Groupe'

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, forceRender] = useState(0)
  const [foyer, setFoyer] = useState<Foyer | null | undefined>(undefined)
  const [etat, setEtat] = useState<Etat | null>(null)
  const [erreur, setErreur] = useState('')
  const [ecran, setEcran] = useState<Ecran>({ nom: 'maison' })
  const [portee, setPortee] = useState<Portee>('commun')
  const [mois, setMois] = useState(() => moisDe(new Date()))

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    // Thème ou prénom changés dans les réglages du portail : on se redessine.
    const stop = kit()?.onChange(() => forceRender((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])

  const moi = session ? { user_id: session.user.id, nom: kit()?.displayName() || 'Moi' } : null

  // Le serveur est la source de vérité : chaque lecture remplace l'affichage par ses valeurs.
  // Si plusieurs lectures se croisent, seule la plus récente s'applique (pas de vieille valeur qui écrase une neuve).
  const derniere = useRef(0)
  const affiche = useRef('')
  const recharger = useCallback(async () => {
    if (!session) return
    const n = ++derniere.current
    try {
      const f = await chargerFoyer()
      const e = f ? await charger(f, mois, { user_id: session.user.id, nom: kit()?.displayName() || 'Moi' }) : null
      if (n !== derniere.current) return
      // On ne redessine que si le serveur dit autre chose que ce qui est affiché.
      const empreinte = JSON.stringify([f, e])
      if (empreinte !== affiche.current) {
        affiche.current = empreinte
        setFoyer(f)
        setEtat(e)
      }
      setErreur('')
    } catch (e) {
      if (n === derniere.current) setErreur(`Impossible de charger le budget : ${(e as Error).message}`)
    }
  }, [session, mois])

  useEffect(() => { recharger() }, [recharger])
  // Vérification régulière : ce que l'autre a saisi apparaît au retour sur l'appli, au retour du réseau,
  // et toutes les 20 s tant que l'appli est visible.
  useEffect(() => {
    const f = () => document.visibilityState === 'visible' && recharger()
    document.addEventListener('visibilitychange', f)
    window.addEventListener('focus', f)
    window.addEventListener('online', f)
    const minuteur = setInterval(f, 20_000)
    return () => {
      document.removeEventListener('visibilitychange', f)
      window.removeEventListener('focus', f)
      window.removeEventListener('online', f)
      clearInterval(minuteur)
    }
  }, [recharger])

  const aller = (e: Ecran) => { setEcran(e); window.scrollTo(0, 0) }

  if (session === undefined) return <p className="page muted">Chargement…</p>
  if (session === null || !moi) {
    kit()?.login() // page de connexion du portail, puis retour ici
    return <p className="page muted">Connexion via Nido…</p>
  }
  if (erreur && !etat) return <div className="page"><p className="erreur">{erreur}</p><button className="bouton" onClick={recharger}>Réessayer</button></div>
  if (foyer === undefined) return <p className="page muted">Chargement…</p>
  if (foyer === null || !etat) return <Bienvenue moi={moi} recharger={recharger} />

  const ctx: Ctx = { etat, moi, portee, setPortee, mois, setMois, aller, recharger }
  const nav = (
    <nav className="nav" aria-label="Navigation">
      <button aria-label="Accueil de Homy" onClick={() => aller({ nom: 'maison' })}><IconHome size={22} stroke={1.6} /></button>
      <button className="plus" aria-label="Ajouter une dépense" onClick={() => aller({ nom: 'saisie' })}><IconPlus size={24} stroke={2} /></button>
    </nav>
  )

  return (
    <>
      {erreur && <p className="page erreur" style={{ paddingBottom: 0 }}>{erreur}</p>}
      {ecran.nom === 'maison' && <Maison {...ctx} />}
      {ecran.nom === 'budget' && <Accueil {...ctx} />}
      {ecran.nom === 'categorie' && <Categorie {...ctx} id={ecran.id} />}
      {ecran.nom === 'saisie' && <Saisie {...ctx} categorie={ecran.categorie} depense={ecran.depense} />}
      {ecran.nom === 'reels' && <Reels {...ctx} id={ecran.id} an={ecran.an} />}
      {ecran.nom === 'reglages' && <Reglages {...ctx} />}
      {ecran.nom === 'groupe' && <MonGroupe {...ctx} />}
      {ecran.nom === 'editer' && <EditerCategorie {...ctx} id={ecran.id} pour={ecran.portee} />}
      {ecran.nom !== 'saisie' && ecran.nom !== 'maison' && nav}
    </>
  )
}

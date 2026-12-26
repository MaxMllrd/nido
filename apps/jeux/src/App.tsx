import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Accueil } from './ecrans/Accueil'
import { Echecs } from './ecrans/Echecs'
import { Nid } from './ecrans/Nid'
import { Salon } from './ecrans/Salon'
import { reseauSupabase } from './noyau/reseau'
import { kit } from './lib/nido'
import { messageErreur, invitationVue, lireAlbum, lireMonde, lireSalon, ouvrir, partenaires, sauverMonde, sauver, terminer, type Salon as TypeSalon } from './lib/salons'
import { supabase } from './lib/supabase'

const Tarot = lazy(() => import('./ecrans/Tarot').then((m) => ({ default: m.Tarot })))

/** #echecs, #tarot : seul contre l'ordinateur. #salon=<id> : un salon ouvert. #nid=<id> : le foyer de ce duo dans « Notre nid ». ?avec=<id> : ouvrir le salon avec cette personne (bouton « Jouer » du Social). */
const salonDansAdresse = () => /^#(?:salon|nid)=([0-9a-f-]{36})$/.exec(location.hash)?.[1] ?? null
const seulA = () => (['echecs', 'tarot'] as const).find((j) => location.hash === `#${j}`) ?? null
const auNid = () => location.hash.startsWith('#nid=')

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, redessiner] = useState(0)
  const [id, setId] = useState(salonDansAdresse)
  const [nid, setNid] = useState(auNid)
  const [seul, setSeul] = useState(seulA)
  const [salon, setSalon] = useState<TypeSalon | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => redessiner((n) => n + 1))
    const adresse = () => { setId(salonDansAdresse()); setNid(auNid()); setSeul(seulA()) }
    addEventListener('hashchange', adresse)
    return () => { data.subscription.unsubscribe(); stop?.(); removeEventListener('hashchange', adresse) }
  }, [])
  const uid = session?.user.id ?? null

  const aller = useCallback((s: string | null, jeu?: string | null) => {
    if (s) location.hash = `${jeu === 'nid' ? 'nid' : 'salon'}=${s}`
    else {
      history.pushState(null, '', location.pathname)
      setId(null)
      setSeul(null)
    }
  }, [])
  const rejoindre = useCallback(async (autre: string, jeu?: string) => {
    setErreur(null)
    try {
      aller(await ouvrir(autre, jeu), jeu)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [aller])

  useEffect(() => {
    if (!uid) return
    const avec = new URLSearchParams(location.search).get('avec')
    if (!avec) return
    history.replaceState(null, '', location.pathname + location.hash)
    if (!/^[0-9a-f-]{36}$/.test(avec)) return
    // Une invitation au nid mène au nid, les autres au salon.
    void partenaires().then((l) => l.find((p) => p.user_id === avec && p.invitation && p.jeu === 'nid')?.jeu ?? undefined, () => undefined).then((jeu) => rejoindre(avec, jeu))
  }, [uid, rejoindre])

  useEffect(() => {
    setSalon(null)
    if (!uid || !id) return
    let vivant = true
    lireSalon(id).then((s) => vivant && setSalon(s), (e) => { if (vivant) { setErreur(messageErreur(e)); aller(null) } })
    return () => { vivant = false }
  }, [uid, id, aller])

  if (session === undefined) return <p className="attente">Chargement…</p>
  if (session === null) {
    kit()?.login()
    return <p className="attente">Connexion via Nido…</p>
  }
  if (id && !salon) return <p className="attente">Ouverture du salon…</p>
  if (salon && nid)
    return (
      <Nid
        key={salon.id} qui={salon.hote ? 0 : 1} moi={kit()?.displayName() || 'Moi'} autre={salon.nom}
        reseau={() => reseauSupabase(supabase, salon.id, uid!, salon.autre, 'nid')}
        lire={() => lireMonde(salon.id)} sauver={(e) => sauverMonde(salon.id, e)} album={() => lireAlbum(salon.id)}
        inviter={() => ouvrir(salon.autre, 'nid')}
        arrive={() => void invitationVue(salon.id).catch(() => {})}
        quitter={() => aller(null)}
      />
    )
  if (salon)
    return (
      <Salon
        key={salon.id} salon={salon} moi={kit()?.displayName() || 'Moi'}
        reseau={() => reseauSupabase(supabase, salon.id, uid!, salon.autre)}
        sauver={(p) => sauver(salon.id, p)} terminer={(p) => terminer(salon.id, p)}
        arrive={() => void invitationVue(salon.id).catch(() => {})}
        relancer={() => ouvrir(salon.autre)}
        quitter={() => aller(null)}
        nid={() => { void ouvrir(salon.autre, 'nid').catch(() => {}); aller(salon.id, 'nid') }}
      />
    )
  if (seul === 'tarot') return <Suspense fallback={<p className="attente">On sort les cartes…</p>}><Tarot nom={kit()?.displayName() || 'Moi'} quitter={() => aller(null)} /></Suspense>
  if (seul) return <Echecs nom={kit()?.displayName() || 'Moi'} quitter={() => aller(null)} />
  return <Accueil uid={uid!} erreur={erreur} jouer={rejoindre} nid={(s) => aller(s, 'nid')} seul={(j) => { location.hash = j }} />
}

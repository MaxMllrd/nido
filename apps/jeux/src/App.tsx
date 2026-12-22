import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Accueil } from './ecrans/Accueil'
import { Echecs } from './ecrans/Echecs'
import { Salon } from './ecrans/Salon'
import { reseauSupabase } from './noyau/reseau'
import { kit } from './lib/nido'
import { messageErreur, invitationVue, lireSalon, ouvrir, sauver, terminer, type Salon as TypeSalon } from './lib/salons'
import { supabase } from './lib/supabase'

/** #echecs : seul contre l'ordinateur. #salon=<id> : un salon ouvert. ?avec=<id> : ouvrir le salon avec cette personne (bouton « Jouer » du Social). */
const salonDansAdresse = () => /^#salon=([0-9a-f-]{36})$/.exec(location.hash)?.[1] ?? null

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, redessiner] = useState(0)
  const [id, setId] = useState(salonDansAdresse)
  const [seul, setSeul] = useState(() => location.hash === '#echecs')
  const [salon, setSalon] = useState<TypeSalon | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => redessiner((n) => n + 1))
    const adresse = () => { setId(salonDansAdresse()); setSeul(location.hash === '#echecs') }
    addEventListener('hashchange', adresse)
    return () => { data.subscription.unsubscribe(); stop?.(); removeEventListener('hashchange', adresse) }
  }, [])
  const uid = session?.user.id ?? null

  const aller = useCallback((s: string | null) => {
    if (s) location.hash = `salon=${s}`
    else {
      history.pushState(null, '', location.pathname)
      setId(null)
      setSeul(false)
    }
  }, [])
  const rejoindre = useCallback(async (autre: string, jeu?: string) => {
    setErreur(null)
    try {
      aller(await ouvrir(autre, jeu))
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [aller])

  useEffect(() => {
    if (!uid) return
    const avec = new URLSearchParams(location.search).get('avec')
    if (!avec) return
    history.replaceState(null, '', location.pathname + location.hash)
    if (/^[0-9a-f-]{36}$/.test(avec)) void rejoindre(avec)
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
  if (salon)
    return (
      <Salon
        key={salon.id} salon={salon} moi={kit()?.displayName() || 'Moi'}
        reseau={() => reseauSupabase(supabase, salon.id, uid!, salon.autre)}
        sauver={(p) => sauver(salon.id, p)} terminer={(p) => terminer(salon.id, p)}
        arrive={() => void invitationVue(salon.id).catch(() => {})}
        relancer={() => ouvrir(salon.autre)}
        quitter={() => aller(null)}
      />
    )
  if (seul) return <Echecs nom={kit()?.displayName() || 'Moi'} quitter={() => aller(null)} />
  return <Accueil uid={uid!} erreur={erreur} jouer={rejoindre} seul={() => { location.hash = 'echecs' }} />
}

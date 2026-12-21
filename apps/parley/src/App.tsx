import { useEffect, useState, useCallback } from 'react'
import type { Session as AuthSession } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { Profile } from './lib/types'
import { StoreCtx, type Screen } from './lib/store'
import { Loading } from './components/ui'
import { seedScenariosIfEmpty } from './lib/seed'
import { kit, onPortalChange, portalIdentity } from './lib/ateliers'
import { Icon, type IconName } from './components/icons'
import Auth from './screens/Auth'
import Onboarding from './screens/Onboarding'
import Placement from './screens/Placement'
import Home from './screens/Home'
import Play from './screens/Play'
import Lexicon from './screens/Lexicon'
import Progress from './screens/Progress'
import ReviewScreen from './screens/Review'
import Interrogation from './games/Interrogation'
import Saboteur from './games/Saboteur'
import Survival from './games/Survival'
import { surveiller } from './lib/serveur'

const TABS: { name: 'home' | 'play' | 'lexicon' | 'progress'; label: string; ico: IconName }[] = [
  { name: 'home', label: 'Accueil', ico: 'home' },
  { name: 'play', label: 'Jouer', ico: 'play' },
  { name: 'lexicon', label: 'Lexique', ico: 'book' },
  { name: 'progress', label: 'Progrès', ico: 'chart' },
]

export default function App() {
  const [auth, setAuth] = useState<AuthSession | null | undefined>(undefined)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [nav, setNav] = useState(0)
  const [flashMsg, setFlashMsg] = useState<{ msg: string; error?: boolean } | null>(null)
  const [avatar, setAvatar] = useState('')

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setAuth(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!auth) { setProfile(null); return }
    const load = async () => {
      let { data } = await supabase.from('parley_profiles').select('*').eq('id', auth.user.id).maybeSingle()
      if (!data) {
        // Premier passage dans Parley avec le compte « Nido » : on crée le profil
        const meta = auth.user.user_metadata ?? {}
        const name = meta.display_name ?? meta.name ?? auth.user.email?.split('@')[0] ?? 'Joueur'
        const res = await supabase.from('parley_profiles').upsert({ id: auth.user.id, display_name: name }).select().single()
        data = res.data
      }
      if (data) { setProfile(data as Profile); seedScenariosIfEmpty(auth.user.id).catch(() => {}) }
    }
    load()
  }, [auth?.user.id])

  // Le serveur a raison : le profil (XP, série, niveau) est relu au retour sur l'appli, toutes les 3 min
  // et après une partie, pour afficher la vraie valeur même si elle a changé sur un autre appareil.
  const userId = auth?.user.id
  useEffect(() => {
    if (!userId) return
    let alive = true
    let premiere = true
    const s = surveiller(async () => {
      if (premiere) { premiere = false; return } // la première lecture est faite par load() ci-dessus
      const { data, error } = await supabase.from('parley_profiles').select('*').eq('id', userId).maybeSingle()
      if (error) throw error
      if (alive && data) setProfile((old) => (old && JSON.stringify(old) === JSON.stringify(data) ? old : (data as Profile)))
    }, { sujets: ['parley.profil'] })
    return () => { alive = false; s.arreter() }
  }, [userId])

  // Prénom et avatar choisis dans les réglages de « Nido » : on les reprend
  // (et on met à jour le nom du classement) à l'ouverture et à chaque changement.
  const profileId = profile?.id
  const displayName = profile?.display_name
  useEffect(() => {
    if (!profileId) return
    let alive = true
    const sync = async () => {
      const id = await portalIdentity(profileId)
      if (!alive || !id) return
      setAvatar(id.avatar)
      if (id.name && id.name !== displayName) {
        const { data } = await supabase.from('parley_profiles').update({ display_name: id.name }).eq('id', profileId).select().single()
        if (alive && data) setProfile(data as Profile)
      }
    }
    sync()
    const stop = onPortalChange(sync)
    return () => { alive = false; stop() }
  }, [profileId, displayName])

  const flash = useCallback((msg: string, error?: boolean) => {
    setFlashMsg({ msg, error })
    setTimeout(() => setFlashMsg(null), 3500)
  }, [])

  const go = useCallback((s: Screen) => { setScreen(s); setNav((n) => n + 1); window.scrollTo(0, 0) }, [])

  if (auth === undefined) return <div className="app"><Loading text="Chargement…" /></div>
  if (!auth) {
    // Sur le site : une seule page de connexion, celle du portail, qui ramène ici ensuite.
    const k = kit()
    if (k) { k.login(); return <div className="app"><Loading text="Connexion via Nido…" /></div> }
    return <div className="app"><Auth /></div>
  }
  if (!profile) return <div className="app"><Loading text="Préparation de ton profil…" /></div>

  const needsLevel = !profile.cefr_level
  const current: Screen = needsLevel && screen.name !== 'placement' ? { name: 'onboarding' } : screen
  const showTabs = ['home', 'play', 'lexicon', 'progress'].includes(current.name)

  return (
    <StoreCtx.Provider value={{ profile, setProfile, go, flash, avatar }}>
      <div className={`app ${showTabs ? 'with-tabs' : ''}`}>
        {flashMsg && <div className={`flash ${flashMsg.error ? 'error' : ''}`} role="status">{flashMsg.msg}</div>}
        <div key={nav} style={{ display: 'contents' }}>
        {current.name === 'onboarding' && <Onboarding />}
        {current.name === 'placement' && <Placement />}
        {current.name === 'home' && <Home />}
        {current.name === 'play' && <Play />}
        {current.name === 'lexicon' && <Lexicon />}
        {current.name === 'progress' && <Progress />}
        {current.name === 'review' && <ReviewScreen {...current} />}
        {current.name === 'game' && current.game === 'interrogation' && <Interrogation session={current.session} resume={current.resume} />}
        {current.name === 'game' && current.game === 'saboteur' && <Saboteur session={current.session} resume={current.resume} />}
        {current.name === 'game' && current.game === 'survival' && <Survival session={current.session} resume={current.resume} />}
        </div>
        {showTabs && (
          <nav className="tabbar" aria-label="Menu de Parley">
            <div className="tabbar-inner">
              {TABS.map((t) => (
                <button key={t.name} className={`tab ${current.name === t.name ? 'on' : ''}`} aria-current={current.name === t.name ? 'page' : undefined} onClick={() => go({ name: t.name })}>
                  <span className="ico"><Icon name={t.ico} /></span>{t.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </div>
    </StoreCtx.Provider>
  )
}

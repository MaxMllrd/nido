import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, forceRender] = useState(0)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    // Thème ou prénom changés dans les réglages du portail : on se redessine.
    const stop = kit()?.onChange(() => forceRender((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])

  if (session === undefined) return <p style={{ padding: 24 }}>Chargement…</p>
  if (session === null) {
    kit()?.login() // page de connexion du portail, puis retour ici
    return <p style={{ padding: 24 }}>Connexion via Nido…</p>
  }

  return (
    <main style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Bonjour {kit()?.displayName() ?? ''} 👋</h1>
      <p>Ton appli commence ici. Modifie <code>src/App.tsx</code>.</p>
    </main>
  )
}

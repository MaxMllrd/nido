import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Atelier } from './composants/Atelier'
import { Discussion } from './composants/Discussion'
import { statutAdmin, tourAllumee } from './lib/donnees'
import { kit } from './lib/nido'
import { useServeur } from './lib/serveur'
import { supabase } from './lib/supabase'

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, redessiner] = useState(0)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => redessiner((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])

  if (session === undefined) return <p className="attente">Chargement…</p>
  if (session === null) {
    kit()?.login()
    return <p className="attente">Connexion via Nido…</p>
  }
  return <Vues key={session.user.id} uid={session.user.id} />
}

/** « Coder » n'existe que pour l'admin ; la base refuse aussi tous les autres. */
function Vues({ uid }: { uid: string }) {
  const [code, setCode] = useState(() => location.hash.startsWith('#code'))
  const tour = useServeur('ia-tour', tourAllumee, { periode: 20_000 })
  const admin = useServeur(`ia-admin:${uid}`, statutAdmin)
  const aller = (vers: boolean) => { history.replaceState(null, '', vers ? '#code' : location.pathname); setCode(vers) }
  const onglets = admin.donnees?.membre ? (
    <nav className="onglets" aria-label="Discuter ou coder">
      <button aria-pressed={!code} onClick={() => aller(false)}>Discuter</button>
      <button aria-pressed={code} onClick={() => aller(true)}>Coder</button>
    </nav>
  ) : null
  if (code && admin.donnees?.membre) return <Atelier uid={uid} allumee={tour.donnees} doubleAuth={admin.donnees.ok} onglets={onglets} />
  if (code && !admin.pret) return <p className="attente">Chargement…</p>
  return <Discussion uid={uid} allumee={tour.donnees} onglets={onglets} />
}

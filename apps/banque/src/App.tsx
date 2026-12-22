import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Banque } from './Banque'
import { magasinSupabase } from './coeur/magasin'
import { Chargement } from './ecrans/commun'
import { CodeConnexion, Connexion } from './ecrans/Connexion'
import { supabase } from './lib/supabase'

/** L'habillage de la version séparée : connexion Nido et double authentification, puis le module. */
export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [niveau, setNiveau] = useState<string | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const jeton = session?.access_token
  const relire = useCallback(() => {
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data }) => setNiveau(data?.currentLevel ?? 'aal1'))
  }, [])
  useEffect(() => { if (jeton) relire(); else setNiveau(null) }, [jeton, relire])

  const utilisateur = session?.user.id
  const magasin = useMemo(() => (utilisateur ? magasinSupabase(supabase, utilisateur) : null), [utilisateur])
  const sortir = () => void supabase.auth.signOut({ scope: 'local' })

  if (session === undefined || (session && !niveau)) return <div className="banque"><Chargement /></div>
  if (!session || !magasin || !utilisateur) return <div className="banque"><Connexion /></div>
  if (niveau !== 'aal2') return <div className="banque"><CodeConnexion onOk={relire} onSortir={sortir} /></div>
  return <Banque key={utilisateur} magasin={magasin} utilisateur={utilisateur} onSortir={sortir} />
}

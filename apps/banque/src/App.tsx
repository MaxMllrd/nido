import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Banque } from './Banque'
import type { Retour } from './coeur/banques'
import { magasinSupabase } from './coeur/magasin'
import { relaisSupabase } from './coeur/relais'
import { RetourEnAttente } from './ecrans/Banques'
import { Chargement } from './ecrans/commun'
import { CodeConnexion, Connexion } from './ecrans/Connexion'
import { supabase } from './lib/supabase'

const relais = relaisSupabase(supabase)

/** Retour de la banque (?state=…&code=…) : lu une fois, puis retiré de l'adresse et de l'historique. */
function lireRetour(): Retour | null {
  const p = new URLSearchParams(location.search)
  const etat = p.get('state')
  if (location.search) history.replaceState(null, '', location.pathname)
  return etat ? { etat, code: p.get('code') ?? undefined } : null
}
const retourInitial = lireRetour()

/** L'habillage de la version séparée : connexion Nido et double authentification, puis le module. */
export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [retour, setRetour] = useState(retourInitial)
  const retourPris = useCallback(() => setRetour(null), [])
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

  const attente = retour && <RetourEnAttente />

  if (session === undefined || (session && !niveau)) return <div className="banque"><Chargement /></div>
  if (!session || !magasin || !utilisateur) return <div className="banque">{attente}<Connexion /></div>
  if (niveau !== 'aal2') return <div className="banque">{attente}<CodeConnexion onOk={relire} onSortir={sortir} /></div>
  return <Banque key={utilisateur} magasin={magasin} utilisateur={utilisateur} relais={relais} retour={retour} onRetourPris={retourPris} onSortir={sortir} />
}

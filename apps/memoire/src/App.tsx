import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Memoire } from './Memoire'
import { localIndexedDB, localMemoire, type Local } from './coeur/local'
import { HorsLigne, magasinSupabase } from './coeur/magasin'
import { Chargement } from './ecrans/commun'
import { CodeConnexion, Connexion, message } from './ecrans/Connexion'
import { CLE_SESSION, donnees, MAISON, supabase } from './lib/supabase'

/** Dernière personne connectée avec sa double authentification : sans réseau, on ouvre directement sa copie chiffrée. */
const DERNIER = 'memoire.dernier'
const PRENOM = 'memoire.prenom'

/** Sans réseau, supabase-js ne rend pas de session, mais la garde : on n'est déconnecté que si elle a disparu. */
const sessionGardee = () => localStorage.getItem(CLE_SESSION) !== null

const niveauActuel = async () => (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel ?? 'aal1'

async function verifierAcces(): Promise<void> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) {
    if (sessionGardee()) throw new HorsLigne()
    throw new Error('Tu n’es plus connecté à Nido. Reconnecte-toi.')
  }
  if ((await niveauActuel()) !== 'aal2') throw new Error('Il manque le code de vérification. Reconnecte-toi.')
}

const lireJeton = async () => {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Reconnecte-toi à Nido pour parler à ton IA.')
  return data.session.access_token
}

const confirmer = async (code: string) => {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) throw new Error(message(error.message))
  const facteur = data.totp.find((f) => f.status === 'verified')
  if (!facteur) throw new Error('Active d’abord la double authentification dans Nido, Réglages, Compte.')
  const r = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur.id, code })
  if (r.error) throw new Error(message(r.error.message))
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [niveau, setNiveau] = useState<string | null>(null)
  const [dernier, setDernier] = useState(() => localStorage.getItem(DERNIER))
  const [prenom, setPrenom] = useState(() => localStorage.getItem(PRENOM) ?? '')

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  const jeton = session?.access_token
  const relire = useCallback(() => void niveauActuel().then(setNiveau), [])
  useEffect(() => { if (jeton) relire(); else setNiveau(null) }, [jeton, relire])

  const connecte = session?.user.id
  const verifie = connecte && niveau === 'aal2'
  useEffect(() => {
    if (!verifie) return
    localStorage.setItem(DERNIER, connecte)
    setDernier(connecte)
    void supabase.from('portail_profiles').select('prenom').eq('user_id', connecte).maybeSingle().then(({ data, error }) => {
      if (error) return
      localStorage.setItem(PRENOM, data?.prenom ?? '')
      setPrenom(data?.prenom ?? '')
    })
  }, [verifie, connecte])

  const utilisateur = connecte ?? (dernier && sessionGardee() ? dernier : null)
  const [local, setLocal] = useState<{ de: string; copie: Local; durable: boolean } | null>(null)
  useEffect(() => {
    if (!utilisateur) return
    let vivant = true
    void localIndexedDB(utilisateur)
      .then((copie) => ({ de: utilisateur, copie, durable: true }), () => ({ de: utilisateur, copie: localMemoire(), durable: false }))
      .then((l) => { if (vivant) setLocal(l) })
    return () => { vivant = false }
  }, [utilisateur])
  const magasin = useMemo(() => (utilisateur ? magasinSupabase(donnees, utilisateur, verifierAcces, { jeton: lireJeton, confirmer }) : null), [utilisateur])

  const sortir = async () => {
    await local?.copie.vider()
    localStorage.removeItem(DERNIER)
    localStorage.removeItem(PRENOM)
    setDernier(null)
    setPrenom('')
    await supabase.auth.signOut({ scope: 'local' })
    localStorage.removeItem(CLE_SESSION)
    setSession(null)
  }

  if (!utilisateur) return <div className="memoire">{session === undefined ? <Chargement /> : <Connexion />}</div>
  if (connecte && niveau && niveau !== 'aal2') return <div className="memoire"><CodeConnexion onOk={relire} onSortir={() => void sortir()} /></div>
  if ((connecte && !niveau && connecte !== dernier) || !magasin || local?.de !== utilisateur) return <div className="memoire"><Chargement /></div>
  return <Memoire key={utilisateur} magasin={magasin} local={local.copie} durable={local.durable} utilisateur={utilisateur} prenom={prenom} avecIa={MAISON} onSortir={sortir} />
}

import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Avatar } from './Avatar'
import { Chargement, Erreur, useAction } from './commun'

export function message(brut: string): string {
  const m = brut.toLowerCase()
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.'
  if (m.includes('banned')) return 'Ce compte attend la validation de l’administrateur, ou il a été bloqué.'
  if (m.includes('rate limit')) return 'Trop d’essais. Réessaie dans quelques minutes.'
  if (m.includes('totp') || m.includes('mfa')) return 'Code incorrect ou expiré. Saisis le code affiché en ce moment.'
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion internet.'
  return brut
}

export function Connexion() {
  const [email, setEmail] = useState('')
  const [passe, setPasse] = useState('')
  const { occupe, erreur, lancer } = useAction()
  return (
    <main className="mm-seul">
      <form onSubmit={(e) => {
        e.preventDefault()
        void lancer(async () => {
          const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: passe })
          if (error) throw new Error(message(error.message))
        })
      }}>
        <Avatar rond={false} />
        <h1 className="mm-grand">Nido Mémoire</h1>
        <p>Connecte-toi avec ton compte Nido.</p>
        <label className="mm-champ"><span>E-mail</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="mm-champ"><span>Mot de passe Nido</span>
          <input type="password" autoComplete="current-password" value={passe} onChange={(e) => setPasse(e.target.value)} required /></label>
        {erreur && <Erreur texte={erreur} />}
        <button className="mm-bouton" disabled={occupe}>Me connecter</button>
      </form>
    </main>
  )
}

/** Le serveur refuse toute lecture sans double authentification : on demande le code, ou on explique comment l'activer. */
export function CodeConnexion({ onOk, onSortir }: { onOk: () => void; onSortir: () => void }) {
  const [facteur, setFacteur] = useState<string | null | undefined>(undefined)
  const [code, setCode] = useState('')
  const { occupe, erreur, lancer } = useAction()
  const chercher = () => lancer(async () => {
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error) throw new Error(message(error.message))
    setFacteur(data.totp.find((f) => f.status === 'verified')?.id ?? null)
  })
  useEffect(() => void chercher(), []) // eslint-disable-line react-hooks/exhaustive-deps

  if (facteur === undefined) {
    return <main className="mm-seul">{erreur ? <Erreur texte={erreur} onReessayer={chercher} /> : <Chargement />}</main>
  }
  return (
    <main className="mm-seul">
      {facteur === null ? (
        <section>
          <h1>Active la double authentification</h1>
          <p>Tes notes demandent une deuxième protection. Active-la dans Nido, Réglages, Compte, puis reviens te connecter ici.</p>
        </section>
      ) : (
        <form onSubmit={(e) => {
          e.preventDefault()
          void lancer(async () => {
            const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: facteur, code })
            if (error) { setCode(''); throw new Error(message(error.message)) }
            onOk()
          })
        }}>
          <h1>Code de vérification</h1>
          <p>Saisis le code à 6 chiffres de ton appli d’authentification.</p>
          <label className="mm-champ"><span>Code</span>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></label>
          {erreur && <Erreur texte={erreur} />}
          <button className="mm-bouton" disabled={occupe}>Valider</button>
        </form>
      )}
      <button type="button" className="mm-lien mm-discret" onClick={onSortir}>Me déconnecter</button>
    </main>
  )
}

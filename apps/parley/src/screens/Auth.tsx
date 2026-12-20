import { useState } from 'react'
import { supabase } from '../lib/supabase'

// Cet écran ne sert que hors du site (Parley ouvert à sa propre adresse) :
// sur le site, c'est la page de connexion du portail qui s'affiche.
const HUB_SITE = 'https://diay-ten.vercel.app'

export default function Auth() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setMsg({ text: error.message === 'Invalid login credentials' ? 'E-mail ou mot de passe incorrect.' : error.message === 'Email not confirmed' ? 'Confirme d\'abord ton e-mail (clique le lien reçu), puis reconnecte-toi.' : error.message, error: true })
    setBusy(false)
  }

  return (
    <div className="page full" style={{ justifyContent: 'center' }}>
      <div className="center col" style={{ alignItems: 'center', gap: 6 }}>
        <img src="./icon-192.png" alt="" width={84} height={84} style={{ borderRadius: 22, boxShadow: 'var(--shadow)' }} />
        <h1>Parley</h1>
        <p className="muted">Apprends l'anglais en jouant avec une IA.</p>
        <p className="small muted">Même compte que tes autres ateliers.</p>
      </div>
      <form className="card col" onSubmit={submit} style={{ gap: 14 }}>
        <label className="field">E-mail<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></label>
        <label className="field">Mot de passe<input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></label>
        {msg && <p className="small" style={{ color: msg.error ? 'var(--red)' : 'var(--green)' }}>{msg.text}</p>}
        <button className="btn block" disabled={busy}>{busy ? '…' : 'Se connecter'}</button>
      </form>
      <p className="small muted center">Pas encore de compte ? Crée-le sur <a href={`${HUB_SITE}/`}>Mes ateliers</a>.</p>
    </div>
  )
}

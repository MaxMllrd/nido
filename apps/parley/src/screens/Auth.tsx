import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Auth() {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMsg({ text: error.message === 'Invalid login credentials' ? 'E-mail ou mot de passe incorrect.' : error.message === 'Email not confirmed' ? 'Confirme d\'abord ton e-mail (clique le lien reçu), puis reconnecte-toi.' : error.message, error: true })
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { data: { display_name: name || email.split('@')[0] }, emailRedirectTo: window.location.href },
      })
      if (error) setMsg({ text: error.message, error: true })
      else if (!data.session) {
        // L'e-mail est confirmé automatiquement côté base : on connecte directement
        const { error: e2 } = await supabase.auth.signInWithPassword({ email, password })
        if (e2) setMsg({ text: 'Compte créé ! Connecte-toi avec ton e-mail et ton mot de passe.' })
      }
    }
    setBusy(false)
  }

  return (
    <div className="page full" style={{ justifyContent: 'center' }}>
      <div className="center col" style={{ alignItems: 'center', gap: 6 }}>
        <img src="./icon-192.png" alt="" width={84} height={84} style={{ borderRadius: 22, boxShadow: 'var(--shadow)' }} />
        <h1>Parley</h1>
        <p className="muted">Apprends l'anglais en jouant avec une IA.</p>
      </div>
      <form className="card col" onSubmit={submit} style={{ gap: 14 }}>
        <div className="row" style={{ background: 'var(--primary-soft)', borderRadius: 14, padding: 4 }}>
          {(['login', 'signup'] as const).map((m) => (
            <button type="button" key={m} className={`btn sm grow ${mode === m ? '' : 'ghost'}`} style={mode === m ? {} : { background: 'transparent' }} onClick={() => setMode(m)}>
              {m === 'login' ? 'Connexion' : 'Créer un compte'}
            </button>
          ))}
        </div>
        {mode === 'signup' && (
          <label className="field">Prénom<input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Max" autoComplete="given-name" /></label>
        )}
        <label className="field">E-mail<input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" /></label>
        <label className="field">Mot de passe<input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {msg && <p className="small" style={{ color: msg.error ? 'var(--red)' : 'var(--green)' }}>{msg.text}</p>}
        <button className="btn block" disabled={busy}>{busy ? '…' : mode === 'login' ? 'Se connecter' : 'Créer mon compte'}</button>
      </form>
      <p className="tiny muted center">Astuce iPhone : ouvre ce site dans Safari → bouton Partager → « Sur l'écran d'accueil ».</p>
    </div>
  )
}

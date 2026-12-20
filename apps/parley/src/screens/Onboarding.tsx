import { useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { LEVELS, type Level } from '../lib/types'

export const LEVEL_DESC: Record<Level, string> = {
  A1: 'Débutant', A2: 'Élémentaire', B1: 'Intermédiaire', B2: 'Avancé', C1: 'Autonome', C2: 'Maîtrise',
}

export default function Onboarding() {
  const { profile, setProfile, go } = useStore()
  const [level, setLevel] = useState<Level | null>(null)

  const save = async () => {
    if (!level) return
    const { data } = await supabase.from('parley_profiles').update({ cefr_level: level }).eq('id', profile.id).select().single()
    if (data) setProfile(data)
    go({ name: 'home' })
  }

  return (
    <div className="page full">
      <h1>Bienvenue {profile.display_name} 👋</h1>
      <p className="muted">Pour adapter les jeux, il me faut ton niveau d'anglais (échelle CECRL). Il s'ajustera ensuite tout seul.</p>
      <div className="card hero col">
        <h3>🧭 Je ne connais pas mon niveau</h3>
        <p className="muted small">12 questions adaptatives + un petit texte évalué par l'IA. Environ 6 minutes.</p>
        <button className="btn white" onClick={() => go({ name: 'placement' })}>Faire le test</button>
      </div>
      <div className="card col">
        <h3>Je connais mon niveau</h3>
        <div className="level-grid">
          {LEVELS.map((l) => (
            <button key={l} className={`level-btn ${level === l ? 'on' : ''}`} onClick={() => setLevel(l)}>
              <b>{l}</b><span>{LEVEL_DESC[l]}</span>
            </button>
          ))}
        </div>
        <button className="btn block" disabled={!level} onClick={save}>Continuer</button>
      </div>
    </div>
  )
}

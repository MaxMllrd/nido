import { useEffect, useState } from 'react'
import { hasGeminiKey, masquerRappel, rappelMasque } from '../lib/ateliers'
import { canSpeak, speak } from '../lib/speech'
import { PERIODE_AVEC_DIRECT, surveiller } from '../lib/serveur'

export function Loading({ text }: { text: string }) {
  return (
    <div className="loading-block">
      <div className="spinner" />
      <p className="muted">{text}</p>
    </div>
  )
}

export function SpeakBtn({ text }: { text: string }) {
  if (!canSpeak) return null
  return <button className="speak" aria-label="Écouter" onClick={() => speak(text)}>🔊</button>
}

export function Meter({ value, tone }: { value: number; tone?: 'green' | 'orange' | 'red' }) {
  return <div className={`meter ${tone ?? ''}`}><div style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>
}

export function TopBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <div className="topbar">
      {onBack && <button className="icon-btn" onClick={onBack} aria-label="Retour">←</button>}
      <h2>{title}</h2>
      {right}
    </div>
  )
}

// Rendu léger : *gestes* en italique
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*[^*]+\*)/g)
  return <>{parts.map((p, i) => p.startsWith('*') && p.endsWith('*') && p.length > 2
    ? <em key={i} style={{ opacity: 0.7 }}>{p.slice(1, -1)}</em> : <span key={i}>{p}</span>)}</>
}

/**
 * Pas de clé Gemini : chacun joue avec sa propre clé (gratuite), enregistrée
 * une fois dans « Nido › Réglages › Clés API ».
 */
export function KeyNotice({ userId }: { userId: string }) {
  const [has, setHas] = useState<boolean | null>(true)
  const [masque, setMasque] = useState(true)
  useEffect(() => { void rappelMasque(userId, 'parley-cle').then(setMasque, () => setMasque(false)) }, [userId])
  useEffect(() => {
    let alive = true
    // Relu au retour sur l'appli (clé ajoutée dans le portail entre-temps) et toutes les 10 min.
    const s = surveiller(() => hasGeminiKey(userId).then((v) => { if (alive) setHas(v) }), { periode: PERIODE_AVEC_DIRECT })
    return () => { alive = false; s.arreter() }
  }, [userId])
  if (has !== false || masque) return null
  return (
    <div className="card soft col">
      <h3>🔑 Ajoute ta clé Gemini</h3>
      <p className="small">Les jeux utilisent l'IA Gemini avec ta propre clé, gratuite. Crée-la sur aistudio.google.com/apikey, puis colle-la dans les réglages de Nido. C'est à faire une seule fois, pour tous tes appareils.</p>
      <div className="row wrap">
        <a className="btn sm" href="/#reglages">Ouvrir les réglages</a>
        <a className="btn sm line" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Créer ma clé</a>
        <button className="btn sm line" onClick={() => { setMasque(true); void masquerRappel(userId, 'parley-cle') }}>Ne plus demander</button>
      </div>
    </div>
  )
}

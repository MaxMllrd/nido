import { canSpeak, speak } from '../lib/speech'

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

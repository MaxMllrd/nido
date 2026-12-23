import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Role } from './types'

export const COULEUR: [string, string] = ['#f59e0b', '#8b5cf6']

/** Redessine régulièrement (minuteurs). */
export function useTic(ms: number, actif = true) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!actif) return
    const i = setInterval(() => set((n) => n + 1), ms)
    return () => clearInterval(i)
  }, [ms, actif])
}

const DIR: Record<string, 0 | 1 | 2 | 3> = {
  ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, KeyW: 0, KeyD: 1, KeyS: 2, KeyA: 3, // W A S D = Z Q S D sur un clavier français
}
const saisie = (e: KeyboardEvent) => e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)

/** Flèches ou ZQSD, avec répétition régulière tant qu'on appuie. `autres` : touches d'action (code → fonction). */
export function useClavier(actif: boolean, aller: ((d: 0 | 1 | 2 | 3) => void) | null, repete = 140, autres: Record<string, () => void> = {}) {
  const r = useRef({ aller, autres })
  r.current = { aller, autres }
  useEffect(() => {
    if (!actif) return
    const tenues: string[] = []
    let i: ReturnType<typeof setInterval> | undefined
    const jouer = () => {
      const k = tenues[tenues.length - 1]
      if (k) r.current.aller?.(DIR[k])
    }
    const bas = (e: KeyboardEvent) => {
      if (saisie(e) || e.ctrlKey || e.metaKey || e.altKey) return
      if (r.current.autres[e.code]) {
        e.preventDefault()
        if (!e.repeat) r.current.autres[e.code]()
      } else if (r.current.aller && e.code in DIR) {
        e.preventDefault()
        if (e.repeat || tenues.includes(e.code)) return
        tenues.push(e.code)
        jouer()
        clearInterval(i)
        i = setInterval(jouer, repete)
      }
    }
    const haut = (e: KeyboardEvent) => {
      const k = tenues.indexOf(e.code)
      if (k >= 0) tenues.splice(k, 1)
      if (!tenues.length) clearInterval(i)
    }
    const vide = () => { tenues.length = 0; clearInterval(i) }
    addEventListener('keydown', bas)
    addEventListener('keyup', haut)
    addEventListener('blur', vide)
    return () => {
      vide()
      removeEventListener('keydown', bas)
      removeEventListener('keyup', haut)
      removeEventListener('blur', vide)
    }
  }, [actif, repete])
}

/** Bouton qui répète tant qu'on appuie (tactile et souris). */
export function Repete({ faire, repete = 140, className, children, nom }: { faire: () => void; repete?: number; className?: string; children: ReactNode; nom: string }) {
  const i = useRef<ReturnType<typeof setInterval>>(undefined)
  const f = useRef(faire)
  f.current = faire
  const stop = () => clearInterval(i.current)
  useEffect(() => stop, [])
  return (
    <button
      type="button" className={className} aria-label={nom}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        f.current()
        stop()
        i.current = setInterval(() => f.current(), repete)
      }}
      onPointerUp={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); f.current() } }}
    >
      {children}
    </button>
  )
}

const FLECHES = ['▲', '▶', '▼', '◀']
const NOMS = ['Haut', 'Droite', 'Bas', 'Gauche']
/** Croix directionnelle tactile. `axes` : directions proposées. */
export function Croix({ aller, axes = [0, 1, 2, 3], repete }: { aller: (d: 0 | 1 | 2 | 3) => void; axes?: number[]; repete?: number }) {
  return (
    <div className="croix" role="group" aria-label="Directions">
      {([0, 1, 2, 3] as const).filter((d) => axes.includes(d)).map((d) => (
        <Repete key={d} nom={NOMS[d]} className={`touche dir${d}`} faire={() => aller(d)} repete={repete}>{FLECHES[d]}</Repete>
      ))}
    </div>
  )
}

/** Les deux personnages de Nido : Miel (rôle 0) et Prune (rôle 1). */
export function Oiseau({ role, taille = 40, face = 1, dort, style }: { role: Role; taille?: number; face?: number; dort?: boolean; style?: CSSProperties }) {
  const c = COULEUR[role]
  return (
    <svg className="oiseau" width={taille} height={taille} viewBox="0 0 40 40" style={{ transform: face < 0 ? 'scaleX(-1)' : undefined, ...style }} aria-hidden="true">
      <path d="M14 36v-4M24 36v-4" stroke="#b45309" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="19" cy="20" rx="14" ry="14.5" fill={c} />
      <ellipse cx="21" cy="25" rx="9" ry="8.5" fill="#fff" opacity=".55" />
      <path d={role === 0 ? 'M16 7q1-6 5-5-2 2 0 5' : 'M15 7q-2-5 1-5 1 0 2 3 1-4 4-3 1 2-2 5'} fill={c} />
      <path d="M32 18l7 3-7 3z" fill="#f97316" />
      {dort ? <path d="M23 16.5h6" stroke="#1f1235" strokeWidth="2" strokeLinecap="round" /> : <><circle cx="26" cy="16" r="3.6" fill="#fff" /><circle cx="27" cy="16" r="1.9" fill="#1f1235" /></>}
      <path d="M8 21q5 7 10 1" fill="none" stroke="#1f1235" strokeOpacity=".35" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export const Etoiles = ({ n, grand }: { n: number; grand?: boolean }) => (
  <span className={`etoiles${grand ? ' grand' : ''}`} role="img" aria-label={`${n} étoile${n > 1 ? 's' : ''} sur 3`}>
    {[1, 2, 3].map((i) => <span key={i} className={i <= n ? 'on' : ''}>★</span>)}
  </span>
)

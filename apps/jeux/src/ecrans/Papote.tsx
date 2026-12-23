import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { jouer } from '../noyau/sons'
import type { Role } from '../noyau/types'

const RAPIDES = ['👍', '❤️', '😂', '😱', 'Attends !', 'Go !', 'Oui', 'Non']
const CLE = 'nido.jeux.papote'
/** Place du bouton, en part de l'écran (0 = à gauche ou en haut, 1 = à droite ou en bas) : elle survit à une rotation. */
type Place = { x: number; y: number }
const borne = (n: number) => Math.min(1, Math.max(0, n))
function lirePlace(): Place {
  try {
    const p = JSON.parse(localStorage.getItem(CLE) ?? '') as Place
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: borne(p.x), y: borne(p.y) }
  } catch { /* rien d'enregistré */ }
  return { x: 1, y: 1 }
}

type Props = { mots: { id: number; de: Role; texte: string }[]; qui: Role; nom: string; dire: (t: string) => void }

/**
 * Petits messages et réactions pendant le jeu : un bouton rond, à glisser où l'on veut, qui déroule un menu.
 * Ils ne passent que d'un écran à l'autre, rien n'est enregistré.
 */
export function Papote({ mots, qui, nom, dire }: Props) {
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState('')
  const [bulle, setBulle] = useState<Props['mots'][number] | null>(null)
  const [place, setPlace] = useState(lirePlace)
  const zone = useRef<HTMLElement>(null)
  /** Glisser en cours : décalage du doigt dans le bouton, point de départ, et vrai dès qu'on a vraiment bougé. */
  const prise = useRef<{ dx: number; dy: number; x: number; y: number; bouge: boolean } | null>(null)
  const glisse = useRef(false)

  const dernier = mots[mots.length - 1]
  useEffect(() => {
    if (!dernier) return
    setBulle(dernier)
    if (dernier.de !== qui) jouer('mot')
    const i = setTimeout(() => setBulle(null), dernier.de === qui ? 1500 : 5000)
    return () => clearTimeout(i)
  }, [dernier, qui])

  useEffect(() => {
    if (!ouvert) return
    const dehors = (e: Event) => { if (!zone.current?.contains(e.target as Node)) setOuvert(false) }
    const echap = (e: KeyboardEvent) => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('pointerdown', dehors)
    document.addEventListener('keydown', echap)
    return () => { document.removeEventListener('pointerdown', dehors); document.removeEventListener('keydown', echap) }
  }, [ouvert])

  const prendre = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const b = e.currentTarget.getBoundingClientRect()
    prise.current = { dx: e.clientX - b.left, dy: e.clientY - b.top, x: e.clientX, y: e.clientY, bouge: false }
    glisse.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const glisser = (e: PointerEvent<HTMLButtonElement>) => {
    const p = prise.current
    if (!p || !zone.current) return
    if (!p.bouge && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 8) return
    p.bouge = glisse.current = true
    const z = zone.current.getBoundingClientRect()
    const b = e.currentTarget.getBoundingClientRect()
    setPlace({ x: borne((e.clientX - p.dx - z.left) / (z.width - b.width)), y: borne((e.clientY - p.dy - z.top) / (z.height - b.height)) })
  }
  const lacher = () => {
    if (prise.current?.bouge) try { localStorage.setItem(CLE, JSON.stringify(place)) } catch { /* pas de stockage */ }
    prise.current = null
  }

  return (
    <aside ref={zone} className={`papote${place.y > 0.5 ? ' haut' : ''}`} style={{ '--x': place.x, '--y': place.y } as CSSProperties}>
      <button type="button" className="papote-bouton" aria-expanded={ouvert} aria-label="Réactions et messages" title="Réactions (glisse pour déplacer)"
        onPointerDown={prendre} onPointerMove={glisser} onPointerUp={lacher} onPointerCancel={lacher}
        onClick={() => { if (glisse.current) glisse.current = false; else setOuvert(!ouvert) }}>💬</button>
      {bulle && !ouvert && <p key={bulle.id} className="papote-bulle" role="status"><b>{bulle.de === qui ? 'Toi' : nom}</b> {bulle.texte}</p>}
      {ouvert && (
        <div className="papote-menu">
          {mots.length > 0 && <ol>{mots.slice(-4).map((m) => <li key={m.id} className={m.de === qui ? 'mien' : ''}>{m.texte}</li>)}</ol>}
          <div className="papote-rang">{RAPIDES.map((r) => <button key={r} type="button" className="rapide" onClick={() => { dire(r); setOuvert(false) }}>{r}</button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); dire(texte); setTexte('') }}>
            <input value={texte} maxLength={200} placeholder={`Écrire à ${nom}…`} aria-label="Message" onChange={(e) => setTexte(e.target.value)} /><button className="btn petit" disabled={!texte.trim()} aria-label="Envoyer">➤</button>
          </form>
        </div>
      )}
    </aside>
  )
}

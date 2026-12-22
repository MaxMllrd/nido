import { useMemo, useRef, useState } from 'react'
import { de, enEchec, legaux, nomCase, promo, vers, type Coup, type Position } from './moteur'
import { NOMS, Piece } from './Piece'

type Props = {
  p: Position
  /** Camp en bas de l'écran. */
  bas: 0 | 1
  /** Camp que je peux jouer maintenant, ou null. */
  moi: 0 | 1 | null
  dernier?: Coup
  jouer: (de: number, vers: number, promo?: number) => void
}

/** Échiquier : on touche une pièce puis une case, ou on fait glisser la pièce. */
export function Echiquier({ p, bas, moi, dernier, jouer }: Props) {
  const [choix, setChoix] = useState<number | null>(null)
  const [promotion, setPromotion] = useState<{ a: number; z: number } | null>(null)
  const [glisse, setGlisse] = useState<{ i: number; x: number; y: number } | null>(null)
  const appui = useRef<{ i: number; x: number; y: number; deja: boolean } | null>(null)
  const plateau = useRef<HTMLDivElement>(null)

  const aMoi = (i: number) => moi !== null && p.t === moi && p.b[i] * (moi === 0 ? 1 : -1) > 0
  const coups = useMemo(() => (moi !== null && p.t === moi ? legaux(p) : []), [p, moi])
  const depuis = choix !== null && aMoi(choix) ? choix : null
  const cibles = new Set(coups.filter((c) => de(c) === depuis).map(vers))
  const roi = enEchec(p) ? p.b.indexOf(p.t === 0 ? 6 : -6) : -1

  const tenter = (a: number, z: number) => {
    const l = coups.filter((c) => de(c) === a && vers(c) === z)
    if (!l.length) return false
    setChoix(null)
    if (l.length > 1) setPromotion({ a, z })
    else jouer(a, z, promo(l[0]) || undefined)
    return true
  }
  const caseSous = (x: number, y: number) => {
    const r = plateau.current!.getBoundingClientRect()
    const cx = Math.floor(((x - r.left) / r.width) * 8)
    const cy = Math.floor(((y - r.top) / r.height) * 8)
    if (cx < 0 || cx > 7 || cy < 0 || cy > 7) return -1
    return bas === 0 ? cy * 8 + cx : 63 - (cy * 8 + cx)
  }
  const toucher = (i: number) => {
    if (depuis !== null && tenter(depuis, i)) return
    setChoix(aMoi(i) && i !== depuis ? i : null)
  }

  return (
    <div className="echiquier" ref={plateau} role="group" aria-label="Échiquier"
      onPointerDown={(ev) => {
        if (promotion || ev.button) return
        const i = caseSous(ev.clientX, ev.clientY)
        if (i < 0 || !aMoi(i)) return
        appui.current = { i, x: ev.clientX, y: ev.clientY, deja: depuis === i }
        ev.currentTarget.setPointerCapture(ev.pointerId)
        setChoix(i)
      }}
      onPointerMove={(ev) => {
        const a = appui.current
        if (!a || (!glisse && Math.hypot(ev.clientX - a.x, ev.clientY - a.y) < 6)) return
        const r = plateau.current!.getBoundingClientRect()
        setGlisse({ i: a.i, x: ((ev.clientX - r.left) / r.width) * 8 - 0.5, y: ((ev.clientY - r.top) / r.height) * 8 - 0.5 })
      }}
      onPointerUp={(ev) => {
        const a = appui.current
        const i = caseSous(ev.clientX, ev.clientY)
        appui.current = null
        setGlisse(null)
        if (a && glisse) { if (i >= 0 && i !== a.i) tenter(a.i, i) }
        else if (a) { if (a.deja) setChoix(null) }
        else if (i >= 0 && !promotion) toucher(i)
      }}
      onPointerCancel={() => { appui.current = null; setGlisse(null) }}
    >
      {Array.from({ length: 64 }, (_, k) => {
        const i = bas === 0 ? k : 63 - k
        const x = p.b[i]
        const clair = ((i & 7) + (i >> 3)) % 2 === 0
        const classes = ['ec', clair ? 'clair' : 'fonce', dernier !== undefined && (de(dernier) === i || vers(dernier) === i) && 'dernier', depuis === i && 'choisi', cibles.has(i) && (x ? 'prise' : 'cible'), roi === i && 'echec']
        const g = glisse?.i === i ? glisse : null
        return (
          // Les touches Entrée et Espace passent par onClick ; la souris et le doigt, par les gestes du plateau.
          <button key={i} type="button" className={classes.filter(Boolean).join(' ')} onClick={(ev) => { if (ev.detail === 0) toucher(i) }}
            aria-label={`${nomCase(i)}${x ? `, ${NOMS[Math.abs(x)]} ${x > 0 ? 'blanc' : 'noir'}` : ''}${cibles.has(i) ? ', coup possible' : ''}`}>
            {k % 8 === 0 && <small className="rangee">{8 - (i >> 3)}</small>}
            {k > 55 && <small className="colonne">{'abcdefgh'[i & 7]}</small>}
            {x !== 0 && <span className={`ep${g ? ' glisse' : ''}`} style={g ? { transform: `translate(${(g.x - (k % 8)) * 100}%, ${(g.y - (k >> 3)) * 100}%) scale(1.15)` } : undefined}><Piece x={x} /></span>}
          </button>
        )
      })}
      {promotion && (
        <div className="promotion" role="dialog" aria-label="Promotion">
          <div>
            {[5, 4, 3, 2].map((q) => (
              <button key={q} type="button" aria-label={NOMS[q]} onClick={() => { jouer(promotion.a, promotion.z, q); setPromotion(null) }}><Piece x={p.t === 0 ? q : -q} /></button>
            ))}
            <button type="button" className="non" aria-label="Annuler" onClick={() => setPromotion(null)}>×</button>
          </div>
        </div>
      )}
    </div>
  )
}

const VALEUR = [0, 1, 3, 3, 5, 9, 0]
const TOTAL = [0, 8, 2, 2, 2, 1]
/** Pièces prises par ce camp, et son avance en points. */
export function Prises({ b, qui }: { b: number[]; qui: 0 | 1 }) {
  const lui = qui === 0 ? -1 : 1
  const pris = [5, 4, 3, 2, 1].flatMap((k) => Array<number>(Math.max(0, TOTAL[k] - b.filter((x) => x === k * lui).length)).fill(k * lui))
  const avance = b.reduce((s, x) => s + Math.sign(x) * VALEUR[Math.abs(x)], 0) * (qui === 0 ? 1 : -1)
  return <span className="prises">{pris.map((x, i) => <Piece key={i} x={x} />)}{avance > 0 && <small>+{avance}</small>}</span>
}

export function Feuille({ coups }: { coups: { n: string }[] }) {
  return (
    <ol className="feuille" aria-label="Coups joués" ref={(o) => { if (o) o.scrollTop = o.scrollHeight }}>
      {Array.from({ length: Math.ceil(coups.length / 2) }, (_, i) => (
        <li key={i}><small>{i + 1}.</small><span>{coups[2 * i].n}</span><span>{coups[2 * i + 1]?.n}</span></li>
      ))}
    </ol>
  )
}
export const minutes = (ms: number) => {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

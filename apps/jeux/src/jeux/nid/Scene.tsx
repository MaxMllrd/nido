import { useEffect, useRef, type PointerEvent } from 'react'
import { heureDe, type Etat } from './logique'
import { obscurite, peindre, versSol, viser, type Cible, type Fantome } from './dessin'
import { L } from './maison'

export type Touche = { cible: Cible | null; /** Point du terrain, en cases. */ x: number; y: number; /** Point de l'écran, dans la scène. */ px: number; py: number }
type Props = {
  etat: Etat; temps: () => number; moi: number; choisi: Cible | null; fantome: Fantome | null; grille: boolean
  toucher: (t: Touche) => void
}
type Camera = { x: number; y: number; z: number }

const melange = (a: number[], b: number[], n: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * n)).join(',')})`

/** La maison : on glisse pour se déplacer, on pince ou on tourne la molette pour zoomer, on touche pour agir. */
export function Scene(props: Props) {
  const toile = useRef<HTMLCanvasElement>(null)
  const p = useRef(props)
  p.current = props
  const cam = useRef<Camera | null>(null)
  /** Tant qu'on n'a ni glissé ni zoomé, la maison reste cadrée quand la place change. */
  const libre = useRef(false)
  const doigts = useRef(new Map<number, { x: number; y: number }>())
  const geste = useRef<{ x: number; y: number; bouge: boolean } | null>(null)

  /** Zoom et cadrage qui montrent la maison entière. */
  const cadrer = (l: number, h: number): Camera => {
    const z = Math.min(1.5, Math.max(0.5, Math.min(l / 660, h / 500)))
    return { x: l / 2 - 10 * z, y: h / 2 - 205 * z, z }
  }
  const borner = (c: Camera, l: number, h: number): Camera => {
    const z = Math.min(3, Math.max(0.35, c.z))
    const m = L * 32 * z
    return { z, x: Math.min(l + m - 80, Math.max(80 - m, c.x)), y: Math.min(h - 60, Math.max(60 - m, c.y)) }
  }

  useEffect(() => {
    const c = toile.current!
    const ctx = c.getContext('2d')!
    let l = 0, h = 0, image = 0, dernier = 0
    const mesurer = () => {
      const r = c.getBoundingClientRect()
      if (!r.width || !r.height) return
      const dpr = Math.min(2, devicePixelRatio || 1)
      const [al, ah] = [l, h]
      l = r.width; h = r.height
      c.width = Math.round(l * dpr); c.height = Math.round(h * dpr)
      if (!cam.current || !libre.current || !al) cam.current = cadrer(l, h)
      else cam.current = borner({ ...cam.current, x: cam.current.x + (l - al) / 2, y: cam.current.y + (h - ah) / 2 }, l, h)
      dernier = 0
    }
    const obs = new ResizeObserver(mesurer)
    obs.observe(c)
    mesurer()
    const boucle = (maintenant: number) => {
      image = requestAnimationFrame(boucle)
      if (maintenant - dernier < 30 || !cam.current) return // 30 images par seconde suffisent, la batterie dit merci
      dernier = maintenant
      const { etat, temps, moi, choisi, fantome, grille } = p.current
      const n = obscurite(heureDe(etat.minute))
      const dpr = c.width / l
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const ciel = ctx.createLinearGradient(0, 0, 0, h)
      ciel.addColorStop(0, melange([168, 214, 240], [28, 32, 74], n))
      ciel.addColorStop(1, melange([226, 240, 246], [66, 70, 128], n))
      ctx.fillStyle = ciel
      ctx.fillRect(0, 0, l, h)
      const k = cam.current
      ctx.setTransform(dpr * k.z, 0, 0, dpr * k.z, dpr * k.x, dpr * k.y)
      peindre(ctx, etat, temps(), { moi, choisi, fantome, grille })
    }
    image = requestAnimationFrame(boucle)
    // React pose des écouteurs passifs sur la molette : il faut l'écouter ici pour empêcher la page de défiler.
    const molette = (e: WheelEvent) => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      zoomer(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
    }
    c.addEventListener('wheel', molette, { passive: false })
    return () => { cancelAnimationFrame(image); obs.disconnect(); c.removeEventListener('wheel', molette) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const zoomer = (f: number, x: number, y: number) => {
    const k = cam.current, c = toile.current
    if (!k || !c) return
    const z = Math.min(3, Math.max(0.35, k.z * f))
    libre.current = true
    cam.current = borner({ z, x: x - ((x - k.x) * z) / k.z, y: y - ((y - k.y) * z) / k.z }, c.clientWidth, c.clientHeight)
  }
  const ici = (e: PointerEvent) => { const r = toile.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const bas = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button > 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const q = ici(e)
    doigts.current.set(e.pointerId, q)
    geste.current = doigts.current.size === 1 ? { ...q, bouge: false } : geste.current && { ...geste.current, bouge: true }
  }
  const bouger = (e: PointerEvent<HTMLCanvasElement>) => {
    const avant = doigts.current.get(e.pointerId), k = cam.current
    if (!avant || !k || !geste.current) return
    const q = ici(e)
    if (!geste.current.bouge && Math.hypot(q.x - geste.current.x, q.y - geste.current.y) < 7) return
    geste.current.bouge = libre.current = true
    const autre = [...doigts.current].find(([i]) => i !== e.pointerId)?.[1]
    doigts.current.set(e.pointerId, q)
    if (autre) {
      zoomer(Math.hypot(q.x - autre.x, q.y - autre.y) / Math.max(1, Math.hypot(avant.x - autre.x, avant.y - autre.y)), autre.x, autre.y)
    } else cam.current = borner({ ...k, x: k.x + q.x - avant.x, y: k.y + q.y - avant.y }, e.currentTarget.clientWidth, e.currentTarget.clientHeight)
  }
  const haut = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!doigts.current.delete(e.pointerId)) return
    const g = geste.current, k = cam.current
    if (doigts.current.size || !g || !k) return
    geste.current = null
    if (g.bouge) return
    const [mx, my] = [(g.x - k.x) / k.z, (g.y - k.y) / k.z]
    const [x, y] = versSol(mx, my)
    p.current.toucher({ cible: viser(p.current.etat, mx, my, p.current.temps(), p.current.grille), x, y, px: g.x, py: g.y })
  }
  return (
    <>
      <canvas ref={toile} className="nid-toile" role="img" aria-label="La maison, vue de dessus. Touche un meuble ou quelqu’un pour agir."
        onPointerDown={bas} onPointerMove={bouger} onPointerUp={haut} onPointerCancel={(e) => { doigts.current.delete(e.pointerId); geste.current = null }} />
      <div className="nid-zoom">
        {([['＋', 'Zoomer', 1.3], ['－', 'Dézoomer', 1 / 1.3]] as const).map(([t, nom, f]) => (
          <button key={nom} type="button" aria-label={nom} onClick={() => zoomer(f, toile.current!.clientWidth / 2, toile.current!.clientHeight / 2)}>{t}</button>
        ))}
        <button type="button" aria-label="Recentrer" onClick={() => { libre.current = false; cam.current = cadrer(toile.current!.clientWidth, toile.current!.clientHeight) }}>⌂</button>
      </div>
    </>
  )
}

import { useEffect, useRef } from 'react'
import { COULEUR } from '../noyau/outils'
import { jouer } from '../noyau/sons'
import { autre as lautre, type PropsVue } from '../noyau/types'
import {
  appuyees, dansSortie, DEMI_H, DEMI_L, DT, estPont, estPorte, FIL, lireNiveau, naitre, pas, plaqueDe, solide, viser,
  type Entree, type Impact, type Monde, type Niveau, type Perso, type Point,
} from './moteur'
import { depart, type Action, type Etat } from './partie'

type Pose = [x: number, y: number, vx: number, vy: number, face: number, drapeaux: number, saut: number]
const TEINTE: Record<string, string> = { a: '#fb7185', b: '#2dd4bf', c: '#60a5fa' }
const DECORS = {
  fil: { ciel: ['#2a1b4d', '#8a4470', '#f3a56f'], mur: '#2d1b42', dessus: '#f7c66b' },
  portails: { ciel: ['#0b1224', '#13203c', '#1c2f55'], mur: '#233252', dessus: '#3b5080' },
}
const TOUCHES: Record<string, keyof Entree> = {
  ArrowLeft: 'gauche', KeyA: 'gauche', ArrowRight: 'droite', KeyD: 'droite', ArrowUp: 'haut', KeyW: 'haut', Space: 'haut',
  ArrowDown: 'bas', KeyS: 'bas', ShiftLeft: 'tenir', ShiftRight: 'tenir', KeyE: 'tenir',
}

export function VuePlateforme({ etat, role, agir, reel, actif, noms, niveaux, fil }: PropsVue<Etat, Action> & { niveaux: Niveau[]; fil: boolean }) {
  const toile = useRef<HTMLCanvasElement>(null)
  const boite = useRef<HTMLDivElement>(null)
  const touches = useRef<Entree>({ gauche: false, droite: false, haut: false, bas: false, tenir: false })
  const vif = useRef({ etat, agir, actif })
  vif.current = { etat, agir, actif }
  const niveau = niveaux[etat.niveau]

  useEffect(() => {
    const cv = toile.current!
    const g = cv.getContext('2d')!
    const m = lireNiveau(niveau)
    const e = touches.current
    const lui = lautre(role)
    let moi = naitre(depart(niveau, vif.current.etat, role))
    let ombre = naitre(depart(niveau, vif.current.etat, lui)) // l'autre, tel qu'affiché
    let recu: { p: Pose; t: number } | null = null
    let sauts = 0 // augmente à chaque téléportation, pour ne pas faire glisser l'image
    let sautsLui = 0
    let retours = vif.current.etat.retours
    let mort = 0
    let dedans = vif.current.etat.dedans[role]
    let envoye = { t: 0, cle: '' }
    let souris: Point | null = null
    let tir: { de: Point; a: Impact; t: number } | null = null
    let reste = 0
    let avant = performance.now()
    let echelle = 30
    let camera: Point | null = null
    let image = 0
    const demandes = new Set<string>()

    const arreter = reel.ecouter((d) => {
      if (!Array.isArray(d) || d.length !== 7 || !d.every((n) => typeof n === 'number' && Number.isFinite(n))) return
      recu = { p: d as Pose, t: performance.now() }
    })

    const envoyer = (t: number, force = false) => {
      const p: Pose = [arr(moi.x), arr(moi.y), arr(moi.vx), arr(moi.vy), moi.face, (moi.sol ? 1 : 0) | (moi.tient ? 2 : 0) | (moi.pendu ? 4 : 0) | (moi.mort ? 8 : 0), sauts]
      const cle = p.join()
      // 10 fois par seconde en mouvement, une fois par seconde à l'arrêt : on reste loin des limites gratuites.
      if (force || (cle !== envoye.cle ? t - envoye.t > 95 : t - envoye.t > 1000)) {
        envoye = { t, cle }
        reel.envoyer(p)
      }
    }

    const suivreLautre = (dt: number, t: number) => {
      if (!recu) return
      const [x, y, vx, vy, face, dr, saut] = recu.p
      const age = Math.min((t - recu.t) / 1000, 0.12)
      const auSol = !!(dr & 1)
      const but = { x: x + vx * age, y: auSol ? y : y + vy * age }
      if (saut !== sautsLui || Math.hypot(but.x - ombre.x, but.y - ombre.y) > 3) { ombre.x = but.x; ombre.y = but.y; sautsLui = saut }
      const k = Math.min(1, dt * 20)
      ombre.x += (but.x - ombre.x) * k
      ombre.y += (but.y - ombre.y) * k
      Object.assign(ombre, { vx, vy, face, sol: auSol, tient: !!(dr & 2), pendu: !!(dr & 4), mort: !!(dr & 8) })
    }

    const renaitre = () => {
      moi = naitre(depart(niveau, vif.current.etat, role))
      sauts++
      mort = 0
    }
    const unefois = (cle: string, a: Action) => {
      if (demandes.has(cle)) return
      demandes.add(cle)
      setTimeout(() => demandes.delete(cle), 1500) // redemandé si le message s'est perdu
      vif.current.agir(a)
    }

    const avancer = (dt: number, t: number) => {
      const s = vif.current.etat
      if (s.retours !== retours) { retours = s.retours; renaitre(); if (!recu) ombre = naitre(depart(niveau, s, lui)) }
      suivreLautre(dt, t)
      if (!vif.current.actif) return
      if (mort) {
        if (t - mort > 700) renaitre()
        return
      }
      reste = Math.min(reste + dt, 0.1)
      while (reste >= DT) {
        reste -= DT
        const on = appuyees(m, [moi, ombre])
        const ax = moi.x
        const ay = moi.y
        const auSol = moi.sol
        pas(moi, e, { m, on, portails: s.portails, autre: fil ? ombre : null, fil })
        if (Math.hypot(moi.x - ax, moi.y - ay) > 1) { sauts++; jouer('portail') } else if (auSol && e.haut && moi.vy < -8) jouer('saut')
        if (moi.mort) {
          mort = t
          envoyer(t, true)
          vif.current.agir({ type: 'mort' })
          return
        }
      }
      m.pelotes.forEach((q, i) => { if (!s.pelotes.includes(i) && Math.hypot(q.x - moi.x, q.y - moi.y) < 0.75) unefois(`p${i}`, { type: 'pelote', i }) })
      m.reprises.forEach((q, i) => { if (i > s.reprise && Math.hypot(q.x - moi.x, q.y - moi.y) < 0.8) unefois(`r${i}`, { type: 'reprise', i }) })
      const la = moi.sol && dansSortie(m, moi)
      if (la !== dedans || (la !== s.dedans[role] && !demandes.has('s'))) { dedans = la; demandes.delete('s'); unefois('s', { type: 'sortie', oui: la }) }
      envoyer(t)
    }

    /* ---------- Dessin ---------- */
    const cadrer = () => {
      const l = boite.current!.clientWidth
      const h = Math.max(260, Math.min(innerHeight * 0.62, (l * m.h) / m.l))
      const r = Math.min(devicePixelRatio || 1, 2)
      if (cv.width !== Math.round(l * r) || cv.height !== Math.round(h * r)) {
        cv.width = Math.round(l * r)
        cv.height = Math.round(h * r)
        cv.style.height = `${h}px`
      }
      // Portails : toute la salle reste visible, sinon on ne peut pas viser un panneau lointain sur un téléphone.
      const entier = Math.min(l / m.l, h / m.h)
      echelle = fil ? Math.max(entier, Math.min(27, h / Math.min(m.h, 11))) : entier
      const vl = l / echelle
      const vh = h / echelle
      const cible = {
        x: vl >= m.l ? (m.l - vl) / 2 : borner(moi.x + moi.face * 0.8 - vl / 2, 0, m.l - vl),
        y: vh >= m.h ? m.h - vh : borner(moi.y - vh * 0.55, 0, m.h - vh),
      }
      camera = camera ? { x: camera.x + (cible.x - camera.x) * 0.12, y: camera.y + (cible.y - camera.y) * 0.12 } : cible
      return { l, h, r }
    }

    const dessiner = (t: number) => {
      const { l, h, r } = cadrer()
      const s = vif.current.etat
      const on = appuyees(m, [moi, ombre])
      const D = fil ? DECORS.fil : DECORS.portails
      g.setTransform(r, 0, 0, r, 0, 0)
      const ciel = g.createLinearGradient(0, 0, 0, h)
      D.ciel.forEach((c, i) => ciel.addColorStop(i / 2, c))
      g.fillStyle = ciel
      g.fillRect(0, 0, l, h)
      decor(g, l, h, camera!.x, fil)
      g.setTransform(r * echelle, 0, 0, r * echelle, -camera!.x * echelle * r, -camera!.y * echelle * r)

      cases(g, m, on, D, t)
      m.sorties.forEach((q) => sortie(g, q, t, s.dedans))
      m.reprises.forEach((q, i) => drapeau(g, q, i <= s.reprise))
      m.pelotes.forEach((q, i) => { if (!s.pelotes.includes(i)) pelote(g, q, t) })
      s.portails.forEach((p, i) => p && portail(g, p, COULEUR[i], !!s.portails[1 - i], t))

      if (fil) corde(g, moi, ombre)
      else if (souris && vif.current.actif && !mort) {
        const v = viser(m, on, moi, souris)
        if (v) {
          g.strokeStyle = v.portail ? COULEUR[role] : 'rgba(255,255,255,.25)'
          g.lineWidth = 0.05
          g.setLineDash([0.15, 0.15])
          trait(g, moi, v)
          g.setLineDash([])
          rond(g, v.x, v.y, 0.12, g.strokeStyle)
        }
      }
      if (tir && t - tir.t < 160) { g.strokeStyle = COULEUR[role]; g.lineWidth = 0.12; trait(g, tir.de, tir.a) }
      if (!ombre.mort) perso(g, ombre, lui, t, noms[lui], false)
      if (mort) {
        const k = (t - mort) / 700
        for (let i = 0; i < 8; i++) rond(g, moi.x + Math.cos(i * 0.785) * k * 1.4, moi.y + Math.sin(i * 0.785) * k * 1.4, 0.16 * (1 - k), COULEUR[role])
      } else perso(g, moi, role, t, noms[role], true)
    }

    const boucle = (t: number) => {
      const dt = Math.min((t - avant) / 1000, 0.1)
      avant = t
      avancer(dt, t)
      dessiner(t)
      image = requestAnimationFrame(boucle)
    }
    image = requestAnimationFrame(boucle)
    // Onglet caché : les images s'arrêtent ; on signale au moins qu'on est toujours là, immobile.
    const pouls = setInterval(() => { if (document.hidden) envoyer(performance.now(), true) }, 1000)

    /* ---------- Commandes ---------- */
    const lacher = () => { e.gauche = e.droite = e.haut = e.bas = e.tenir = false }
    const touche = (v: boolean) => (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return
      const k = TOUCHES[ev.code]
      if (!k || ev.ctrlKey || ev.metaKey) return
      ev.preventDefault()
      e[k] = v
    }
    const bas = touche(true)
    const haut = touche(false)
    const monde = (ev: PointerEvent): Point => {
      const b = cv.getBoundingClientRect()
      return { x: (ev.clientX - b.left) / echelle + camera!.x, y: (ev.clientY - b.top) / echelle + camera!.y }
    }
    const bouge = (ev: PointerEvent) => { souris = ev.pointerType === 'mouse' ? monde(ev) : null }
    const quitte = () => { souris = null }
    const clic = (ev: PointerEvent) => {
      if (fil || mort || !vif.current.actif) return
      const a = viser(m, appuyees(m, [moi, ombre]), moi, monde(ev))
      if (!a) return
      tir = { de: { x: moi.x, y: moi.y }, a, t: performance.now() }
      if (a.portail) vif.current.agir({ type: 'portail', p: a.portail })
    }
    addEventListener('keydown', bas)
    addEventListener('keyup', haut)
    addEventListener('blur', lacher)
    cv.addEventListener('pointermove', bouge)
    cv.addEventListener('pointerleave', quitte)
    cv.addEventListener('pointerdown', clic)
    // Prise pour les tests automatiques en local (retirée de la version en ligne).
    if (import.meta.env.DEV) (window as any).__plateforme = { moi: () => moi, lui: () => ombre, entree: e, monde: m, ecran: (q: Point) => ({ x: (q.x - camera!.x) * echelle, y: (q.y - camera!.y) * echelle }) } // eslint-disable-line @typescript-eslint/no-explicit-any
    return () => {
      cancelAnimationFrame(image)
      clearInterval(pouls)
      arreter()
      lacher()
      removeEventListener('keydown', bas)
      removeEventListener('keyup', haut)
      removeEventListener('blur', lacher)
      cv.removeEventListener('pointermove', bouge)
      cv.removeEventListener('pointerleave', quitte)
      cv.removeEventListener('pointerdown', clic)
    }
    // Les autres valeurs sont lues à travers `vif`.
  }, [niveau, role, reel, fil]) // eslint-disable-line react-hooks/exhaustive-deps

  const tenir = (k: keyof Entree, nom: string, signe: string, classe = '') => (
    <button
      type="button" className={`touche ${classe}`} aria-label={nom}
      onPointerDown={(ev) => { ev.preventDefault(); ev.currentTarget.setPointerCapture(ev.pointerId); touches.current[k] = true }}
      onPointerUp={() => { touches.current[k] = false }} onPointerCancel={() => { touches.current[k] = false }}
      onContextMenu={(ev) => ev.preventDefault()}
    >{signe}</button>
  )

  return (
    <div className="plateforme">
      {niveau.aide && <p className="aide">{niveau.aide}</p>}
      <div className="toile" ref={boite}>
        <canvas ref={toile} className={fil ? '' : 'vise'} aria-label={`Niveau ${niveau.nom}`} />
      </div>
      <div className="commandes">
        <div className="groupe">{tenir('gauche', 'Gauche', '◀')}{tenir('droite', 'Droite', '▶')}</div>
        <p className="clavier">
          {fil ? <>Flèches ou ZQSD · <b>Maj</b> ou <b>E</b> : tenir le fil · <b>Haut</b> en l’air : grimper</> : <>Flèches ou ZQSD · <b>clic ou toucher</b> sur un panneau blanc : poser ton portail</>}
        </p>
        <div className="groupe">{fil && tenir('tenir', 'Tenir le fil', '✊', 'fort')}{tenir('haut', 'Sauter', '⤒', 'fort')}</div>
      </div>
    </div>
  )
}

const arr = (n: number) => Math.round(n * 100) / 100
const borner = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b)
type G = CanvasRenderingContext2D
const trait = (g: G, a: Point, b: Point) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke() }
const rond = (g: G, x: number, y: number, r: number, c: G['fillStyle']) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fill() }
const pave = (g: G, x: number, y: number, l: number, h: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, l, h, r); g.fill() }

function decor(g: G, l: number, h: number, cx: number, fil: boolean) {
  if (fil) {
    rond(g, l * 0.78 - cx * 2, h * 0.62, h * 0.13, 'rgba(255,226,170,.85)')
    for (let k = 0; k < 2; k++) {
      g.fillStyle = k ? 'rgba(45,27,66,.45)' : 'rgba(90,45,95,.5)'
      g.beginPath()
      g.moveTo(0, h)
      for (let x = 0; x <= l + 20; x += 20) g.lineTo(x, h * (0.66 + k * 0.13) + Math.sin((x + cx * (6 + k * 8)) / (70 + k * 30) + k * 2) * h * 0.06)
      g.lineTo(l, h)
      g.fill()
    }
  } else {
    g.strokeStyle = 'rgba(148,180,255,.06)'
    g.lineWidth = 1
    for (let x = -((cx * 8) % 44); x < l; x += 44) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke() }
    for (let y = 0; y < h; y += 44) { g.beginPath(); g.moveTo(0, y); g.lineTo(l, y); g.stroke() }
  }
}

function cases(g: G, m: Monde, on: string, D: (typeof DECORS)['fil'], t: number) {
  const plein = (x: number, y: number) => '#='.includes(m.cases[y]?.[x] ?? '#')
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.l; x++) {
    const c = m.cases[y][x]
    if (c === '#') {
      g.fillStyle = D.mur
      g.fillRect(x - 0.01, y - 0.01, 1.02, 1.02)
      if (!plein(x, y - 1)) { g.fillStyle = D.dessus; g.fillRect(x - 0.01, y, 1.02, 0.12) }
    } else if (c === '=') {
      g.fillStyle = '#e8eef9'
      g.fillRect(x - 0.01, y - 0.01, 1.02, 1.02)
      g.strokeStyle = '#b9c6dd'
      g.lineWidth = 0.05
      g.strokeRect(x + 0.08, y + 0.08, 0.84, 0.84)
    } else if (c === '^') {
      g.fillStyle = '#ff5d6c'
      g.beginPath()
      for (let i = 0; i < 3; i++) { g.moveTo(x + i / 3, y + 1); g.lineTo(x + i / 3 + 1 / 6, y + 0.45); g.lineTo(x + (i + 1) / 3, y + 1) }
      g.fill()
    } else if (estPorte(c)) {
      const ouvert = !solide(m, x, y, on)
      const k = TEINTE[plaqueDe(c)]
      g.globalAlpha = ouvert ? 0.18 : 1
      pave(g, x + 0.22, y, 0.56, 1, 0.08, k)
      if (!ouvert) { g.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 3; i++) g.fillRect(x + 0.32, y + 0.18 + i * 0.28, 0.36, 0.08) }
      g.globalAlpha = 1
    } else if (estPont(c)) {
      const la = solide(m, x, y, on)
      const k = TEINTE[plaqueDe(c)]
      if (la) pave(g, x, y, 1, 0.28, 0.06, k)
      else { g.strokeStyle = k; g.globalAlpha = 0.45; g.lineWidth = 0.05; g.setLineDash([0.12, 0.12]); g.strokeRect(x + 0.05, y + 0.03, 0.9, 0.22); g.setLineDash([]); g.globalAlpha = 1 }
    }
  }
  void t
  for (const q of m.plaques) {
    const bas = on.includes(q.c)
    pave(g, q.x + 0.05, q.y + 1 - (bas ? 0.08 : 0.2), 0.9, 0.2, 0.06, TEINTE[q.c])
  }
}

function sortie(g: G, q: Point, t: number, dedans: [boolean, boolean]) {
  const y = q.y + DEMI_H
  g.globalAlpha = 0.22 + 0.08 * Math.sin(t / 400)
  g.fillStyle = '#ffe9a8'
  g.beginPath(); g.ellipse(q.x, y - 0.5, 0.95, 1.05, 0, 0, 7); g.fill()
  g.globalAlpha = 1
  // Le nid
  g.fillStyle = '#8a5a34'
  g.beginPath(); g.moveTo(q.x - 0.8, y - 0.42); g.quadraticCurveTo(q.x, y + 0.42, q.x + 0.8, y - 0.42); g.closePath(); g.fill()
  g.strokeStyle = '#c48a55'; g.lineWidth = 0.06
  for (const k of [0.12, 0.26]) { g.beginPath(); g.moveTo(q.x - 0.7 + k, y - 0.4 + k); g.quadraticCurveTo(q.x, y + 0.1 + k * 0.4, q.x + 0.7 - k, y - 0.4 + k); g.stroke() }
  dedans.forEach((d, i) => { if (d) rond(g, q.x + (i ? 0.3 : -0.3), y - 1.35, 0.1, COULEUR[i]) })
}
function drapeau(g: G, q: Point, pris: boolean) {
  const y = q.y + DEMI_H
  g.strokeStyle = '#fff'; g.lineWidth = 0.07
  trait(g, { x: q.x, y }, { x: q.x, y: y - 1.1 })
  g.fillStyle = pris ? '#4ade80' : 'rgba(255,255,255,.45)'
  g.beginPath(); g.moveTo(q.x, y - 1.1); g.lineTo(q.x + 0.55, y - 0.9); g.lineTo(q.x, y - 0.68); g.fill()
}
function pelote(g: G, q: Point, t: number) {
  const y = q.y + Math.sin(t / 350) * 0.08
  rond(g, q.x, y, 0.28, '#ef4444')
  g.strokeStyle = '#fecaca'; g.lineWidth = 0.045
  for (const a of [0.2, 1.2, 2.2]) { g.beginPath(); g.ellipse(q.x, y, 0.24, 0.1, a, 0, 7); g.stroke() }
}
function portail(g: G, p: { x: number; y: number; nx: number; ny: number }, c: string, relie: boolean, t: number) {
  const x = p.x + 0.5 + p.nx * 0.5
  const y = p.y + 0.5 + p.ny * 0.5
  const k = 1 + (relie ? 0.06 * Math.sin(t / 180) : 0)
  g.save()
  g.translate(x, y)
  if (p.ny) g.rotate(Math.PI / 2)
  g.shadowColor = c
  g.shadowBlur = relie ? 18 : 6
  g.fillStyle = c
  g.beginPath(); g.ellipse(0, 0, 0.2 * k, 0.55 * k, 0, 0, 7); g.fill()
  g.shadowBlur = 0
  g.fillStyle = relie ? '#fff' : 'rgba(10,16,32,.85)'
  g.beginPath(); g.ellipse(0, 0, 0.09, 0.4, 0, 0, 7); g.fill()
  g.restore()
}
function corde(g: G, a: Perso, b: Perso) {
  if (a.mort || b.mort) return
  const d = Math.hypot(a.x - b.x, a.y - b.y)
  const mou = Math.max(0, FIL - d) * 0.28
  g.strokeStyle = '#ef4444'
  g.lineWidth = a.pendu || b.pendu ? 0.09 : 0.07
  g.beginPath(); g.moveTo(a.x, a.y + 0.05); g.quadraticCurveTo((a.x + b.x) / 2, Math.min(Math.max(a.y, b.y) + 0.36, (a.y + b.y) / 2 + mou), b.x, b.y + 0.05); g.stroke()
}
function perso(g: G, p: Perso, role: 0 | 1, t: number, nom: string, moi: boolean) {
  const c = COULEUR[role]
  const marche = p.sol && Math.abs(p.vx) > 0.5
  const h = p.tient ? 0.86 : marche ? 1 + 0.05 * Math.sin(t / 45) : 1
  g.save()
  g.translate(p.x, p.y + DEMI_H)
  g.scale(p.face, 1)
  g.strokeStyle = '#d97706'; g.lineWidth = 0.07; g.lineCap = 'round'
  const j = marche ? Math.sin(t / 55) * 0.13 : 0
  trait(g, { x: -0.1, y: -0.14 }, { x: -0.1 + j, y: -0.02 })
  trait(g, { x: 0.12, y: -0.14 }, { x: 0.12 - j, y: -0.02 })
  g.scale(1 / Math.sqrt(h), h)
  g.fillStyle = c
  g.beginPath(); g.ellipse(0, -0.45, DEMI_L + 0.03, 0.37, 0, 0, 7); g.fill()
  g.beginPath(); g.ellipse(-0.02, -0.85, 0.06, 0.1, role ? -0.5 : 0.3, 0, 7); g.fill()
  g.fillStyle = 'rgba(255,255,255,.55)'
  g.beginPath(); g.ellipse(0.06, -0.34, 0.2, 0.2, 0, 0, 7); g.fill()
  g.fillStyle = '#f97316'
  g.beginPath(); g.moveTo(0.3, -0.58); g.lineTo(0.5, -0.5); g.lineTo(0.3, -0.42); g.fill()
  rond(g, 0.17, -0.58, 0.095, '#fff')
  rond(g, 0.2, -0.58, 0.05, '#1f1235')
  g.fillStyle = 'rgba(31,18,53,.28)'
  g.beginPath(); g.ellipse(-0.14, -0.42 - (p.sol ? 0 : 0.08), 0.15, 0.09, p.sol ? 0.3 : -0.6, 0, 7); g.fill()
  g.restore()
  g.font = '600 0.36px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillStyle = moi ? '#fff' : 'rgba(255,255,255,.75)'
  g.fillText(p.tient ? `✊ ${nom}` : nom, p.x, p.y - 0.72)
}

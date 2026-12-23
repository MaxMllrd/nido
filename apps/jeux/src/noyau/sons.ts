import { useEffect, useSyncExternalStore } from 'react'

/**
 * Sons et musique fabriqués sur place (Web Audio), sans aucun fichier à télécharger.
 * Le son démarre au premier geste, comme les navigateurs l'exigent, et se tait quand la page est cachée.
 */
export type Son =
  | 'clic' | 'bon' | 'faux' | 'gagne' | 'perdu' | 'depart' | 'saut' | 'portail' | 'pelote' | 'chute' | 'pas' | 'plaque' | 'poser' | 'cloche' | 'mot' | 'tic'
export type Ambiance = 'douce' | 'pressee'
type Reglages = { son: boolean; musique: boolean }

/** Une note : [fréquence en Hz, début en s, durée en s, volume, timbre, fréquence d'arrivée]. */
type Note = [f: number, debut: number, duree: number, volume: number, timbre?: OscillatorType, vers?: number]
export const SONS: Record<Son, Note[]> = {
  clic: [[660, 0, 0.05, 0.1]],
  bon: [[660, 0, 0.12, 0.16, 'triangle'], [990, 0.09, 0.22, 0.16, 'triangle']],
  faux: [[220, 0, 0.16, 0.14, 'triangle', 165], [156, 0.13, 0.26, 0.14, 'triangle', 117]],
  gagne: [[523, 0, 0.16, 0.16, 'triangle'], [659, 0.12, 0.16, 0.16, 'triangle'], [784, 0.24, 0.16, 0.16, 'triangle'], [1047, 0.36, 0.5, 0.18, 'triangle'], [784, 0.36, 0.5, 0.1]],
  perdu: [[392, 0, 0.22, 0.14, 'triangle'], [330, 0.2, 0.22, 0.14, 'triangle'], [262, 0.4, 0.5, 0.14, 'triangle', 233]],
  depart: [[392, 0, 0.12, 0.13, 'triangle'], [587, 0.12, 0.24, 0.13, 'triangle']],
  saut: [[300, 0, 0.13, 0.09, 'sine', 560]],
  portail: [[260, 0, 0.24, 0.11, 'sine', 900], [390, 0.03, 0.24, 0.07, 'sine', 1350]],
  pelote: [[880, 0, 0.08, 0.13, 'triangle'], [1175, 0.07, 0.08, 0.13, 'triangle'], [1568, 0.14, 0.24, 0.13, 'triangle']],
  chute: [[420, 0, 0.34, 0.13, 'triangle', 90]],
  pas: [[180, 0, 0.04, 0.07, 'sine', 120]],
  plaque: [[330, 0, 0.07, 0.12, 'triangle'], [495, 0.06, 0.12, 0.12, 'triangle']],
  poser: [[240, 0, 0.07, 0.14, 'sine', 150]],
  cloche: [[1319, 0, 0.5, 0.09], [1976, 0, 0.3, 0.04]],
  mot: [[740, 0, 0.08, 0.1], [988, 0.08, 0.14, 0.1]],
  tic: [[1000, 0, 0.03, 0.07, 'square']],
}

/* ---------- Réglages, gardés sur l'appareil ---------- */
const CLE = 'nido.jeux.sons'
function lire(): Reglages {
  try {
    const r = JSON.parse(localStorage.getItem(CLE) ?? '{}') as Partial<Reglages>
    return { son: r.son !== false, musique: r.musique !== false }
  } catch { return { son: true, musique: true } }
}
let reglages = lire()
const abonnes = new Set<() => void>()
export function regler(r: Partial<Reglages>) {
  reglages = { ...reglages, ...r }
  try { localStorage.setItem(CLE, JSON.stringify(reglages)) } catch { /* pas de stockage */ }
  if (reglages.son) reveiller()
  accorder()
  abonnes.forEach((f) => f())
}
export const useReglagesSons = () =>
  useSyncExternalStore((f) => { abonnes.add(f); return () => void abonnes.delete(f) }, () => reglages)

/* ---------- Moteur ---------- */
let ctx: AudioContext | null = null
/** À appeler pendant un geste : crée ou relance la sortie audio. */
function reveiller() {
  if (!reglages.son || typeof AudioContext === 'undefined') return
  if (!ctx) {
    // iPhone : respecter le bouton silencieux et ne pas couper un appel ou une musique déjà en cours.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'ambient'
    ctx = new AudioContext()
  }
  if (ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => {})
}
if (typeof document !== 'undefined') {
  for (const g of ['pointerup', 'keydown']) document.addEventListener(g, reveiller, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void ctx?.suspend().catch(() => {})
    else if (ctx) reveiller()
  })
}

function sonner([f, debut, duree, volume, timbre = 'sine', vers]: Note, a: number, sortie: AudioNode, attaque = 0.008) {
  if (!ctx) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  const t = a + debut
  o.type = timbre
  o.frequency.setValueAtTime(f, t)
  if (vers) o.frequency.exponentialRampToValueAtTime(vers, t + duree)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(volume, t + attaque)
  g.gain.exponentialRampToValueAtTime(0.0001, t + duree)
  o.connect(g).connect(sortie)
  o.start(t)
  o.stop(t + duree + 0.02)
}
export function jouer(s: Son) {
  if (!reglages.son || ctx?.state !== 'running') return
  for (const n of SONS[s]) sonner(n, ctx.currentTime, ctx.destination)
}

/* ---------- Musique : une petite boucle d'accords égrenés, un peu différente à chaque tour ---------- */
const hz = (demiTons: number) => 220 * 2 ** (demiTons / 12)
/** Demi-tons au-dessus du la 220 : fa, do, sol, la mineur. */
const ACCORDS: Record<Ambiance, number[][]> = {
  douce: [[-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10], [0, 3, 7, 12]],
  pressee: [[0, 3, 7, 12], [-4, 0, 3, 8], [-2, 2, 5, 10], [-5, -1, 2, 7]],
}
const PAS: Record<Ambiance, number> = { douce: 0.34, pressee: 0.2 }
const MOTIF = [0, 2, 1, 3, 2, 1, 3, 2]

let voulue: Ambiance | null = null
let enCours: { ambiance: Ambiance; sortie: GainNode; i: ReturnType<typeof setInterval> } | null = null
function accorder() {
  const veut = reglages.son && reglages.musique ? voulue : null
  if (enCours && enCours.ambiance !== veut) {
    const { sortie, i } = enCours
    clearInterval(i)
    enCours = null
    if (ctx) sortie.gain.setTargetAtTime(0, ctx.currentTime, 0.25)
    setTimeout(() => sortie.disconnect(), 1500)
  }
  if (!veut || enCours || ctx?.state !== 'running') return
  const c = ctx
  const sortie = c.createGain()
  sortie.gain.setValueAtTime(0, c.currentTime)
  sortie.gain.linearRampToValueAtTime(1, c.currentTime + 1.5)
  sortie.connect(c.destination)
  let n = 0
  let suivant = c.currentTime + 0.1
  const avancer = () => {
    if (c.state !== 'running') return
    if (suivant < c.currentTime) suivant = c.currentTime + 0.05 // après une mise en veille : on reprend, sans rattraper
    for (; suivant < c.currentTime + 0.5; suivant += PAS[veut], n++) {
      const accord = ACCORDS[veut][Math.floor(n / 8) % 4]
      if (n % 8 === 0) sonner([hz(accord[0] - 12), 0, PAS[veut] * 7.5, 0.045], suivant, sortie, 0.1)
      // Une note sur cinq manque ou monte d'une octave : la boucle ne lasse pas.
      const h = Math.random()
      if (h > 0.12) sonner([hz(accord[MOTIF[n % 8]] + (h > 0.92 ? 12 : 0)), 0, PAS[veut] * 2.4, 0.028, 'triangle'], suivant, sortie, 0.02)
    }
  }
  avancer()
  enCours = { ambiance: veut, sortie, i: setInterval(avancer, 200) }
}
/** Musique de fond tant que l'écran est affiché avec cette ambiance ; null = silence. */
export function useMusique(a: Ambiance | null) {
  useEffect(() => {
    voulue = a
    accorder()
    // Le son n'est peut-être pas encore autorisé : on réessaie jusqu'au premier geste.
    const i = a ? setInterval(accorder, 1000) : undefined
    return () => { clearInterval(i); voulue = null; accorder() }
  }, [a])
}

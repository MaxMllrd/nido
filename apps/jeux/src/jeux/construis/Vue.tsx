import { useState } from 'react'
import { useTic } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import { TEINTES, type Action, type Etat, type Piles } from './logique'

const min = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function Vue({ etat, role, agir, temps, actif }: PropsVue<Etat, Action>) {
  useTic(500, actif)
  const [couleur, setCouleur] = useState(0)
  const [gomme, setGomme] = useState(false)
  const [tour, setTour] = useState(0)
  const n = etat.cote
  const jauge = (
    <div className="barre-info">
      <span>⏱ {min(etat.limite - temps())}</span>
      <span>Essais : {etat.essais} / {etat.max}</span>
      {etat.dernier !== null && etat.dernier < 1 && <b className="faux">Juste à {Math.round(etat.dernier * 100)} %</b>}
    </div>
  )
  const scene = (p: Piles) => (
    <div className="scene3d">
      <Blocs piles={p} cote={n} hauteur={etat.hauteur} tour={tour} />
      <button type="button" className="btn doux" onClick={() => setTour((t) => (t + 1) % 4)}>⟳ Tourner</button>
    </div>
  )
  if (role === 0)
    return (
      <div className="construis">
        {jauge}
        <p className="aide">Voici le modèle. Décris-le : l’autre ne le voit pas. Le côté marqué <b className="devant">devant</b> est le même pour vous deux.</p>
        {scene(etat.modele)}
      </div>
    )
  return (
    <div className="construis">
      {jauge}
      <p className="aide">Construis ce que l’autre te décrit : choisis une couleur, puis touche une case (vue de dessus) pour y empiler un bloc.</p>
      <div className="etabli">
        <div>
          <div className="palette" role="radiogroup" aria-label="Couleur">
            {TEINTES.slice(0, etat.couleurs).map((t, i) => (
              <button key={t.nom} type="button" role="radio" aria-checked={!gomme && couleur === i} aria-label={t.nom} title={t.nom} className={!gomme && couleur === i ? 'on' : ''} style={{ background: t.c }} onClick={() => { setCouleur(i); setGomme(false) }} />
            ))}
            <button type="button" role="radio" aria-checked={gomme} className={`gomme${gomme ? ' on' : ''}`} aria-label="Enlever un bloc" title="Enlever un bloc" onClick={() => setGomme(true)}>⌫</button>
          </div>
          <div className="plan-dessus" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
            {etat.piles.map((p, c) => (
              <button key={c} type="button" disabled={!actif} aria-label={`Rangée ${Math.floor(c / n) + 1}, colonne ${(c % n) + 1}, ${p.length} blocs`}
                style={{ background: p.length ? TEINTES[p[p.length - 1]].c : undefined }}
                onClick={() => agir(gomme ? { type: 'retirer', c } : { type: 'poser', c, couleur })}
                onContextMenu={(e) => { e.preventDefault(); agir({ type: 'retirer', c }) }}>
                {p.length || ''}
              </button>
            ))}
          </div>
          <p className="devant centre">▲ devant</p>
        </div>
        {scene(etat.piles)}
      </div>
      <div className="rang">
        <button type="button" className="btn doux" disabled={!actif} onClick={() => agir({ type: 'vider' })}>Tout enlever</button>
        <button type="button" className="btn" disabled={!actif || etat.dernier !== null || !etat.piles.some((p) => p.length)} onClick={() => agir({ type: 'verifier' })}>Vérifier</button>
      </div>
    </div>
  )
}

const ombre = (hex: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`

/** Vue 3D simple (isométrique), dessinée du fond vers l'avant. `tour` : quarts de tour. */
function Blocs({ piles, cote, hauteur, tour }: { piles: Piles; cote: number; hauteur: number; tour: number }) {
  const L = 26
  const H = 24
  const tourner = (x: number, y: number) => { let a = x, b = y; for (let i = 0; i < tour; i++) [a, b] = [cote - 1 - b, a]; return [a, b] }
  const pt = (x: number, y: number, z: number) => [(x - y) * L, (x + y) * L * 0.55 - z * H]
  const poly = (...p: number[][]) => p.map((q) => q.join()).join(' ')
  const l = piles.map((pile, i) => { const [x, y] = tourner(i % cote, Math.floor(i / cote)); return { pile, x, y } }).sort((a, b) => a.x + a.y - b.x - b.y)
  const large = cote * L + 34
  const haut = hauteur * H + 12
  // « devant » = le bas du plan vu de dessus (y = cote), qui tourne avec la vue.
  const milieu = [[cote / 2, cote + 0.9], [-0.9, cote / 2], [cote / 2, -0.9], [cote + 0.9, cote / 2]][tour]
  const [dx, dy] = pt(milieu[0], milieu[1], 0)
  return (
    <svg className="blocs" viewBox={`${-large} ${-haut} ${large * 2} ${haut + cote * L * 1.1 + 22}`} role="img" aria-label="Construction en 3D">
      <polygon points={poly(pt(0, 0, 0), pt(cote, 0, 0), pt(cote, cote, 0), pt(0, cote, 0))} className="socle" />
      {Array.from({ length: cote - 1 }, (_, i) => (
        <g key={i} className="socle-traits">
          <polyline points={poly(pt(i + 1, 0, 0), pt(i + 1, cote, 0))} /><polyline points={poly(pt(0, i + 1, 0), pt(cote, i + 1, 0))} />
        </g>
      ))}
      <text x={dx} y={dy + 4} className="devant-3d">devant</text>
      {l.flatMap(({ pile, x, y }) => pile.map((c, z) => {
        const t = TEINTES[c].c
        return (
          <g key={`${x},${y},${z}`} stroke={ombre(t, 0.45)} strokeWidth=".8" strokeLinejoin="round">
            <polygon points={poly(pt(x, y + 1, z), pt(x + 1, y + 1, z), pt(x + 1, y + 1, z + 1), pt(x, y + 1, z + 1))} fill={ombre(t, 0.82)} />
            <polygon points={poly(pt(x + 1, y, z), pt(x + 1, y + 1, z), pt(x + 1, y + 1, z + 1), pt(x + 1, y, z + 1))} fill={ombre(t, 0.64)} />
            <polygon points={poly(pt(x, y, z + 1), pt(x + 1, y, z + 1), pt(x + 1, y + 1, z + 1), pt(x, y + 1, z + 1))} fill={t} />
          </g>
        )
      }))}
    </svg>
  )
}

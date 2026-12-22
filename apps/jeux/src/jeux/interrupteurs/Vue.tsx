import { Croix, Oiseau, useClavier } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import { appui, PLANS, type Action, type Etat } from './logique'

const SIGNES: Record<string, string> = { a: '●', b: '▲', c: '■' }

export function Vue({ etat, role, agir, actif }: PropsVue<Etat, Action>) {
  const p = PLANS[etat.niveau]
  const on = appui(p, etat.pos)
  const aller = (d: 0 | 1 | 2 | 3) => { if (actif) agir({ type: 'aller', d }) }
  useClavier(actif, aller, 150)
  return (
    <div className="grille-jeu">
      <div className="barre-info"><span>Pas : {etat.pas}</span><span>Le mieux : {p.par}</span><button type="button" className="btn doux petit" disabled={!actif} onClick={() => agir({ type: 'recommencer' })}>↺ Au départ</button></div>
      <div className="grille" style={{ '--l': p.l, '--h': p.h } as React.CSSProperties}>
        {[...p.c].map((c, i) => {
          const k = c.toLowerCase()
          const porte = 'ABC'.includes(c)
          const plaque = 'abc'.includes(c)
          const classe = c === '#' ? 'mur' : plaque ? `plaque t-${k}${on.includes(k) ? ' bas' : ''}` : porte ? `barriere t-${k}${on.includes(k) ? ' ouverte' : ''}` : c === 'S' ? 'nid' : c === 'm' ? 'dalle miel' : c === 'n' ? 'dalle prune' : 'sol'
          return <span key={i} className={`case ${classe}`}><i>{plaque || porte ? SIGNES[k] : c === 'S' ? '🪺' : c === 'm' || c === 'n' ? '♦' : ''}</i></span>
        })}
        {([0, 1] as const).map((r) => (
          <span key={r} className={`pion${r === role ? ' moi' : ''}`} style={{ '--x': etat.pos[r] % p.l, '--y': Math.floor(etat.pos[r] / p.l) } as React.CSSProperties}><Oiseau role={r} taille={100} /></span>
        ))}
      </div>
      <Croix aller={aller} repete={150} />
    </div>
  )
}

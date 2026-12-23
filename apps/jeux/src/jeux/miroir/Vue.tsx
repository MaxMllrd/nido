import { Croix, Oiseau, useClavier } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import { PLANS, type Action, type Etat } from './logique'

export function Vue({ etat, role, agir, actif, temps, noms }: PropsVue<Etat, Action>) {
  const p = PLANS[etat.niveau]
  const axes = role === 0 ? [1, 3] : [0, 2]
  const aller = (d: 0 | 1 | 2 | 3) => { if (actif && axes.includes(d)) agir({ type: 'aller', d }) }
  useClavier(actif, aller, 220)
  const secoue = etat.chute !== null && temps() - etat.chute < 600
  return (
    <div className="grille-jeu miroir">
      <div className="barre-info"><span>Coups : {etat.coups}</span><span>Le mieux : {p.par}</span><button type="button" className="btn doux petit" disabled={!actif} onClick={() => agir({ type: 'recommencer' })}>↺ Au départ</button></div>
      <p className="aide">Tu commandes <b>{role === 0 ? 'gauche et droite' : 'haut et bas'}</b>, {noms[1 - role]} commande <b>{role === 0 ? 'haut et bas' : 'gauche et droite'}</b>. À droite, tout est en miroir.</p>
      <div className={`miroirs${secoue ? ' secoue' : ''}`} key={etat.chute ?? 0}>
        {[p.gauche, p.droite].map((s, k) => (
          <div key={k} className="grille" style={{ '--l': s.l, '--h': s.c.length / s.l } as React.CSSProperties}>
            {[...s.c].map((c, i) => <span key={i} className={`case ${c === '#' ? 'mur' : c === 'x' ? 'trou' : c === 'S' ? 'nid' : 'sol'}`}><i>{c === 'S' ? '🪺' : ''}</i></span>)}
            <span className="pion moi" style={{ '--x': etat.pos[k] % s.l, '--y': Math.floor(etat.pos[k] / s.l) } as React.CSSProperties}><Oiseau role={k as 0 | 1} taille={100} face={k ? -1 : 1} /></span>
          </div>
        ))}
      </div>
      <Croix aller={aller} axes={axes} repete={220} />
    </div>
  )
}

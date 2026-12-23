import { Croix, Oiseau, useClavier, useTic } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import { placeGarde, type Action, type Etat } from './logique'

const min = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function Vue({ etat: s, role, agir, temps, actif, noms }: PropsVue<Etat, Action>) {
  useTic(100, actif)
  const t = temps()
  const aller = (d: 0 | 1 | 2 | 3) => { if (actif) agir(role === 0 ? { type: 'aller', d } : { type: 'fleche', d }) }
  useClavier(actif, aller, role === 0 ? 170 : 600)
  const garde = placeGarde(s.garde, t)
  const x = s.pos % s.l
  const y = Math.floor(s.pos / s.l)
  const choc = s.aie && t - s.aie.t < 900
  const fleche = s.fleche && t - s.fleche.t < 2500 ? s.fleche.d : null
  const voit = (i: number) => role === 1 || Math.max(Math.abs((i % s.l) - x), Math.abs(Math.floor(i / s.l) - y)) <= 1
  return (
    <div className="grille-jeu guide">
      <div className="barre-info">
        <span aria-label={`${s.coeurs} cœurs`}>{'❤️'.repeat(Math.max(0, s.coeurs))}{'🖤'.repeat(3 - Math.max(0, s.coeurs))}</span>
        <span>🔑 {s.prises.length} / {s.cles.length}</span><span>⏱ {min(s.limite - t)}</span>
      </div>
      <p className="aide">
        {role === 0 ? <>Tu es dans le noir et tu ne vois que les murs tout près. <b>Écoute {noms[1]}</b> : clés d’abord, sortie ensuite.</>
          : <>Tu vois tout, sauf que tu ne peux pas bouger. Guide {noms[0]} vers les clés 🔑 puis le nid 🪺, loin des pièges{s.garde.length ? ' et du renard 🦊' : ''}. Tes flèches s’affichent chez {noms[0]}.</>}
      </p>
      <div className={`grille${role === 0 ? ' noir' : ''}${choc ? ' choc' : ''}`} style={{ '--l': s.l, '--h': s.l } as React.CSSProperties}>
        {[...s.murs].map((c, i) => {
          const vu = voit(i)
          const signe = role === 1 || i === s.pos ? (i === s.sortie ? '🪺' : s.cles.includes(i) && !s.prises.includes(i) ? '🔑' : role === 1 && s.pieges.includes(i) ? '🕳️' : '') : ''
          return <span key={i} className={`case ${!vu ? 'nuit' : c === '#' ? 'mur' : 'sol'}`}><i>{vu ? signe : ''}</i></span>
        })}
        {role === 1 && garde >= 0 && <span className="pion lent" style={{ '--x': garde % s.l, '--y': Math.floor(garde / s.l) } as React.CSSProperties}><em>🦊</em></span>}
        <span className="pion moi" style={{ '--x': x, '--y': y } as React.CSSProperties}><Oiseau role={0} taille={100} dort={!!choc} /></span>
        {fleche !== null && <span key={s.fleche!.t} className="pion signal" style={{ '--x': x + [0, 1, 0, -1][fleche], '--y': y + [-1, 0, 1, 0][fleche] } as React.CSSProperties}><em>{['⬆', '➡', '⬇', '⬅'][fleche]}</em></span>}
      </div>
      {choc && <p className="retour" role="status">{s.aie!.quoi === 'piege' ? 'Un trou ! Retour au départ.' : 'Le renard ! Retour au départ.'}</p>}
      <Croix aller={aller} repete={role === 0 ? 170 : 600} />
    </div>
  )
}

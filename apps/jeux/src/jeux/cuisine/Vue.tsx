import { Croix, Oiseau, useClavier, useTic } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import { BRULE, CAISSES, COUPS, cuisson, CUIT, DUREE, NIVEAUX, RECETTES, type Action, type Etat, type Ingredient, type Objet } from './logique'

const IMAGE: Record<Ingredient, string> = { tomate: '🍅', salade: '🥬', steak: '🥩', pain: '🍞' }
const POSTES: Record<string, string> = { A: '🍽️', B: '🔪', F: '🔥', E: '🛎️', X: '🗑️' }
const TITRE: Record<string, string> = { A: 'Assiettes', B: 'Planche à découper', F: 'Feu', E: 'Passe : servir ici', X: 'Poubelle', '#': 'Plan de travail', T: 'Tomates', L: 'Salades', V: 'Steaks', P: 'Pains' }

function Chose({ o, t }: { o: Objet; t: number }) {
  if (o.k === 'assiette') return <span className="assiette">{o.plat.map((i) => <b key={i}>{IMAGE[i]}</b>)}</span>
  const c = o.coups < 0 ? 'brule' : o.feu !== null ? cuisson(o, t) : o.i === 'steak' && o.pret ? 'cuit' : 'cru'
  return (
    <span className={`ing ${o.i === 'steak' ? c : ''}${o.pret && o.i !== 'pain' ? ' pret' : ''}`}>
      {c === 'brule' ? '⬛' : IMAGE[o.i]}
      {!o.pret && o.coups > 0 && <progress max={COUPS} value={o.coups} />}
      {o.feu !== null && <progress className={c} max={c === 'cru' ? CUIT : BRULE - CUIT} value={c === 'cru' ? t - o.feu : t - o.feu - CUIT} />}
    </span>
  )
}

export function Vue({ etat: s, role, agir, temps, actif }: PropsVue<Etat, Action>) {
  useTic(100, actif)
  const n = NIVEAUX[s.niveau]
  const t = temps()
  const aller = (d: 0 | 1 | 2 | 3) => { if (actif) agir({ type: 'aller', d }) }
  const action = () => { if (actif) agir({ type: 'agir' }) }
  useClavier(actif, aller, 150, { Space: action, KeyE: action, Enter: action })
  const reste = Math.max(0, Math.ceil((DUREE - t) / 1000))
  const moi = s.cuisiniers[role]
  const face = moi.pos + [-n.l, 1, n.l, -1][moi.d]
  return (
    <div className="grille-jeu cuisine">
      <div className="barre-info"><span className={reste <= 20 ? 'faux' : ''}>⏱ {Math.floor(reste / 60)}:{String(reste % 60).padStart(2, '0')}</span><b>{s.points} points</b><span>★ dès {n.paliers[0]}</span></div>
      <ul className="commandes-cuisine" aria-label="Commandes">
        {s.commandes.map((c) => (
          <li key={c.id} className={c.limite - t < 15_000 ? 'presse' : ''}>
            <strong>{RECETTES[c.r].nom}</strong>
            <span>{RECETTES[c.r].plat.map((i) => <i key={i}>{IMAGE[i]}{i === 'steak' ? <sup>🔥</sup> : i !== 'pain' ? <sup>🔪</sup> : null}</i>)}</span>
            <progress max={c.limite - c.debut} value={Math.max(0, c.limite - t)} />
          </li>
        ))}
        {!s.commandes.length && <li className="attente-cmd">Les commandes arrivent…</li>}
      </ul>
      <div className="grille" style={{ '--l': n.l, '--h': n.h } as React.CSSProperties}>
        {[...n.c].map((c, i) => (
          <span key={i} title={TITRE[c]} className={`case ${c === '.' ? 'carrelage' : c === '#' ? 'plan' : `poste p-${c}`}${i === face && c !== '.' ? ' en-face' : ''}`}>
            <i>{CAISSES[c] ? IMAGE[CAISSES[c]] : POSTES[c] ?? ''}</i>
            {s.objets[i] && <Chose o={s.objets[i]} t={t} />}
          </span>
        ))}
        {s.cuisiniers.map((c, r) => (
          <span key={r} className={`pion${r === role ? ' moi' : ''}`} style={{ '--x': c.pos % n.l, '--y': Math.floor(c.pos / n.l) } as React.CSSProperties}>
            <Oiseau role={r as 0 | 1} taille={100} face={c.d === 3 ? -1 : 1} />
            {c.main && <span className="en-main"><Chose o={c.main} t={t} /></span>}
          </span>
        ))}
        {s.info && t - s.info.t < 1600 && <span className={`info-cuisine ${s.info.bon ? 'vrai' : 'faux'}`} role="status">{s.info.texte}</span>}
      </div>
      <div className="commandes">
        <Croix aller={aller} repete={150} />
        <button type="button" className="touche fort action" onPointerDown={(e) => { e.preventDefault(); action() }}>✋<small>Prendre, poser, couper</small></button>
      </div>
      <p className="clavier">Flèches ou ZQSD pour marcher, <b>Espace</b> pour agir</p>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Repete, useTic } from '../../noyau/outils'
import { jouer } from '../../noyau/sons'
import type { PropsVue } from '../../noyau/types'
import { chrono, COULEURS, LAB, type Action, type Condition, type Couleur, type Etat, type Manuel, type Module } from './logique'

const TEINTE: Record<Couleur, string> = { rouge: '#ef4444', bleu: '#3b82f6', jaune: '#facc15', vert: '#22c55e', blanc: '#f8fafc' }

export function Vue(p: PropsVue<Etat, Action>) {
  return p.role === 0 ? <Bombe {...p} /> : <LeManuel {...p} />
}

function Entete({ etat, temps, actif }: PropsVue<Etat, Action>) {
  useTic(200, actif)
  const reste = etat.limite - temps()
  const s = Math.ceil(reste / 1000)
  useEffect(() => { if (actif && s > 0 && s <= 30) jouer('tic') }, [s, actif])
  return (
    <div className={`bombe-tete${reste < 30_000 ? ' urgent' : ''}`}>
      <span className="bombe-chrono" role="timer">{chrono(reste)}</span>
      <span className="bombe-erreurs" aria-label={`${etat.erreurs} erreur sur ${etat.max}`}>
        {Array.from({ length: etat.max }, (_, i) => <i key={i} className={i < etat.erreurs ? 'on' : ''}>✕</i>)}
      </span>
      <span className="bombe-serie">N° {etat.serie}</span>
    </div>
  )
}

function Bombe(p: PropsVue<Etat, Action>) {
  const { etat, agir, temps, actif } = p
  return (
    <div className="bombe">
      <Entete {...p} />
      <div className="bombe-modules">
        {etat.modules.map((m, i) => (
          <section key={i} className={`module${m.ok ? ' ok' : ''}`} aria-label={`Module ${i + 1}`}>
            <i className="voyant" aria-label={m.ok ? 'désamorcé' : 'actif'} />
            <fieldset disabled={m.ok || !actif}>
              <Corps m={m} i={i} agir={agir} reste={() => etat.limite - temps()} />
            </fieldset>
          </section>
        ))}
      </div>
    </div>
  )
}

function Corps({ m, i, agir, reste }: { m: Module; i: number; agir: (a: Action) => void; reste: () => number }) {
  const [code, setCode] = useState('')
  switch (m.type) {
    case 'fils':
      return (
        <div className="fils">
          {m.fils.map((c, f) => (
            <button key={f} type="button" className={m.coupes.includes(f) ? 'coupe' : ''} style={{ '--c': TEINTE[c] } as React.CSSProperties}
              aria-label={`Couper le fil ${f + 1}, ${c}`} disabled={m.coupes.includes(f)} onClick={() => agir({ m: i, type: 'couper', fil: f })}>
              <span>{f + 1}</span><b /><em>{c}</em>
            </button>
          ))}
        </div>
      )
    case 'symboles':
      return (
        <div className="touches4">
          {m.touches.map((s) => (
            <button key={s} type="button" className={m.faits.includes(s) || m.ok ? 'fait' : ''} onClick={() => agir({ m: i, type: 'touche', s })}>{s}{'\uFE0E'}</button>
          ))}
        </div>
      )
    case 'code':
      return (
        <form className="code" onSubmit={(e) => { e.preventDefault(); if (code.length === 3) { agir({ m: i, type: 'code', code }); setCode('') } }}>
          <div className="code-ecran"><i style={{ background: TEINTE[m.lampe] }} /><small>lampe {m.lampe}</small><strong>{m.lettre}</strong></div>
          <input inputMode="numeric" pattern="[0-9]{3}" maxLength={3} placeholder="3 chiffres" aria-label="Code à 3 chiffres" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button className="btn" disabled={code.length !== 3}>Valider</button>
        </form>
      )
    case 'bouton':
      return (
        <button type="button" className="gros-bouton" style={{ background: TEINTE[m.couleur], color: m.couleur === 'jaune' || m.couleur === 'blanc' ? '#111' : '#fff' }} onClick={() => agir({ m: i, type: 'appuyer', reste: reste() })}>
          {m.mot}<small>bouton {m.couleur}</small>
        </button>
      )
    case 'labyrinthe':
      return (
        <div className="lab-zone">
          <Labyrinthe pos={m.pos} but={m.but} repere={m.repere} />
          <div className="lab-croix">
            {(['▲', '▶', '▼', '◀'] as const).map((f, d) => (
              <Repete key={d} nom={['Haut', 'Droite', 'Bas', 'Gauche'][d]} className={`touche mini dir${d}`} repete={400} faire={() => agir({ m: i, type: 'bouger', d: d as 0 })}>{f}</Repete>
            ))}
          </div>
        </div>
      )
  }
}

function Labyrinthe({ murs, pos, but, repere }: { murs?: number[]; pos?: number; but?: number; repere: string }) {
  return (
    <svg viewBox="-3 -3 106 106" className="lab" role="img" aria-label={`Labyrinthe ${repere}`}>
      {Array.from({ length: LAB * LAB }, (_, i) => {
        const x = (i % LAB) * 20
        const y = Math.floor(i / LAB) * 20
        return (
          <g key={i}>
            <circle cx={x + 10} cy={y + 10} r="1.6" className="lab-point" />
            {murs && (murs[i] & 1) > 0 && <path d={`M${x} ${y}h20`} />}
            {murs && (murs[i] & 8) > 0 && <path d={`M${x} ${y}v20`} />}
            {murs && (murs[i] & 2) > 0 && <path d={`M${x + 20} ${y}v20`} />}
            {murs && (murs[i] & 4) > 0 && <path d={`M${x} ${y + 20}h20`} />}
          </g>
        )
      })}
      {!murs && <rect x="0" y="0" width="100" height="100" className="lab-cadre" />}
      <text x="50" y="57" className="lab-repere">{repere}</text>
      {but !== undefined && <path d={`M${(but % LAB) * 20 + 10} ${Math.floor(but / LAB) * 20 + 4}l6 11h-12z`} className="lab-but" />}
      {pos !== undefined && <circle cx={(pos % LAB) * 20 + 10} cy={Math.floor(pos / LAB) * 20 + 10} r="5.5" className="lab-moi" />}
    </svg>
  )
}

const dire = (c: Condition) => {
  switch (c.type) {
    case 'aucun': return <>il n’y a <b>aucun fil {c.c}</b></>
    case 'plusieurs': return <>il y a <b>plusieurs fils {c.c}s</b></>
    case 'dernier': return <>le <b>dernier</b> fil est <b>{c.c}</b></>
    case 'premier': return <>le <b>premier</b> fil est <b>{c.c}</b></>
    case 'pair': return <>le numéro de série finit par un <b>chiffre pair</b></>
    case 'nombre': return <>il y a exactement <b>{c.n} fils</b></>
  }
}
const lequel = (n: number) => (n < 0 ? 'le dernier fil' : ['le premier fil', 'le deuxième fil', 'le troisième fil'][n])

function LeManuel(p: PropsVue<Etat, Action>) {
  const { etat } = p
  const m: Manuel = etat.manuel
  const types = [...new Set(etat.modules.map((x) => x.type))]
  const [page, setPage] = useState<Module['type']>(types[0])
  const NOMS: Record<Module['type'], string> = { fils: 'Fils', symboles: 'Symboles', code: 'Code', bouton: 'Bouton', labyrinthe: 'Labyrinthe' }
  return (
    <div className="manuel">
      <Entete {...p} />
      <p className="aide">Tu as le manuel, l’autre a la bombe. Pose des questions, puis donne tes ordres. Faits : {etat.modules.filter((x) => x.ok).length} sur {etat.modules.length}.</p>
      <div className="onglets" role="tablist">
        {types.map((t) => <button key={t} role="tab" aria-selected={page === t} className={page === t ? 'on' : ''} onClick={() => setPage(t)}>{NOMS[t]}</button>)}
      </div>
      <article className="page">
        {page === 'fils' && (
          <>
            <h3>Les fils</h3>
            <p>Les fils se comptent de haut en bas. Prends la <b>première ligne vraie</b> :</p>
            <ol>{m.fils.map((r, i) => <li key={i}>{r.si ? <>{/^(aucun|plusieurs|nombre)$/.test(r.si.type) ? 'S’' : 'Si '}{dire(r.si)}, coupe <b>{lequel(r.couper)}</b>.</> : <>Sinon, coupe <b>{lequel(r.couper)}</b>.</>}</li>)}</ol>
          </>
        )}
        {page === 'symboles' && (
          <>
            <h3>Les symboles</h3>
            <p>Une seule colonne contient les quatre symboles de la bombe. Il faut les toucher <b>de haut en bas</b> de cette colonne.</p>
            <div className="colonnes">{m.colonnes.map((c, i) => <div key={i}>{c.map((s) => <span key={s}>{s}{'\uFE0E'}</span>)}</div>)}</div>
          </>
        )}
        {page === 'code' && (
          <>
            <h3>Le code</h3>
            <p>Croise la couleur de la lampe et la lettre affichée.</p>
            <table>
              <thead><tr><th />{m.codes.lettres.map((l) => <th key={l}>{l}</th>)}</tr></thead>
              <tbody>{m.codes.lampes.map((c, i) => <tr key={c}><th><i className="puce" style={{ background: TEINTE[c] }} />{c}</th>{m.codes.table[i].map((v, j) => <td key={j}>{v}</td>)}</tr>)}</tbody>
            </table>
          </>
        )}
        {page === 'bouton' && (
          <>
            <h3>Le bouton</h3>
            <p>Il faut appuyer pendant que le chronomètre <b>montre le bon chiffre</b>, n’importe où dans l’affichage.</p>
            <table><tbody>{COULEURS.map((c) => <tr key={c}><th><i className="puce" style={{ background: TEINTE[c] }} />{c}</th><td>{m.boutons.find((b) => b.couleur === c)!.chiffre}</td></tr>)}</tbody></table>
            <p>Attention : si le bouton dit <b>{m.motInverse}</b>, prends le chiffre suivant (après 5, c’est 0).</p>
          </>
        )}
        {page === 'labyrinthe' && (
          <>
            <h3>Le labyrinthe</h3>
            <p>Trouve le plan qui a le même signe au centre. L’autre ne voit pas les murs : en toucher un compte comme une erreur.</p>
            <div className="labs">{m.labyrinthes.map((l) => <Labyrinthe key={l.repere} {...l} />)}</div>
          </>
        )}
      </article>
    </div>
  )
}

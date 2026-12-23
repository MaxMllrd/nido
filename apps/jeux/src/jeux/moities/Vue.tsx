import { useState } from 'react'
import { useTic } from '../../noyau/outils'
import type { PropsVue } from '../../noyau/types'
import type { Action, Etat, Serrure, VueBalance, VueChemin, VueChiffre, VueCommun, VueSegments } from './logique'

const TITRES: Record<Serrure['type'], [string, string]> = {
  chiffre: ['Le code secret', 'L’un a la clé, l’autre a le message.'],
  segments: ['Les chiffres coupés', 'Chacun voit une moitié des traits. Ensemble, ils forment 4 chiffres.'],
  chemin: ['Le mot caché', 'L’un a la grille, l’autre a le chemin.'],
  balance: ['La balance', 'Chacun a une partie des calculs. Entrez les chiffres dans l’ordre demandé.'],
  commun: ['Le point commun', 'Une seule image est chez vous deux. Laquelle ?'],
}

export function Vue({ etat, role, agir, temps, actif }: PropsVue<Etat, Action>) {
  useTic(500, actif)
  const [texte, setTexte] = useState('')
  const s = etat.serrures[Math.min(etat.n, etat.serrures.length - 1)]
  const vue = s.vues[role]
  const rouge = etat.ratee && temps() - etat.ratee.t < 1800
  const sec = Math.floor(temps() / 1000)
  const envoyer = (t: string) => { if (t.trim()) agir({ type: 'repondre', n: etat.n, texte: t }); setTexte('') }
  return (
    <div className="moities">
      <div className="serrures" aria-label={`Serrure ${etat.n + 1} sur ${etat.serrures.length}`}>
        {etat.serrures.map((_, i) => <span key={i} className={i < etat.n ? 'ok' : i === etat.n ? 'ici' : ''}>{i < etat.n ? '🔓' : '🔒'}</span>)}
        <time>{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}</time>
      </div>
      <section className={`carte porte${rouge ? ' non' : ''}`} key={etat.n}>
        <h3>{TITRES[s.type][0]}</h3>
        <p className="aide">{TITRES[s.type][1]}</p>
        <Indice type={s.type} vue={vue} choisir={envoyer} actif={actif} />
        {s.type !== 'commun' && (
          <form className="reponse" onSubmit={(e) => { e.preventDefault(); envoyer(texte) }}>
            <input value={texte} onChange={(e) => setTexte(e.target.value)} maxLength={12} autoComplete="off" autoCapitalize="characters"
              inputMode={s.type === 'chemin' ? 'text' : 'numeric'} placeholder={s.type === 'chemin' ? 'Le mot' : s.type === 'balance' ? '3 chiffres' : '4 chiffres'} aria-label="Réponse" />
            <button className="btn" disabled={!texte.trim() || !actif}>Ouvrir</button>
          </form>
        )}
        <p className="retour" role="status">{rouge ? `« ${etat.ratee!.texte} » : non, +15 s` : ' '}</p>
      </section>
    </div>
  )
}

function Indice({ type, vue, choisir, actif }: { type: Serrure['type']; vue: unknown; choisir: (t: string) => void; actif: boolean }) {
  if (type === 'chiffre') {
    const v = vue as VueChiffre
    return v.table
      ? <div className="table-formes">{v.table.map(([f, n]) => <div key={f}><span>{f}</span><b>{n}</b></div>)}</div>
      : <div className="suite">{v.suite!.map((f, i) => <span key={i}>{f}</span>)}</div>
  }
  if (type === 'segments') return <div className="afficheur">{(vue as VueSegments).traits.map((t, i) => <Segments key={i} traits={t} />)}</div>
  if (type === 'chemin') {
    const v = vue as VueChemin
    return v.grille
      ? <div className="lettres">{v.grille.map((l, i) => <span key={i}>{l}</span>)}</div>
      : (
        <div className="chemin">
          <div className="lettres vide">{Array.from({ length: 25 }, (_, i) => <span key={i} className={i === v.depart ? 'depart' : ''}>{i === v.depart ? '●' : ''}</span>)}</div>
          <p>Pars du point, puis : <b className="pas">{v.pas!.join(' ')}</b></p>
        </div>
      )
  }
  if (type === 'balance') {
    const v = vue as VueBalance
    return (
      <div className="balance">
        {v.lignes.map((l) => <p key={l}>{l}</p>)}
        {v.demande && <p className="demande">La porte demande : {v.demande.join(' ')}</p>}
      </div>
    )
  }
  return <div className="images">{(vue as VueCommun).images.map((i) => <button key={i} type="button" disabled={!actif} onClick={() => choisir(i)}>{i}</button>)}</div>
}

const TRAITS: Record<string, string> = { a: 'M8 4h24', b: 'M35 7v23', c: 'M35 37v23', d: 'M8 63h24', e: 'M5 37v23', f: 'M5 7v23', g: 'M8 33.5h24' }
const Segments = ({ traits }: { traits: string }) => (
  <svg viewBox="0 0 40 67" role="img" aria-label={`traits ${[...traits].join(' ')}`}>
    {Object.entries(TRAITS).map(([k, d]) => <path key={k} d={d} className={traits.includes(k) ? 'on' : ''} />)}
  </svg>
)

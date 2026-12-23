import { useEffect } from 'react'
import type { PropsVue } from '../../noyau/types'
import { autre } from '../../noyau/types'
import { Oiseau } from '../../noyau/outils'
import { accords, type Action, type Etat } from './logique'
import { retenir } from './memoire'

/** Met le prénom à la place du premier « … », avec l'élision (« d’Anna », « qu’Hugo »). */
export const poser = (q: string, nom: string) => (/^[aeiouyhàâéèêëîïôœ]/i.test(nom) ? q.replace(/\b(d|qu)e …/, '$1’…') : q).replace('…', nom)

export function Vue({ etat, role, agir, noms, actif }: PropsVue<Etat, Action>) {
  const m = etat.manches[Math.min(etat.n, etat.manches.length - 1)]
  useEffect(() => retenir(m.q.q), [m.q.q])
  const moi = m.choix[role]
  const lui = m.choix[autre(role)]
  const surMoi = m.sujet === role
  const accord = etat.montre && moi === lui
  return (
    <div className="quiz">
      <div className="barre-info"><span>Question {Math.min(etat.n + 1, etat.manches.length)} / {etat.manches.length}</span><span>💞 {accords(etat)} accord{accords(etat) > 1 ? 's' : ''}</span></div>
      <section className="carte" key={etat.n}>
        <p className="quiz-sujet"><Oiseau role={m.sujet} taille={34} /> {surMoi ? 'Réponds pour toi, en vrai.' : `Devine ce que ${noms[m.sujet]} va répondre.`}</p>
        <h3>{poser(m.q.q, noms[m.sujet])}</h3>
        <div className="quiz-choix">
          {m.q.r.map((r, i) => (
            <button key={r} type="button" disabled={!actif || moi !== null} aria-pressed={moi === i}
              className={`${moi === i ? 'mien' : ''}${etat.montre && lui === i ? ' sien' : ''}`} onClick={() => agir({ type: 'choisir', n: etat.n, r: i })}>
              {r}
              <span className="quiz-qui">{moi === i && <Oiseau role={role} taille={24} />}{etat.montre && lui === i && <Oiseau role={autre(role)} taille={24} />}</span>
            </button>
          ))}
        </div>
        <div className="quiz-suite" role="status">
          {etat.montre ? (
            <><strong className={accord ? 'vrai' : 'faux'}>{accord ? 'D’accord ! 💞' : 'Raté… à vous d’en parler 😄'}</strong><button type="button" className="btn" disabled={!actif} onClick={() => agir({ type: 'suite', n: etat.n })}>Suite</button></>
          ) : <span className="doux-texte">{moi !== null ? `En attente de ${noms[autre(role)]}…` : lui !== null ? `${noms[autre(role)]} a répondu.` : ' '}</span>}
        </div>
      </section>
    </div>
  )
}

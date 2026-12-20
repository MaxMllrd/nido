import { useState } from 'react'
import { useStore } from '../lib/store'
import { saveScenario } from '../lib/scenarios'
import type { GameType, Review, Session } from '../lib/types'
import { Meter, SpeakBtn } from '../components/ui'
import { GAMES } from './Play'

const SKILLS: [keyof Review['skills'], string][] = [
  ['vocabulary', 'Vocabulaire'], ['grammar', 'Grammaire'], ['comprehension', 'Compréhension'], ['expression', 'Expression'],
]

export default function ReviewScreen({ game, review, xp, session, scenario, extra }: { game: GameType; review: Review; xp: number; session: Session; scenario?: any; extra?: any }) {
  const { profile, go, flash } = useStore()
  const [saved, setSaved] = useState(false)
  const g = GAMES.find((x) => x.key === game)!
  const score = Math.round(review.score ?? 0)
  const emoji = score >= 85 ? '🏆' : score >= 65 ? '🎉' : score >= 45 ? '💪' : '🌱'

  const keep = async () => {
    try { await saveScenario(game as 'interrogation' | 'survival', scenario, session.level, profile.id); setSaved(true); flash('Scénario ajouté à la bibliothèque !') }
    catch (e) { flash((e as Error).message, true) }
  }

  let headline = ''
  if (game === 'interrogation') headline = extra?.correct ? `Coupable démasqué : ${extra.culprit} !` : `Raté, c'était ${extra?.culprit}…`
  if (game === 'survival') headline = { success: 'Objectif atteint !', patience: 'Ton interlocuteur a perdu patience…', time: 'Temps écoulé !', quit: 'Partie abandonnée' }[extra?.outcome as string] ?? ''

  return (
    <div className="page full">
      <div className="card hero center col" style={{ alignItems: 'center' }}>
        <div style={{ fontSize: 46 }}>{emoji}</div>
        <p className="muted">{g.title}{headline ? ` · ${headline}` : ''}</p>
        <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }}>{score}<span style={{ fontSize: 22 }}>/100</span></div>
        <span className="pill" style={{ background: 'rgba(255,255,255,.22)', color: 'white' }}>+{xp} XP · 🔥 {profile.streak_current}</span>
      </div>

      {review.verdict_fr && <div className="card col"><h3>{game === 'interrogation' ? '⚖️ Le verdict' : '🎬 Le dénouement'}</h3><p>{review.verdict_fr}</p></div>}

      <div className="card col">
        <h3>💬 Le mot du coach</h3>
        <p>{review.summary_fr}</p>
        {!!review.strengths_fr?.length && <div className="row wrap" style={{ gap: 6 }}>{review.strengths_fr.map((s, i) => <span key={i} className="pill green">✓ {s}</span>)}</div>}
      </div>

      {!!review.errors?.length && (
        <div className="card col" style={{ gap: 14 }}>
          <h3>✏️ À retenir</h3>
          {review.errors.map((e, i) => (
            <div className="err" key={i}>
              <span className="o">{e.original}</span>
              <span className="c">{e.corrected} <SpeakBtn text={e.corrected} /></span>
              <span className="small muted">{e.explanation_fr}</span>
            </div>
          ))}
        </div>
      )}

      {!!review.words?.length && (
        <div className="card col">
          <h3>📚 Ajouté à ton lexique</h3>
          {review.words.map((w, i) => (
            <div key={i} className="row between">
              <span><b>{w.term}</b> <SpeakBtn text={w.term} /></span><span className="small muted">{w.translation_fr}</span>
            </div>
          ))}
        </div>
      )}

      {review.skills && (
        <div className="card col">
          <h3>📊 Cette partie</h3>
          {SKILLS.filter(([k]) => Number.isFinite(review.skills[k] as number)).map(([k, label]) => (
            <div key={k} className="skill-row"><span>{label}</span><Meter value={review.skills[k]} tone={review.skills[k] >= 70 ? 'green' : review.skills[k] >= 45 ? 'orange' : 'red'} /><b className="small">{Math.round(review.skills[k])}</b></div>
          ))}
        </div>
      )}

      {scenario?.generated && !saved && (
        <div className="card soft col">
          <p className="small">Ce scénario a été inventé par l'IA. Tu l'as aimé ?</p>
          <button className="btn ghost" style={{ background: 'white' }} onClick={keep}>⭐ Garder ce scénario</button>
        </div>
      )}

      <div className="row">
        <button className="btn line grow" onClick={() => go({ name: 'home' })}>Accueil</button>
        <button className="btn grow" onClick={() => go({ name: 'game', game, session })}>Rejouer</button>
      </div>
    </div>
  )
}

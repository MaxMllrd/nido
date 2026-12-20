import { useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { ai } from '../lib/ai'
import { Adaptive, TOTAL_QUESTIONS, WRITING_PROMPTS, type Question } from '../lib/placement'
import { LEVELS, type Level, type ErrorItem } from '../lib/types'
import { KeyNotice, Loading, Meter, TopBar } from '../components/ui'
import { LEVEL_DESC } from './Onboarding'

export default function Placement() {
  const { profile, setProfile, go, flash } = useStore()
  const test = useMemo(() => new Adaptive(), [])
  const [q, setQ] = useState<Question>(() => test.next())
  const [picked, setPicked] = useState<number | null>(null)
  const [count, setCount] = useState(1)
  const [phase, setPhase] = useState<'mcq' | 'writing' | 'evaluating' | 'result'>('mcq')
  const prompt = useMemo(() => WRITING_PROMPTS[Math.floor(Math.random() * WRITING_PROMPTS.length)], [])
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ level: Level; mcq: Level; feedback_fr: string; errors: ErrorItem[] } | null>(null)

  const choose = (i: number) => {
    if (picked !== null) return
    setPicked(i)
    test.answer(q, i)
    setTimeout(() => {
      if (count >= TOTAL_QUESTIONS) { setPhase('writing'); return }
      setQ(test.next()); setPicked(null); setCount((c) => c + 1)
    }, 700)
  }

  const evaluate = async () => {
    const mcq = test.estimate()
    setPhase('evaluating')
    try {
      const r = await ai<{ level: Level; feedback_fr: string; errors: ErrorItem[] }>('placement_writing', { prompt, text, mcqLevel: mcq })
      const w = LEVELS.includes(r.level) ? LEVELS.indexOf(r.level) : LEVELS.indexOf(mcq)
      // QCM 60 %, écrit 40 %, arrondi vers le bas pour ne pas démarrer trop haut
      const final = LEVELS[Math.floor(LEVELS.indexOf(mcq) * 0.6 + w * 0.4)]
      setResult({ level: final, mcq, feedback_fr: r.feedback_fr, errors: r.errors ?? [] })
      await supabase.from('parley_placement_tests').insert({
        user_id: profile.id, answers: test.history.map((h) => ({ level: h.q.level, text: h.q.text, correct: h.correct })),
        writing: { prompt, text, ...r }, result_level: final,
      })
      setPhase('result')
    } catch (e) {
      flash(`Évaluation impossible : ${(e as Error).message}. Niveau estimé sur le QCM.`, true)
      setResult({ level: mcq, mcq, feedback_fr: '', errors: [] })
      setPhase('result')
    }
  }

  const accept = async (level: Level) => {
    const { data } = await supabase.from('parley_profiles').update({ cefr_level: level }).eq('id', profile.id).select().single()
    if (data) setProfile(data)
    go({ name: 'home' })
  }

  const back = () => go(profile.cefr_level ? { name: 'progress' } : { name: 'onboarding' })

  if (phase === 'evaluating') return <div className="page full"><Loading text="L'IA lit ton texte…" /></div>

  if (phase === 'result' && result) return (
    <div className="page full">
      <TopBar title="Résultat du test" />
      <div className="card hero center col" style={{ alignItems: 'center' }}>
        <p className="muted">Ton niveau estimé</p>
        <div style={{ fontSize: 64, fontWeight: 800 }}>{result.level}</div>
        <p>{LEVEL_DESC[result.level]}</p>
      </div>
      {result.feedback_fr && <div className="card col"><h3>Ton texte</h3><p>{result.feedback_fr}</p>
        {result.errors.map((e, i) => <div className="err" key={i}><span className="o">{e.original}</span><span className="c">{e.corrected}</span><span className="small muted">{e.explanation_fr}</span></div>)}
      </div>}
      <button className="btn block" onClick={() => accept(result.level)}>C'est parti en {result.level} !</button>
      <p className="small muted center">Tu pourras changer de niveau à tout moment dans ton profil.</p>
    </div>
  )

  if (phase === 'writing') return (
    <div className="page full">
      <KeyNotice userId={profile.id} />
      <TopBar title="Dernière étape ✍️" onBack={back} />
      <div className="card col">
        <p className="muted small">Écris en anglais, sans traducteur, même si c'est imparfait :</p>
        <p className="bold">{prompt}</p>
        <textarea className="input" style={{ minHeight: 180 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write here…" autoCapitalize="sentences" />
        <p className="tiny muted">{text.trim().split(/\s+/).filter(Boolean).length} mots</p>
      </div>
      <button className="btn block" disabled={text.trim().split(/\s+/).length < 15} onClick={evaluate}>Évaluer mon niveau</button>
      <button className="btn line block" onClick={() => { const mcq = test.estimate(); setResult({ level: LEVELS[Math.max(0, LEVELS.indexOf(mcq) - 1)], mcq, feedback_fr: '', errors: [] }); setPhase('result') }}>Je ne sais pas encore écrire en anglais</button>
    </div>
  )

  return (
    <div className="page full">
      <TopBar title={`Question ${count}/${TOTAL_QUESTIONS}`} onBack={back} />
      <Meter value={(count - 1) / TOTAL_QUESTIONS * 100} />
      <div className="card col" style={{ gap: 14 }}>
        <span className="pill">{q.skill}</span>
        {q.context && <p className="card soft" style={{ fontStyle: 'italic' }}>{q.context}</p>}
        <h3 style={{ fontSize: 19 }}>{q.text}</h3>
        <div className="choices">
          {q.choices.map((c, i) => (
            <button key={i} className={`choice ${picked !== null && i === q.answer ? 'right' : ''} ${picked === i && i !== q.answer ? 'wrong' : ''}`} onClick={() => choose(i)}>{c}</button>
          ))}
        </div>
      </div>
      <button className="btn line" onClick={() => choose(-1)} disabled={picked !== null}>Je ne sais pas</button>
    </div>
  )
}

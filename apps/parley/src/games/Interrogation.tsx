import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { ai } from '../lib/ai'
import { pickScenario, type Scenario } from '../lib/scenarios'
import { finishGame, xpFor } from '../lib/progress'
import { groupOf, domainLabel } from '../lib/domains'
import type { ChatMsg, ErrorItem, Review, Session, WordItem } from '../lib/types'
import { Loading, RichText, SpeakBtn, TopBar } from '../components/ui'
import { useGameRow, mergeWords } from './useGameRow'

const MAX_QUESTIONS = 20
const AVATARS = ['🧔', '👩', '🧑‍🦱']

export default function Interrogation({ session, resume }: { session: Session; resume?: any }) {
  const { profile, setProfile, go, flash } = useStore()
  const [phase, setPhase] = useState<'loading' | 'intro' | 'play' | 'accuse' | 'reviewing' | 'error'>(resume ? 'play' : 'loading')
  const [scenario, setScenario] = useState<Scenario | null>(resume?.scenario ?? null)
  const [messages, setMessages] = useState<ChatMsg[]>(resume?.messages ?? [])
  const [errors, setErrors] = useState<ErrorItem[]>(resume?.state?.errors ?? [])
  const [words, setWords] = useState<WordItem[]>(resume?.state?.words ?? [])
  const [suspectId, setSuspectId] = useState<string>(resume?.state?.suspectId ?? 's1')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [accused, setAccused] = useState<string | null>(null)
  const [justification, setJustification] = useState('')
  const row = useGameRow(profile.id, 'interrogation', session, resume?.id)
  const endRef = useRef<HTMLDivElement>(null)

  const load = async (forceNew = false) => {
    setPhase('loading')
    try { setScenario(await pickScenario('interrogation', session, profile.id, forceNew)); setPhase('intro') }
    catch (e) { flash((e as Error).message, true); setPhase('error') }
  }
  useEffect(() => { if (!resume) load() }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, busy, suspectId])

  if (phase === 'loading') return <div className="page full"><Loading text="Le commissariat prépare ton enquête…" /></div>
  if (phase === 'error' || !scenario) return (
    <div className="page full"><TopBar title="L'Interrogatoire" onBack={() => go({ name: 'play' })} />
      <p>Impossible de préparer l'enquête pour le moment.</p><button className="btn" onClick={() => load()}>Réessayer</button></div>
  )
  const suspects: any[] = scenario.suspects ?? []
  const suspect = suspects.find((s) => s.id === suspectId) ?? suspects[0]
  const asked = messages.filter((m) => m.role === 'user').length

  const start = async () => { await row.create(scenario, { suspectId, errors: [], words: [] }); setPhase('play') }

  const send = async () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    const mine: ChatMsg = { role: 'user', text, suspectId }
    const next = [...messages, mine]
    setMessages(next); setBusy(true)
    try {
      const history = messages.filter((m) => m.suspectId === suspectId).map((m) => ({ role: m.role, text: m.text }))
      const r = await ai<any>('interrogation_turn', { level: session.level, scenario, suspectId, history, message: text })
      const note = r.understood === 'misunderstood' ? '🤔 Mal compris…' : r.understood === 'partial' ? '😕 Pas très clair' : undefined
      const updated: ChatMsg[] = [...next.slice(0, -1), { ...mine, note, errors: r.errors }, { role: 'ai', text: r.reply, who: suspect.name, suspectId, note: r.misunderstanding_fr || undefined }]
      const newErrors = [...errors, ...(r.errors ?? [])]
      const newWords = mergeWords(words, r.new_words)
      setMessages(updated); setErrors(newErrors); setWords(newWords)
      row.save({ messages: updated, state: { suspectId, errors: newErrors, words: newWords } })
    } catch (e) {
      flash((e as Error).message, true)
      setMessages(messages); setInput(text)
    }
    setBusy(false)
  }

  const accuse = async () => {
    const target = suspects.find((s) => s.id === accused)
    if (!target) return
    setPhase('reviewing')
    const correct = !!target.is_culprit
    try {
      const review = await ai<Review>('review', {
        gameType: 'interrogation', level: session.level, scenario, errors,
        history: [...messages.map((m) => ({ role: m.role, text: m.text, who: m.who })), { role: 'user', text: `I accuse ${target.name}. ${justification}` }],
        accusation: { name: target.name, correct, justification },
      })
      review.words = mergeWords(review.words, words)
      if (!review.verdict_fr) review.verdict_fr = correct ? 'Bravo, tu as trouvé le coupable !' : `Raté… ${scenario.truth}`
      const xp = xpFor(review.score) + (correct ? 15 : 0)
      if (row.id.current) {
        const p = await finishGame({ profile, gameId: row.id.current, review, xp, group: groupOf(scenario.domain), domain: scenario.domain, state: { suspectId, errors, words, accused: target.id, correct } })
        setProfile(p)
      }
      go({ name: 'review', game: 'interrogation', review, xp, session, scenario, extra: { correct, culprit: suspects.find((s) => s.is_culprit)?.name } })
    } catch (e) {
      flash((e as Error).message, true); setPhase('accuse')
    }
  }

  if (phase === 'reviewing') return <div className="page full"><Loading text="Le juge examine ton enquête et ton anglais…" /></div>

  if (phase === 'intro') return (
    <div className="page full">
      <TopBar title="L'Interrogatoire" onBack={() => go({ name: 'play' })} />
      <div className="card hero col">
        <span className="pill" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.2)', color: 'white' }}>{domainLabel(scenario.domain)} · {session.level}</span>
        <h2>🕵️ {scenario.title}</h2>
        <p>{scenario.pitch_fr}</p>
      </div>
      <div className="card col">
        <div className="row between"><h3>Le dossier</h3><SpeakBtn text={scenario.case_en} /></div>
        <p>{scenario.case_en}</p>
      </div>
      <div className="card col">
        <h3>Les suspects</h3>
        {suspects.map((s, i) => <div key={s.id} className="row"><span style={{ fontSize: 26 }}>{AVATARS[i % 3]}</span><div><b>{s.name}</b><p className="small muted">{s.role}</p></div></div>)}
      </div>
      <div className="card soft"><p className="small">💡 Pose tes questions en anglais (max {MAX_QUESTIONS}). Les suspects comprennent ce que tu écris <b>vraiment</b> : une faute peut les lancer sur une fausse piste. Quand tu es sûr, accuse le coupable.</p></div>
      <button className="btn block" onClick={start}>Commencer l'interrogatoire</button>
      {!scenario.generated && <button className="btn line block" onClick={() => load(true)}>Autre enquête (générée par l'IA)</button>}
    </div>
  )

  if (phase === 'accuse') return (
    <div className="page full">
      <TopBar title="Qui est coupable ?" onBack={() => setPhase('play')} />
      <div className="col">
        {suspects.map((s, i) => (
          <button key={s.id} className={`card game-card ${accused === s.id ? 'selected' : ''}`} onClick={() => setAccused(s.id)}>
            <span className="emoji">{AVATARS[i % 3]}</span><div><h3>{s.name}</h3><p className="small muted">{s.role}</p></div>
          </button>
        ))}
      </div>
      <label className="field">Explique pourquoi, en anglais (1-3 phrases)
        <textarea className="input" value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="I think it was… because…" />
      </label>
      <button className="btn block" disabled={!accused || justification.trim().length < 10} onClick={accuse}>⚖️ J'accuse !</button>
    </div>
  )

  const thread = messages.filter((m) => m.suspectId === suspectId)
  return (
    <div className="page full" style={{ gap: 10, paddingBottom: 0 }}>
      <TopBar title={scenario.title} onBack={() => go({ name: 'home' })}
        right={<button className="btn sm" onClick={() => setPhase('accuse')}>⚖️ Accuser</button>} />
      <div className="row" style={{ gap: 8 }}>
        {suspects.map((s, i) => (
          <button key={s.id} className={`chip grow ${s.id === suspectId ? 'on' : ''}`} style={{ justifyContent: 'center', padding: '8px 6px' }} onClick={() => setSuspectId(s.id)}>
            {AVATARS[i % 3]} {s.name.split(' ')[0]}
          </button>
        ))}
      </div>
      <p className="tiny muted center">{suspect.role} · question {asked}/{MAX_QUESTIONS}</p>
      <div className="chat">
        {!thread.length && <p className="muted small center" style={{ marginTop: 30 }}>{suspect.name} s'assoit en face de toi. Pose ta première question.</p>}
        {thread.map((m, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <div className={`bubble ${m.role}`}>
              {m.role === 'ai' && <div className="who">{m.who}</div>}
              {m.role === 'ai' ? <RichText text={m.text} /> : m.text}
              {m.role === 'ai' && <SpeakBtn text={m.text} />}
            </div>
            {m.role === 'user' && m.note && <div className="bubble-note">{m.note}</div>}
          </div>
        ))}
        {busy && <div className="typing">{suspect.name.split(' ')[0]} réfléchit</div>}
        <div ref={endRef} />
      </div>
      {asked >= MAX_QUESTIONS ? (
        <div className="composer"><button className="btn block" onClick={() => setPhase('accuse')}>Plus de questions : accuse le coupable !</button></div>
      ) : (
        <div className="composer">
          <textarea className="input" rows={1} value={input} placeholder={`Ask ${suspect.name.split(' ')[0]}…`} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} autoCapitalize="sentences" />
          <button className="btn" onClick={send} disabled={busy || !input.trim()}>➤</button>
        </div>
      )}
    </div>
  )
}

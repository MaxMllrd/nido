import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { ai } from '../lib/ai'
import { pickScenario, type Scenario } from '../lib/scenarios'
import { finishGame, xpFor } from '../lib/progress'
import { groupOf, domainLabel } from '../lib/domains'
import type { ChatMsg, ErrorItem, Review, Session, WordItem } from '../lib/types'
import { Loading, Meter, RichText, SpeakBtn, TopBar } from '../components/ui'
import { useGameRow, mergeWords } from './useGameRow'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, '0')}`

export default function Survival({ session, resume }: { session: Session; resume?: any }) {
  const { profile, setProfile, go, flash } = useStore()
  const st = resume?.state ?? {}
  const [phase, setPhase] = useState<'loading' | 'intro' | 'play' | 'reviewing' | 'error'>(resume ? 'play' : 'loading')
  const [scenario, setScenario] = useState<Scenario | null>(resume?.scenario ?? null)
  const [messages, setMessages] = useState<ChatMsg[]>(resume?.messages ?? [])
  const [errors, setErrors] = useState<ErrorItem[]>(st.errors ?? [])
  const [words, setWords] = useState<WordItem[]>(st.words ?? [])
  const [patience, setPatience] = useState<number>(st.patience ?? 100)
  const [progress, setProgress] = useState<number>(st.progress ?? 0)
  const [startedAt, setStartedAt] = useState<number | null>(st.startedAt ?? null)
  const [now, setNow] = useState(Date.now())
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const ended = useRef(false)
  const row = useGameRow(profile.id, 'survival', session, resume?.id)
  const endRef = useRef<HTMLDivElement>(null)

  const load = async (forceNew = false) => {
    setPhase('loading')
    try { setScenario(await pickScenario('survival', session, profile.id, forceNew)); setPhase('intro') }
    catch (e) { flash((e as Error).message, true); setPhase('error') }
  }
  useEffect(() => { if (!resume) load() }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, busy])
  useEffect(() => {
    if (phase !== 'play') return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [phase])

  const limit = scenario?.time_limit_sec ?? 300
  const left = startedAt ? Math.max(0, Math.round(limit - (now - startedAt) / 1000)) : limit

  useEffect(() => {
    if (phase === 'play' && startedAt && left <= 0 && !busy) end('time')
  }, [left, phase, busy])

  if (phase === 'loading') return <div className="page full"><Loading text="On prépare ta mise en situation…" /></div>
  if (phase === 'reviewing') return <div className="page full"><Loading text="Bilan en cours…" /></div>
  if (phase === 'error' || !scenario) return (
    <div className="page full"><TopBar title="Survie" onBack={() => go({ name: 'play' })} />
      <p>Impossible de préparer la situation.</p><button className="btn" onClick={() => load()}>Réessayer</button></div>
  )
  const character = scenario.character ?? { name: 'Character', role: '' }

  async function end(outcome: 'success' | 'patience' | 'time' | 'quit') {
    if (ended.current || !scenario) return
    ended.current = true
    setPhase('reviewing')
    const outcomeText = { success: 'The player reached the goal.', patience: 'The character lost patience and ended the conversation.', time: 'Time ran out before the goal was reached.', quit: 'The player gave up.' }[outcome]
    try {
      const review = await ai<Review>('review', {
        gameType: 'survival', level: session.level, scenario, errors, outcome: outcomeText,
        history: messages.map((m) => ({ role: m.role, text: m.text, who: m.who })),
      })
      review.words = mergeWords(review.words, words)
      const bonus = outcome === 'success' ? 20 + Math.round(left / 10) : 0
      const xp = xpFor(review.score) + bonus
      if (row.id.current) {
        const p = await finishGame({ profile, gameId: row.id.current, review, xp, group: groupOf(scenario.domain), domain: scenario.domain, state: { errors, words, patience, progress, startedAt, outcome } })
        setProfile(p)
      }
      go({ name: 'review', game: 'survival', review, xp, session, scenario, extra: { outcome } })
    } catch (e) {
      ended.current = false
      flash((e as Error).message, true); setPhase('play')
    }
  }

  const start = async () => {
    const first: ChatMsg[] = [{ role: 'ai', text: scenario.opening_line, who: character.name }]
    const t = Date.now()
    setMessages(first); setStartedAt(t); setNow(t)
    await row.create(scenario, { startedAt: t, patience: 100, progress: 0, errors: [], words: [] })
    row.save({ messages: first })
    setPhase('play')
  }

  const send = async () => {
    const text = input.trim()
    if (!text || busy) return
    setInput('')
    const mine: ChatMsg = { role: 'user', text }
    const next = [...messages, mine]
    setMessages(next); setBusy(true)
    try {
      const r = await ai<any>('survival_turn', { level: session.level, scenario, history: next.map((m) => ({ role: m.role, text: m.text })), secondsLeft: left })
      const note = r.understood === 'misunderstood' ? '🤔 Mal compris…' : r.understood === 'partial' ? '😕 Pas très clair' : undefined
      const updated: ChatMsg[] = [...next.slice(0, -1), { ...mine, note }, { role: 'ai', text: r.reply, who: character.name }]
      const newErrors = [...errors, ...(r.errors ?? [])]
      const newWords = mergeWords(words, r.new_words)
      const pat = Math.max(0, Math.min(100, Number(r.patience ?? patience)))
      const prog = Math.max(0, Math.min(100, Number(r.goal_progress ?? progress)))
      setMessages(updated); setErrors(newErrors); setWords(newWords); setPatience(pat); setProgress(prog)
      row.save({ messages: updated, state: { startedAt, patience: pat, progress: prog, errors: newErrors, words: newWords } })
      setBusy(false)
      if (r.goal_reached) setTimeout(() => end('success'), 1800)
      else if (pat <= 0) setTimeout(() => end('patience'), 1800)
    } catch (e) {
      flash((e as Error).message, true)
      setMessages(messages); setInput(text); setBusy(false)
    }
  }

  if (phase === 'intro') return (
    <div className="page full">
      <TopBar title="Survie" onBack={() => go({ name: 'play' })} />
      <div className="card hero col">
        <span className="pill" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.2)', color: 'white' }}>{domainLabel(scenario.domain)} · {session.level} · ⏱️ {fmt(limit)}</span>
        <h2>⏱️ {scenario.title}</h2>
        <p>{scenario.pitch_fr}</p>
      </div>
      <div className="card col">
        <h3>🎯 Ton objectif</h3>
        <p>{scenario.goal_fr}</p>
        {scenario.goal_en && <p className="small muted" lang="en">{scenario.goal_en}</p>}
        <hr />
        <p className="small muted">Face à toi : <b>{character.name}</b>, {character.role}.</p>
      </div>
      <div className="card soft"><p className="small">💡 Le chrono démarre dès que tu commences. Sois clair et poli : si tu galères, {character.name.split(' ')[0]} perdra patience. À 0, la conversation s'arrête.</p></div>
      <button className="btn block" onClick={start}>Démarrer le chrono</button>
      {!scenario.generated && <button className="btn line block" onClick={() => load(true)}>Autre situation (générée par l'IA)</button>}
    </div>
  )

  const tone = patience > 60 ? 'green' : patience > 30 ? 'orange' : 'red'
  return (
    <div className="page full" style={{ gap: 10, paddingBottom: 0 }}>
      <TopBar title={scenario.title} onBack={() => go({ name: 'home' })}
        right={<span className={`pill ${left < 60 ? 'red' : ''} timer`} style={{ fontSize: 15, padding: '6px 10px' }}>⏱️ {fmt(left)}</span>} />
      <div className="card" style={{ padding: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="col" style={{ gap: 4 }}><span className="tiny muted">😤 Patience de {character.name.split(' ')[0]}</span><Meter value={patience} tone={tone} /></div>
        <div className="col" style={{ gap: 4 }}><span className="tiny muted">🎯 Objectif</span><Meter value={progress} /></div>
      </div>
      <p className="tiny muted center">🎯 {scenario.goal_fr}{scenario.goal_en && <><br /><span lang="en">{scenario.goal_en}</span></>}</p>
      <div className="chat">
        {messages.map((m, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <div className={`bubble ${m.role}`}>
              {m.role === 'ai' && <div className="who">{m.who}</div>}
              {m.role === 'ai' ? <RichText text={m.text} /> : m.text}
              {m.role === 'ai' && <SpeakBtn text={m.text} />}
            </div>
            {m.role === 'user' && m.note && <div className="bubble-note">{m.note}</div>}
          </div>
        ))}
        {busy && <div className="typing">{character.name.split(' ')[0]} répond</div>}
        <div ref={endRef} />
      </div>
      <div className="composer">
        <button className="icon-btn" title="Abandonner" onClick={() => end('quit')}>🏳️</button>
        <textarea className="input" rows={1} value={input} placeholder="Your answer…" onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} autoCapitalize="sentences" />
        <button className="btn" onClick={send} disabled={busy || !input.trim()}>➤</button>
      </div>
    </div>
  )
}

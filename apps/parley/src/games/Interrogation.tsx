import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { ai } from '../lib/ai'
import { pickScenario, type Scenario } from '../lib/scenarios'
import { finishGame, xpFor } from '../lib/progress'
import { groupOf, domainLabel } from '../lib/domains'
import type { ChatMsg, ErrorItem, Review, Session, WordItem } from '../lib/types'
import { Loading, RichText, SpeakBtn, TopBar } from '../components/ui'
import { useGameRow, mergeWords } from './useGameRow'
import { MissionCard } from './interrogation/Mission'
import { DEPUTY, DeputyPanel, useDeputy, type DeputyReport } from './interrogation/Deputy'

const MAX_QUESTIONS = 20
const AVATARS = ['🧑', '🧑‍🦰', '🧑‍🦱']
// Idées de premières questions, pour ne pas rester devant un écran vide
const STARTERS = (others: string[]) => [
  'Where were you when it happened?',
  'What did you see?',
  'Who else was there?',
  others[0] ? `What do you think of ${others[0]}?` : 'Can you prove it?',
]

// Écran large : panneau latéral (mission, suspects, adjoint) à côté du chat
function useWide() {
  const q = '(min-width: 960px)'
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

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
  const [deputyReport, setDeputyReport] = useState<DeputyReport | null>(resume?.state?.deputy ?? null)
  const [showDeputy, setShowDeputy] = useState(false)
  const wide = useWide()
  const row = useGameRow(profile.id, 'interrogation', session, resume?.id)
  const endRef = useRef<HTMLDivElement>(null)

  const load = async (forceNew = false) => {
    setPhase('loading')
    try { setScenario(await pickScenario('interrogation', session, profile.id, forceNew)); setPhase('intro') }
    catch (e) { flash((e as Error).message, true); setPhase('error') }
  }
  useEffect(() => { if (!resume) load() }, [])
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages, busy, suspectId])
  const gameState = (patch: Record<string, unknown> = {}) => ({ suspectId, errors, words, deputy: deputyReport, ...patch })
  const deputy = useDeputy(scenario ?? ({} as Scenario), messages, session.level, deputyReport, (r) => {
    setDeputyReport(r)
    row.save({ state: gameState({ deputy: r }) })
  })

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
      row.save({ messages: updated, state: gameState({ errors: newErrors, words: newWords }) })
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
        const p = await finishGame({ profile, gameId: row.id.current, review, xp, group: groupOf(scenario.domain), domain: scenario.domain, state: gameState({ accused: target.id, correct }) })
        setProfile(p)
      }
      go({ name: 'review', game: 'interrogation', review, xp, session, scenario, extra: { correct, culprit: suspects.find((s) => s.is_culprit)?.name } })
    } catch (e) {
      flash((e as Error).message, true); setPhase('accuse')
    }
  }

  if (phase === 'reviewing') return <div className="page full"><Loading text="Le juge examine ton enquête et ton anglais…" /></div>

  const countFor = (id: string) => messages.filter((m) => m.role === 'user' && m.suspectId === id).length
  const deputyPanel = (auto?: boolean) => <DeputyPanel deputy={deputy} scenario={scenario} messages={messages} avatars={AVATARS} auto={auto} />

  if (phase === 'intro') return (
    <div className="page full wide">
      <TopBar title="L'Interrogatoire" onBack={() => go({ name: 'play' })} />
      <div className="intro-grid">
        <div className="col" style={{ gap: 16 }}>
          <div className="card hero col">
            <span className="pill" style={{ alignSelf: 'flex-start', background: 'rgba(255,255,255,.2)', color: 'white' }}>{domainLabel(scenario.domain)} · {session.level}</span>
            <h2>🕵️ {scenario.title}</h2>
            <p>{scenario.pitch_fr}</p>
          </div>
          <div className="card col">
            <div className="row between"><h3>Le dossier</h3><SpeakBtn text={scenario.case_en} /></div>
            <p lang="en">{scenario.case_en}</p>
          </div>
        </div>
        <div className="col" style={{ gap: 16 }}>
          <div className="card col">
            <h3>Les suspects</h3>
            {suspects.map((s, i) => <div key={s.id} className="row"><span className="suspect-avatar">{AVATARS[i % 3]}</span><div><b>{s.name}</b><p className="small muted">{s.role}</p></div></div>)}
          </div>
          <div className="card soft col">
            <p className="small">💡 Pose tes questions en anglais (max {MAX_QUESTIONS}). Les suspects comprennent ce que tu écris <b>vraiment</b> : une faute peut les lancer sur une fausse piste.</p>
            <p className="small">{DEPUTY.emoji} {DEPUTY.name}, ton adjoint, note tout. Avant d'accuser, il te résume ce qu'a dit chaque suspect.</p>
          </div>
          <button className="btn block" onClick={start}>Commencer l'interrogatoire</button>
          {!scenario.generated && <button className="btn line block" onClick={() => load(true)}>Autre enquête (générée par l'IA)</button>}
        </div>
      </div>
    </div>
  )

  if (phase === 'accuse') return (
    <div className="page full wide">
      <TopBar title="Qui est coupable ?" onBack={() => setPhase('play')} />
      <MissionCard scenario={scenario} compact />
      <div className="accuse-grid">
        <div className="col" style={{ gap: 12 }}>
          <div className="suspect-grid">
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
        {deputyPanel(true)}
      </div>
    </div>
  )

  const thread = messages.filter((m) => m.suspectId === suspectId)
  const si = Math.max(0, suspects.indexOf(suspect))
  const others = suspects.filter((s) => s.id !== suspectId).map((s) => s.name.split(' ')[0])
  const pickSuspect = (id: string) => { setSuspectId(id); row.save({ state: gameState({ suspectId: id }) }) }
  return (
    <div className="page full wide investigation">
      <TopBar title={scenario.title} onBack={() => go({ name: 'home' })}
        right={<div className="row" style={{ gap: 6 }}>
          {!wide && <button className="btn sm ghost" onClick={() => setShowDeputy(true)} aria-label="Résumé de l'adjoint">{DEPUTY.emoji}</button>}
          <button className="btn sm" onClick={() => setPhase('accuse')}>⚖️ Accuser</button>
        </div>} />
      <div className="inv-layout">
        <aside className="inv-aside">
          <MissionCard scenario={scenario} compact={!wide} />
          {wide && (
            <div className="card col" style={{ gap: 6 }}>
              <div className="row between"><h3>Suspects</h3><span className="tiny muted">{asked}/{MAX_QUESTIONS} questions</span></div>
              {suspects.map((s, i) => (
                <button key={s.id} className={`suspect-row ${s.id === suspectId ? 'on' : ''}`} onClick={() => pickSuspect(s.id)}>
                  <span className="suspect-avatar">{AVATARS[i % 3]}</span>
                  <span className="grow"><b>{s.name}</b><span className="tiny muted block">{s.role}</span></span>
                  <span className="pill">{countFor(s.id)}</span>
                </button>
              ))}
            </div>
          )}
          {wide && deputyPanel()}
        </aside>
        <section className="inv-main">
          {!wide && (
            <div className="row" style={{ gap: 8 }}>
              {suspects.map((s, i) => (
                <button key={s.id} className={`chip grow ${s.id === suspectId ? 'on' : ''}`} style={{ justifyContent: 'center', padding: '8px 6px' }} onClick={() => pickSuspect(s.id)}>
                  {AVATARS[i % 3]} {s.name.split(' ')[0]}{countFor(s.id) ? <span className="tiny" style={{ opacity: .75 }}>· {countFor(s.id)}</span> : null}
                </button>
              ))}
            </div>
          )}
          <div className="suspect-head">
            <span className="suspect-avatar big">{AVATARS[si % 3]}</span>
            <div className="grow"><b>{suspect.name}</b><p className="tiny muted">{suspect.role}</p></div>
            <span className="tiny muted">question {asked}/{MAX_QUESTIONS}</span>
          </div>
          <div className="chat">
            {!thread.length && (
              <div className="chat-empty">
                <span className="suspect-avatar huge">{AVATARS[si % 3]}</span>
                <p className="muted small center">{suspect.name} s'assoit en face de toi. Pose ta première question.</p>
                <div className="row wrap" style={{ justifyContent: 'center', gap: 6 }}>
                  {STARTERS(others).map((q) => <button key={q} className="chip" lang="en" style={{ fontSize: 13 }} onClick={() => setInput(q)}>{q}</button>)}
                </div>
              </div>
            )}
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
        </section>
      </div>
      {!wide && showDeputy && (
        <div className="sheet-backdrop" onClick={() => setShowDeputy(false)}>
          <div className="sheet" role="dialog" aria-label="Résumé de l'adjoint" onClick={(e) => e.stopPropagation()}>
            <div className="row between"><span className="tiny muted">Touche à côté pour fermer</span><button className="icon-btn" onClick={() => setShowDeputy(false)} aria-label="Fermer">✕</button></div>
            {deputyPanel(true)}
          </div>
        </div>
      )}
    </div>
  )
}

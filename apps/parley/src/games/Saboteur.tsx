import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../lib/store'
import { ai } from '../lib/ai'
import { finishGame, xpFor } from '../lib/progress'
import { domainLabel, groupOf } from '../lib/domains'
import type { Review, Session } from '../lib/types'
import { Loading, Meter, SpeakBtn, TopBar } from '../components/ui'
import { useGameRow } from './useGameRow'

interface SabError { wrong: string; correct: string; correct_fr?: string; type: string; explanation_fr: string }
interface Round { source_fr: string; translation_en: string; domain?: string; errors: SabError[] }
interface Result { found: number; total: number; falsePos: number; foundIdx?: number[] }
interface Token { text: string; start: number; end: number; errIdx: number }

const ROUNDS = 5

function tokenize(round: Round): Token[] {
  const s = round.translation_en
  const spans = round.errors.map((e) => {
    const i = s.toLowerCase().indexOf(e.wrong.toLowerCase())
    return i >= 0 ? [i, i + e.wrong.length] : [-1, -1]
  })
  const tokens: Token[] = []
  const re = /\S+/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const start = m.index, end = m.index + m[0].length
    const errIdx = spans.findIndex(([a, b]) => a >= 0 && start < b && end > a)
    tokens.push({ text: m[0], start, end, errIdx })
  }
  return tokens
}

export default function Saboteur({ session, resume }: { session: Session; resume?: any }) {
  const { profile, setProfile, go, flash } = useStore()
  const st = resume?.state ?? {}
  const [rounds, setRounds] = useState<Round[] | null>(st.rounds ?? null)
  const [idx, setIdx] = useState<number>(st.idx ?? 0)
  const [results, setResults] = useState<Result[]>(st.results ?? [])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [checked, setChecked] = useState(false)
  const [phase, setPhase] = useState<'loading' | 'play' | 'reviewing' | 'error'>(rounds ? 'play' : 'loading')
  const row = useGameRow(profile.id, 'saboteur', session, resume?.id)

  const load = async () => {
    setPhase('loading')
    try {
      const r = await ai<{ rounds: Round[] }>('saboteur_rounds', { level: session.level, domains: session.domains, count: ROUNDS })
      const valid = (r.rounds ?? []).filter((x) => x.translation_en && x.errors?.length &&
        x.errors.every((e) => x.translation_en.toLowerCase().includes(e.wrong.toLowerCase())))
      if (!valid.length) throw new Error('Manche invalide, réessaie')
      setRounds(valid)
      await row.create(null, { rounds: valid, idx: 0, results: [] })
      setPhase('play')
    } catch (e) { flash((e as Error).message, true); setPhase('error') }
  }
  useEffect(() => { if (!rounds) load() }, [])

  const round = rounds?.[idx]
  const tokens = useMemo(() => (round ? tokenize(round) : []), [round])

  if (phase === 'loading') return <div className="page full"><Loading text="Le traducteur prépare ses pièges…" /></div>
  if (phase === 'reviewing') return <div className="page full"><Loading text="Calcul du score…" /></div>
  if (phase === 'error' || !rounds || !round) return (
    <div className="page full"><TopBar title="Traducteur saboteur" onBack={() => go({ name: 'play' })} />
      <p>Impossible de préparer les phrases.</p><button className="btn" onClick={load}>Réessayer</button></div>
  )

  const toggle = (i: number) => {
    if (checked) return
    setSelected((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })
  }

  const check = () => {
    const foundErr = new Set(tokens.filter((t, i) => selected.has(i) && t.errIdx >= 0).map((t) => t.errIdx))
    const falsePos = tokens.filter((t, i) => selected.has(i) && t.errIdx < 0).length
    const res = [...results, { found: foundErr.size, total: round.errors.length, falsePos, foundIdx: [...foundErr] }]
    setResults(res); setChecked(true)
    row.save({ state: { rounds, idx: idx + 1, results: res } })
  }

  const finish = async (res: Result[]) => {
    setPhase('reviewing')
    const found = res.reduce((s, r) => s + r.found, 0)
    const total = res.reduce((s, r) => s + r.total, 0)
    const fp = res.reduce((s, r) => s + r.falsePos, 0)
    const score = Math.max(0, Math.round((found / Math.max(1, total)) * 100 - fp * 5))
    const tagged = rounds.slice(0, res.length).flatMap((r, ri) => r.errors.map((e, ei) => ({ ...e, hit: !!res[ri].foundIdx?.includes(ei) })))
    const acc = (types: string[]) => {
      const l = tagged.filter((e) => types.includes(e.type))
      return l.length ? Math.round(l.filter((e) => e.hit).length / l.length * 100) : NaN
    }
    const missedFirst = [...tagged.filter((e) => !e.hit), ...tagged.filter((e) => e.hit)]
    const review: Review = {
      summary_fr: score >= 80 ? 'Œil de lynx ! Tu as débusqué presque tous les pièges.' : score >= 50 ? 'Pas mal ! Quelques pièges t\'ont échappé, regarde-les bien ci-dessous.' : 'Ces pièges sont coriaces. Relis les explications, ils reviendront dans tes révisions.',
      strengths_fr: [`${found} erreur${found > 1 ? 's' : ''} repérée${found > 1 ? 's' : ''} sur ${total}`, fp ? `${fp} fausse${fp > 1 ? 's' : ''} alerte${fp > 1 ? 's' : ''}` : 'Aucune fausse alerte 👌'],
      errors: missedFirst.map((e) => ({ original: e.wrong, corrected: e.correct, explanation_fr: `${e.hit ? '✅' : '❌'} ${e.explanation_fr}`, type: e.type })),
      words: missedFirst.filter((e) => e.correct_fr).slice(0, 8).map((e) => ({ term: e.correct, translation_fr: e.correct_fr! })),
      skills: {
        vocabulary: acc(['false_friend', 'vocabulary', 'technical_term']),
        grammar: acc(['grammar', 'tense', 'preposition', 'word_order']),
        comprehension: score, expression: NaN,
      },
      score, level_hint: score >= 90 ? 'up' : score <= 30 ? 'down' : 'stay',
    }
    const xp = xpFor(score, 15)
    const domain = session.domains[0] ?? 'daily'
    if (row.id.current) {
      const p = await finishGame({ profile, gameId: row.id.current, review, xp, group: groupOf(domain), domain: null })
      setProfile(p)
    }
    go({ name: 'review', game: 'saboteur', review, xp, session })
  }

  const next = () => {
    if (idx + 1 >= rounds.length) return finish(results)
    setIdx(idx + 1); setSelected(new Set()); setChecked(false)
  }

  const last = checked ? results[results.length - 1] : null
  return (
    <div className="page full">
      <TopBar title={`Phrase ${idx + 1}/${rounds.length}`} onBack={() => go({ name: 'home' })} />
      <Meter value={(idx + (checked ? 1 : 0)) / rounds.length * 100} />
      <div className="card col">
        <div className="row between"><span className="pill">🇫🇷 Original{round.domain ? ` · ${domainLabel(round.domain)}` : ''}</span></div>
        <p style={{ fontSize: 17 }}>{round.source_fr}</p>
      </div>
      <div className="card col">
        <div className="row between">
          <span className="pill orange">🇺🇸 Traduction sabotée · {round.errors.length} erreur{round.errors.length > 1 ? 's' : ''}</span>
          <SpeakBtn text={round.translation_en} />
        </div>
        <p className="small muted">Touche les mots faux.</p>
        <div className="sentence">
          {tokens.map((t, i) => {
            let cls = ''
            if (!checked) cls = selected.has(i) ? 'sel' : ''
            else if (t.errIdx >= 0) cls = selected.has(i) ? 'hit' : 'miss'
            else if (selected.has(i)) cls = 'false'
            return <span key={i} className={`word ${cls}`} onClick={() => toggle(i)}>{t.text}</span>
          })}
        </div>
      </div>
      {checked && last && (
        <div className="card col">
          <h3>{last.found === last.total && !last.falsePos ? '🎯 Parfait !' : `${last.found}/${last.total} trouvée${last.found > 1 ? 's' : ''}`}</h3>
          {round.errors.map((e, i) => (
            <div className="err" key={i}><span><span className="o">{e.wrong}</span> → <span className="c">{e.correct}</span></span><span className="small muted">{e.explanation_fr}</span></div>
          ))}
        </div>
      )}
      {!checked
        ? <button className="btn block" onClick={check} disabled={!selected.size}>Valider</button>
        : <button className="btn block" onClick={next}>{idx + 1 >= rounds.length ? 'Voir mon bilan' : 'Phrase suivante'}</button>}
    </div>
  )
}

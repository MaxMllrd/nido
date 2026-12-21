import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { schedule } from '../lib/srs'
import { domainLabel } from '../lib/domains'
import { SpeakBtn } from '../components/ui'
import { speak } from '../lib/speech'
import { apresEcriture, signaler, surveiller } from '../lib/serveur'

interface Word { id: string; term: string; translation_fr: string; example: string | null; domain: string | null; ease: number; interval_days: number; reps: number; lapses: number; due_at: string }

export default function Lexicon() {
  const { profile, flash } = useStore()
  const [words, setWords] = useState<Word[]>([])
  const [queue, setQueue] = useState<Word[] | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [reviewed, setReviewed] = useState(0)
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [term, setTerm] = useState('')
  const [tr, setTr] = useState('')

  const load = async () => {
    const { data } = await supabase.from('parley_lexicon').select('*').eq('user_id', profile.id).order('created_at', { ascending: false })
    setWords((data as Word[]) ?? [])
  }
  // Le serveur a raison : relu au retour sur l'appli, toutes les 3 min et après chaque changement.
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load })
  useEffect(() => {
    const s = surveiller(() => loadRef.current(), { sujets: ['parley.lexique'] })
    return () => s.arreter()
  }, [])

  const due = words.filter((w) => new Date(w.due_at) <= new Date())

  const startReview = () => {
    // les mots à réviser, mélangés, 20 max par séance
    setQueue([...due].sort(() => Math.random() - 0.5).slice(0, 20)); setFlipped(false); setReviewed(0)
  }

  const grade = async (g: 0 | 1 | 2) => {
    if (!queue?.length) return
    const w = queue[0]
    const upd = schedule(w, g)
    const { error } = await supabase.from('parley_lexicon').update(upd).eq('id', w.id)
    if (error) { flash('Révision non enregistrée, réessaie.', true); signaler('parley.lexique'); return }
    const rest = queue.slice(1)
    setQueue(g === 0 ? [...rest, { ...w, ...upd }] : rest)
    setReviewed((r) => r + 1); setFlipped(false)
    if (!rest.length && g !== 0) signaler('parley.lexique')
  }

  const add = async () => {
    if (!term.trim() || !tr.trim()) return
    const { error } = await supabase.from('parley_lexicon').insert({ user_id: profile.id, term: term.trim(), translation_fr: tr.trim() })
    if (error) flash(error.code === '23505' ? 'Ce mot est déjà dans ton lexique.' : error.message, true)
    else { setTerm(''); setTr(''); setAdding(false) }
    signaler('parley.lexique')
  }

  const remove = async (id: string) => { await apresEcriture(supabase.from('parley_lexicon').delete().eq('id', id), 'parley.lexique') }

  if (queue) {
    const w = queue[0]
    if (!w) return (
      <div className="page" style={{ justifyContent: 'center' }}>
        <div className="card center col" style={{ alignItems: 'center' }}>
          <div style={{ fontSize: 48 }}>✅</div><h2>Révision terminée !</h2><p className="muted">{reviewed} carte{reviewed > 1 ? 's' : ''} revue{reviewed > 1 ? 's' : ''}. À demain !</p>
          <button className="btn" onClick={() => { setQueue(null); load() }}>Retour au lexique</button>
        </div>
      </div>
    )
    return (
      <div className="page">
        <div className="row between"><h2>Révision</h2><span className="pill">{queue.length} restante{queue.length > 1 ? 's' : ''}</span></div>
        <div className="card flip" onClick={() => { if (!flipped) { setFlipped(true); speak(w.term) } }}>
          <span className="term">{w.term}</span>
          {flipped ? (
            <>
              <p style={{ fontSize: 19 }}>{w.translation_fr}</p>
              {w.example && <p className="small muted" style={{ fontStyle: 'italic' }}>« {w.example} »</p>}
              <SpeakBtn text={w.example ?? w.term} />
            </>
          ) : <p className="muted small">Touche pour voir la traduction</p>}
        </div>
        {flipped ? (
          <div className="row">
            <button className="btn danger grow" onClick={() => grade(0)}>À revoir</button>
            <button className="btn ghost grow" onClick={() => grade(1)}>Difficile</button>
            <button className="btn green grow" onClick={() => grade(2)}>Facile</button>
          </div>
        ) : <button className="btn block" onClick={() => { setFlipped(true); speak(w.term) }}>Voir la réponse</button>}
        <button className="btn line" onClick={() => { setQueue(null); load() }}>Arrêter</button>
      </div>
    )
  }

  const filtered = words.filter((w) => !q || w.term.toLowerCase().includes(q.toLowerCase()) || w.translation_fr.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="page">
      <div className="row between"><h1>Lexique</h1><button className="icon-btn" onClick={() => setAdding(!adding)}>{adding ? '×' : '+'}</button></div>
      <div className="card hero col">
        <h3>🧠 Révision espacée</h3>
        <p className="small muted">{due.length ? `${due.length} mot${due.length > 1 ? 's' : ''} à revoir aujourd'hui.` : words.length ? 'Rien à réviser pour l\'instant, reviens demain !' : 'Joue une partie : les mots utiles arriveront ici automatiquement.'}</p>
        {!!due.length && <button className="btn white" onClick={startReview}>Commencer ({Math.min(20, due.length)})</button>}
      </div>
      {adding && (
        <div className="card col">
          <input className="input" placeholder="Mot ou expression en anglais" value={term} onChange={(e) => setTerm(e.target.value)} />
          <input className="input" placeholder="Traduction" value={tr} onChange={(e) => setTr(e.target.value)} />
          <button className="btn" onClick={add}>Ajouter</button>
        </div>
      )}
      {words.length > 0 && <input className="input" placeholder={`Rechercher parmi ${words.length} mots…`} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="col">
        {filtered.map((w) => (
          <div key={w.id} className="card row between" style={{ padding: 14 }}>
            <div className="col grow" style={{ gap: 2 }}>
              <span><b>{w.term}</b> <SpeakBtn text={w.term} /></span>
              <span className="small muted">{w.translation_fr}{w.domain ? ` · ${domainLabel(w.domain)}` : ''}</span>
            </div>
            <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
              <span className={`pill ${w.reps >= 3 ? 'green' : w.lapses ? 'red' : ''}`}>{w.reps >= 3 ? 'acquis' : w.reps ? `${w.interval_days} j` : 'nouveau'}</span>
              <button className="tiny muted" style={{ border: 0, background: 'none', cursor: 'pointer' }} onClick={() => remove(w.id)}>supprimer</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

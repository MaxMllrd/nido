import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { ai } from '../lib/ai'
import { saveScenario } from '../lib/scenarios'
import { GROUPS, ALL_DOMAINS } from '../lib/domains'
import { LEVELS, type Level } from '../lib/types'
import { Meter } from '../components/ui'
import { GAMES } from './Play'
import { LEVEL_DESC } from './Onboarding'
import { signaler, surveiller } from '../lib/serveur'

const SKILLS: [string, string][] = [['vocabulary', 'Vocabulaire'], ['grammar', 'Grammaire'], ['comprehension', 'Compréhension'], ['expression', 'Expression']]

export default function Progress() {
  const { profile, setProfile, go, flash } = useStore()
  const [skills, setSkills] = useState<any[]>([])
  const [games, setGames] = useState<any[]>([])
  const [group, setGroup] = useState('all')
  const [name, setName] = useState(profile.display_name)
  const [scCount, setScCount] = useState(0)
  const [creating, setCreating] = useState(false)
  const [sc, setSc] = useState({ gameType: 'interrogation' as 'interrogation' | 'survival', domain: 'daily', idea: '' })
  const [busy, setBusy] = useState(false)

  // Le serveur a raison : relu au retour sur l'appli, toutes les 3 min et après chaque partie.
  useEffect(() => {
    const s = surveiller(async () => {
      const [sk, g, sc] = await Promise.all([
        supabase.from('parley_skill_progress').select('*').eq('user_id', profile.id),
        supabase.from('parley_games').select('id, game_type, level, score, xp_earned, ended_at, scenario').eq('user_id', profile.id).eq('status', 'finished')
          .order('ended_at', { ascending: false }).limit(15),
        supabase.from('parley_scenarios').select('id', { count: 'exact', head: true }),
      ])
      if (!sk.error) setSkills(sk.data ?? [])
      if (!g.error) setGames(g.data ?? [])
      if (!sc.error) setScCount(sc.count ?? 0)
    }, { sujets: ['parley.parties', 'parley.scenarios'] })
    return () => s.arreter()
  }, [profile.id])

  const setLevel = async (l: Level) => {
    const { data } = await supabase.from('parley_profiles').update({ cefr_level: l }).eq('id', profile.id).select().single()
    if (data) { setProfile(data); flash(`Niveau : ${l}`) }
  }
  const saveName = async () => {
    if (!name.trim() || name === profile.display_name) return
    const { data } = await supabase.from('parley_profiles').update({ display_name: name.trim() }).eq('id', profile.id).select().single()
    if (data) { setProfile(data); flash('Prénom mis à jour') }
  }
  const createScenario = async () => {
    setBusy(true)
    try {
      const s = await ai<any>('generate_scenario', { gameType: sc.gameType, level: profile.cefr_level, domain: sc.domain, idea: sc.idea })
      delete s._model
      await saveScenario(sc.gameType, { ...s, domain: sc.domain }, profile.cefr_level!, profile.id)
      flash(`Scénario « ${s.title} » ajouté !`); setCreating(false); setSc({ ...sc, idea: '' }); setScCount((c) => c + 1); signaler('parley.scenarios')
    } catch (e) { flash((e as Error).message, true) }
    setBusy(false)
  }

  const shown = skills.filter((s) => s.domain_group === group)
  return (
    <div className="page">
      <h1>Profil & progrès</h1>

      <div className="card col">
        <h3>📊 Compétences</h3>
        <div className="row wrap" style={{ gap: 6 }}>
          {[{ key: 'all', label: 'Tout' }, ...GROUPS].map((g) => (
            <button key={g.key} className={`chip ${group === g.key ? 'on' : ''}`} style={{ padding: '6px 11px', fontSize: 13 }} onClick={() => setGroup(g.key)}>{g.label}</button>
          ))}
        </div>
        {shown.length ? SKILLS.map(([k, label]) => {
          const s = shown.find((x) => x.skill === k)
          if (!s) return null
          return <div key={k} className="skill-row"><span>{label}</span><Meter value={s.score} tone={s.score >= 70 ? 'green' : s.score >= 45 ? 'orange' : 'red'} /><b className="small">{Math.round(s.score)}</b></div>
        }) : <p className="small muted">Pas encore de données ici : joue une partie !</p>}
        <p className="tiny muted">70 = solide pour ton niveau actuel.</p>
      </div>

      <div className="card col">
        <h3>🎚️ Mon niveau : {profile.cefr_level} · {profile.cefr_level && LEVEL_DESC[profile.cefr_level]}</h3>
        <div className="row wrap" style={{ gap: 6 }}>
          {LEVELS.map((l) => <button key={l} className={`chip ${profile.cefr_level === l ? 'on' : ''}`} onClick={() => setLevel(l)}>{l}</button>)}
        </div>
        <button className="btn line" onClick={() => go({ name: 'placement' })}>Refaire le test de niveau</button>
      </div>

      <div className="card col">
        <h3>🕹️ Dernières parties</h3>
        {games.length ? games.map((g) => (
          <div key={g.id} className="row between small">
            <span>{GAMES.find((x) => x.key === g.game_type)?.emoji} {g.scenario?.title ?? GAMES.find((x) => x.key === g.game_type)?.title}</span>
            <span className="muted">{g.level} · {g.score}/100 · +{g.xp_earned}</span>
          </div>
        )) : <p className="small muted">Aucune partie terminée.</p>}
        <p className="tiny muted">Record de série : 🔥 {profile.streak_best} jours · {profile.xp} XP au total</p>
      </div>

      <div className="card col">
        <div className="row between"><h3>📖 Bibliothèque de scénarios</h3><span className="pill">{scCount}</span></div>
        {!creating ? <button className="btn ghost" onClick={() => setCreating(true)}>+ Créer un scénario</button> : (
          <>
            <div className="row" style={{ gap: 6 }}>
              {(['interrogation', 'survival'] as const).map((t) => (
                <button key={t} className={`chip grow ${sc.gameType === t ? 'on' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setSc({ ...sc, gameType: t })}>
                  {t === 'interrogation' ? '🕵️ Enquête' : '⏱️ Survie'}
                </button>
              ))}
            </div>
            <select className="input" value={sc.domain} onChange={(e) => setSc({ ...sc, domain: e.target.value })}>
              {ALL_DOMAINS.map((d) => <option key={d.key} value={d.key}>{d.emoji} {d.label}</option>)}
            </select>
            <textarea className="input" placeholder={sc.gameType === 'interrogation' ? 'Ton idée, en français ou en anglais. Ex : un conteneur de baskets disparaît au port du Havre, le transitaire accuse le douanier…' : 'Ton idée. Ex : négocier un retard de livraison avec un fournisseur chinois très pressé…'} value={sc.idea} onChange={(e) => setSc({ ...sc, idea: e.target.value })} />
            <p className="tiny muted">L'IA écrit le scénario complet à partir de ton idée et l'ajoute à la bibliothèque commune.</p>
            <div className="row"><button className="btn line" onClick={() => setCreating(false)}>Annuler</button>
              <button className="btn grow" disabled={busy || sc.idea.trim().length < 10} onClick={createScenario}>{busy ? 'Écriture…' : 'Créer'}</button></div>
          </>
        )}
      </div>

      <div className="card col">
        <h3>👤 Compte</h3>
        <div className="row"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn sm" onClick={saveName}>OK</button></div>
        <button className="btn danger" onClick={() => supabase.auth.signOut()}>Se déconnecter</button>
      </div>
    </div>
  )
}

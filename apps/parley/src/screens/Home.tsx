import { useEffect, useState } from 'react'
import { useStore } from '../lib/store'
import { supabase } from '../lib/supabase'
import { levelSuggestion } from '../lib/progress'
import { masquerRappel, rappelMasque } from '../lib/ateliers'
import type { Profile, Level, GameType } from '../lib/types'
import { GAMES } from './Play'
import { KeyNotice } from '../components/ui'
import { apresEcriture, surveiller } from '../lib/serveur'

export default function Home() {
  const { profile, setProfile, go, flash, avatar } = useStore()
  const [due, setDue] = useState<number | null>(null)
  const [duo, setDuo] = useState<Profile[]>([])
  const [active, setActive] = useState<any | null>(null)
  const [suggest, setSuggest] = useState<{ dir: 'up' | 'down'; to: Level } | null>(null)

  useEffect(() => {
    if (sessionStorage.getItem('level-suggest-dismissed')) return
    void rappelMasque(profile.id, 'parley-niveau').then((masque) => { if (!masque) levelSuggestion(profile).then(setSuggest) })
  }, [profile.id])

  // Le serveur a raison : relu au retour sur l'appli, toutes les 3 min et après chaque changement.
  useEffect(() => {
    const s = surveiller(async () => {
      const since = new Date(Date.now() - 48 * 3600e3).toISOString()
      const [d, c, a] = await Promise.all([
        supabase.from('parley_lexicon').select('id', { count: 'exact', head: true }).eq('user_id', profile.id).lte('due_at', new Date().toISOString()),
        supabase.from('parley_profiles').select('*').order('xp', { ascending: false }).limit(6),
        supabase.from('parley_games').select('*').eq('user_id', profile.id).eq('status', 'active').gte('started_at', since)
          .order('started_at', { ascending: false }).limit(1),
      ])
      if (!d.error) setDue(d.count ?? 0)
      if (!c.error) setDuo((c.data as Profile[]) ?? [])
      if (!a.error) setActive(a.data?.[0] ?? null)
    }, { sujets: ['parley.lexique', 'parley.parties', 'parley.profil'] })
    return () => s.arreter()
  }, [profile.id])

  const changeLevel = async (to: Level) => {
    const { data } = await supabase.from('parley_profiles').update({ cefr_level: to }).eq('id', profile.id).select().single()
    if (data) { setProfile(data); flash(`Niveau mis à jour : ${to}`) }
    setSuggest(null)
  }

  const resume = () => go({ name: 'game', game: active.game_type as GameType, session: { level: active.level, domains: active.domains }, resume: active })
  const abandon = async () => { setActive(null); await apresEcriture(supabase.from('parley_games').update({ status: 'abandoned' }).eq('id', active.id), 'parley.parties') }

  const today = new Date().toISOString().slice(0, 10)
  const playedToday = profile.last_active_date === today

  return (
    <div className="page home">
      <div className="row between">
        <div>
          <p className="muted small hello">Hello {profile.display_name} <span className="avatar" aria-hidden>{avatar || '👋'}</span></p>
          <h1>Ready to play?</h1>
        </div>
        <span className="pill" style={{ fontSize: 15, padding: '6px 12px' }}>{profile.cefr_level}</span>
      </div>

      <KeyNotice userId={profile.id} />

      <div className="card hero col" style={{ gap: 14 }}>
        <div className="stats">
          <div className="stat"><b>🔥 {profile.streak_current}</b><span>jour{profile.streak_current > 1 ? 's' : ''} de série</span></div>
          <div className="stat"><b>⭐ {profile.xp}</b><span>XP</span></div>
          <div className="stat"><b>📚 {due ?? '–'}</b><span>à réviser</span></div>
        </div>
        <p className="small muted center">{playedToday ? 'Série validée aujourd\'hui, bravo !' : 'Joue une partie aujourd\'hui pour garder ta série.'}</p>
        <button className="btn white block" onClick={() => go({ name: 'play' })}>🎮 Jouer</button>
      </div>

      {active && (
        <div className="card col">
          <div className="row between"><h3>Partie en cours</h3><span className="pill orange">{GAMES.find((g) => g.key === active.game_type)?.title}</span></div>
          <p className="small muted">{active.scenario?.title ?? 'Reprends là où tu t\'es arrêté.'}</p>
          <div className="row"><button className="btn grow" onClick={resume}>Reprendre</button><button className="btn line" onClick={abandon}>Abandonner</button></div>
        </div>
      )}

      {suggest && (
        <div className="card soft col">
          <h3>{suggest.dir === 'up' ? '🚀 Tu es prêt pour la suite ?' : '🧘 On ralentit un peu ?'}</h3>
          <p className="small">{suggest.dir === 'up' ? `Tes dernières parties sont excellentes. Passer en ${suggest.to} ?` : `Tes dernières parties étaient difficiles. Passer en ${suggest.to} pour consolider ?`}</p>
          <div className="row"><button className="btn sm" onClick={() => changeLevel(suggest.to)}>Passer en {suggest.to}</button>
            <button className="btn sm line" onClick={() => { sessionStorage.setItem('level-suggest-dismissed', '1'); setSuggest(null) }}>Plus tard</button>
            <button className="btn sm line" onClick={() => { setSuggest(null); void masquerRappel(profile.id, 'parley-niveau') }}>Ne plus demander</button></div>
        </div>
      )}

      {!!due && (
        <button className="card game-card" onClick={() => go({ name: 'lexicon' })}>
          <span className="emoji">🧠</span>
          <div className="grow"><h3>Révision du jour</h3><p className="small muted">{due} mot{due > 1 ? 's' : ''} t'attend{due > 1 ? 'ent' : ''}, 2 minutes chrono.</p></div>
          <span>›</span>
        </button>
      )}

      {duo.length > 1 && (
        <div className="card col">
          <h3>🏆 Le duo</h3>
          {duo.map((p, i) => (
            <div key={p.id} className="row between">
              <span>{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} <b>{p.display_name}</b> <span className="pill" style={{ marginLeft: 4 }}>{p.cefr_level ?? '?'}</span></span>
              <span className="small muted">🔥 {p.streak_current} · ⭐ {p.xp}</span>
            </div>
          ))}
        </div>
      )}
      {duo.length === 1 && (
        <p className="small muted">
          🏆 Pour comparer vos progrès, créez un groupe ensemble dans <a href="/#groupes">Nido › Groupes</a> : seuls les membres de tes groupes voient ton profil.
        </p>
      )}
    </div>
  )
}

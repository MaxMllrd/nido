import { useState } from 'react'
import { useStore } from '../lib/store'
import { KeyNotice } from '../components/ui'
import { GROUPS } from '../lib/domains'
import type { GameType } from '../lib/types'

export const GAMES: { key: GameType; title: string; emoji: string; desc: string; time: string }[] = [
  { key: 'interrogation', title: "L'Interrogatoire", emoji: '🕵️', desc: 'Interroge 3 suspects et trouve le coupable. Attention : une phrase mal construite sera mal comprise…', time: '10-15 min' },
  { key: 'saboteur', title: 'Le Traducteur saboteur', emoji: '🔍', desc: "L'IA traduit, mais glisse des erreurs subtiles. Repère-les toutes !", time: '5 min' },
  { key: 'survival', title: 'Survie', emoji: '⏱️', desc: 'Atteins ton objectif avant la fin du chrono… et avant que ton interlocuteur ne perde patience.', time: '4-7 min' },
]

const loadDomains = (): string[] => {
  try { return JSON.parse(localStorage.getItem('parley-domains') ?? '') } catch { return ['daily'] }
}

export default function Play() {
  const { profile, go } = useStore()
  const [domains, setDomains] = useState<string[]>(loadDomains)
  const [game, setGame] = useState<GameType>((localStorage.getItem('parley-game') as GameType) ?? 'interrogation')

  const toggle = (k: string) => setDomains((d) => d.includes(k) ? d.filter((x) => x !== k) : [...d, k])
  const toggleGroup = (keys: string[]) => setDomains((d) => keys.every((k) => d.includes(k)) ? d.filter((x) => !keys.includes(x)) : Array.from(new Set([...d, ...keys])))

  const start = () => {
    localStorage.setItem('parley-domains', JSON.stringify(domains))
    localStorage.setItem('parley-game', game)
    go({ name: 'game', game, session: { level: profile.cefr_level!, domains } })
  }

  return (
    <div className="page">
      <h1>Nouvelle partie</h1>
      <KeyNotice userId={profile.id} />
      <div className="card col" style={{ gap: 14 }}>
        <h3>Je veux travailler sur :</h3>
        {GROUPS.map((g) => {
          const keys = g.domains.map((d) => d.key)
          const all = keys.every((k) => domains.includes(k))
          return (
            <div key={g.key} className="col" style={{ gap: 8 }}>
              <button className={`chip ${all ? 'on' : ''}`} style={{ alignSelf: 'flex-start', fontSize: 15 }} onClick={() => toggleGroup(keys)}>
                {all ? '✓' : g.emoji} {g.label}
              </button>
              {g.domains.length > 1 && (
                <div className="row wrap" style={{ gap: 6, paddingLeft: 8 }}>
                  {g.domains.map((d) => (
                    <button key={d.key} className={`chip ${domains.includes(d.key) ? 'on' : ''}`} style={{ padding: '6px 11px', fontSize: 13 }} onClick={() => toggle(d.key)}>
                      {d.emoji} {d.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <h3>Choisis ton jeu</h3>
      {GAMES.map((g) => (
        <button key={g.key} className={`card game-card ${game === g.key ? 'selected' : ''}`} onClick={() => setGame(g.key)}>
          <span className="emoji">{g.emoji}</span>
          <div className="grow col" style={{ gap: 4 }}>
            <div className="row between"><h3>{g.title}</h3><span className="tiny muted">{g.time}</span></div>
            <p className="small muted">{g.desc}</p>
          </div>
        </button>
      ))}
      <button className="btn block" disabled={!domains.length} onClick={start}>
        {domains.length ? `Lancer · niveau ${profile.cefr_level}` : 'Coche au moins un domaine'}
      </button>
    </div>
  )
}

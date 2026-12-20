import { supabase } from './supabase'
import { ai } from './ai'
import { groupOf } from './domains'
import { LEVELS, type Session } from './types'

export interface Scenario { id?: string | null; generated?: boolean; title: string; pitch_fr: string; domain: string; [k: string]: any }

const inRange = (lvl: string, min: string, max: string) => {
  const i = LEVELS.indexOf(lvl as any)
  return i >= LEVELS.indexOf(min as any) && i <= LEVELS.indexOf(max as any)
}

export async function pickScenario(gameType: 'interrogation' | 'survival', session: Session, userId: string, forceNew = false): Promise<Scenario> {
  if (!forceNew) {
    const [{ data: rows }, { data: played }] = await Promise.all([
      supabase.from('parley_scenarios').select('*').eq('game_type', gameType).in('domain', session.domains),
      supabase.from('parley_games').select('scenario_id').eq('user_id', userId).eq('game_type', gameType).not('scenario_id', 'is', null),
    ])
    const seen = new Set((played ?? []).map((g) => g.scenario_id))
    const fit = (rows ?? []).filter((r) => inRange(session.level, r.level_min, r.level_max))
    const fresh = fit.filter((r) => !seen.has(r.id))
    // Scénarios jamais joués en priorité ; une fois tous joués, on génère du neuf 1 fois sur 2
    const pool = fresh.length ? fresh : Math.random() < 0.5 ? fit : []
    if (pool.length) {
      const r = pool[Math.floor(Math.random() * pool.length)]
      return { ...r.data, id: r.id, title: r.title, pitch_fr: r.pitch_fr, domain: r.domain }
    }
  }
  const domain = session.domains[Math.floor(Math.random() * session.domains.length)] ?? 'daily'
  const s = await ai<any>('generate_scenario', { gameType, level: session.level, domain })
  delete s._model
  return { ...s, domain, id: null, generated: true }
}

export async function saveScenario(gameType: 'interrogation' | 'survival', s: Scenario, level: string, userId: string) {
  const { id: _id, generated: _g, title, pitch_fr, domain, ...data } = s
  const i = LEVELS.indexOf(level as any)
  const { data: row, error } = await supabase.from('parley_scenarios').insert({
    game_type: gameType, domain_group: groupOf(domain), domain, title, pitch_fr, data,
    level_min: LEVELS[Math.max(0, i - 1)], level_max: LEVELS[Math.min(5, i + 1)], created_by: userId,
  }).select('id').single()
  if (error) throw error
  return row.id as string
}

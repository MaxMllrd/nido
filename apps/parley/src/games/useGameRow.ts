import { useRef } from 'react'
import { supabase } from '../lib/supabase'
import type { GameType, Session } from '../lib/types'

// Gestion de la ligne "games" en base : création au démarrage, sauvegarde à chaque tour (reprise possible).
export function useGameRow(userId: string, gameType: GameType, session: Session, resumeId?: string) {
  const id = useRef<string | null>(resumeId ?? null)
  const create = async (scenario: any, state: any = {}) => {
    const { data } = await supabase.from('parley_games').insert({
      user_id: userId, game_type: gameType, level: session.level, domains: session.domains,
      scenario_id: scenario?.id ?? null, scenario, state,
    }).select('id').single()
    id.current = data?.id ?? null
    return id.current
  }
  const save = (patch: Record<string, unknown>) => {
    if (id.current) supabase.from('parley_games').update(patch).eq('id', id.current).then(() => {})
  }
  return { id, create, save }
}

export function mergeWords<T extends { term: string }>(...lists: (T[] | undefined)[]): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const l of lists) for (const w of l ?? []) {
    const k = w.term?.toLowerCase().trim()
    if (k && !seen.has(k)) { seen.add(k); out.push(w) }
  }
  return out.slice(0, 10)
}

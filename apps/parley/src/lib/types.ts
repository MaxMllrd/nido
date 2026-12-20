export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'
export const LEVELS: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
export type GameType = 'interrogation' | 'saboteur' | 'survival'

export interface Profile {
  id: string
  display_name: string
  cefr_level: Level | null
  xp: number
  streak_current: number
  streak_best: number
  last_active_date: string | null
}

export interface ErrorItem { original: string; corrected: string; explanation_fr: string; type?: string }
export interface WordItem { term: string; translation_fr: string; example?: string }

export interface Review {
  summary_fr: string
  strengths_fr: string[]
  errors: ErrorItem[]
  words: WordItem[]
  skills: { vocabulary: number; grammar: number; comprehension: number; expression: number }
  score: number
  level_hint: 'up' | 'stay' | 'down'
  verdict_fr?: string
}

export interface ChatMsg { role: 'user' | 'ai'; text: string; who?: string; suspectId?: string; note?: string; errors?: ErrorItem[] }

export interface Session { level: Level; domains: string[] }

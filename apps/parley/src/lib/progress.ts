import { supabase } from './supabase'
import type { Profile, Review, WordItem, Level } from './types'
import { LEVELS } from './types'
import { signaler } from './serveur'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export async function addWords(userId: string, words: WordItem[], domain: string | null, gameId?: string) {
  const rows = words.filter((w) => w.term && w.translation_fr).map((w) => ({
    user_id: userId, term: w.term.trim(), translation_fr: w.translation_fr.trim(), example: w.example ?? null,
    domain, source_game_id: gameId ?? null,
  }))
  if (!rows.length) return
  await supabase.from('parley_lexicon').upsert(rows, { onConflict: 'user_id,term', ignoreDuplicates: true })
}

export async function updateSkills(userId: string, group: string, skills: Review['skills']) {
  const groups = Array.from(new Set(['all', group]))
  const { data } = await supabase.from('parley_skill_progress').select('*').eq('user_id', userId).in('domain_group', groups)
  const rows = []
  for (const g of groups) {
    for (const [skill, value] of Object.entries(skills)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue
      const prev = data?.find((r) => r.skill === skill && r.domain_group === g)
      const samples = (prev?.samples ?? 0) + 1
      const alpha = Math.max(0.25, 1 / samples) // moyenne glissante
      const score = prev ? prev.score + alpha * (value - prev.score) : value
      rows.push({ user_id: userId, skill, domain_group: g, score, samples, updated_at: new Date().toISOString() })
    }
  }
  await supabase.from('parley_skill_progress').upsert(rows)
}

export async function finishGame(opts: {
  profile: Profile; gameId: string; review: Review; xp: number; group: string; domain: string | null; state?: unknown
}): Promise<Profile> {
  const { profile, gameId, review, xp, group, domain } = opts
  await supabase.from('parley_games').update({
    status: 'finished', review, score: Math.round(review.score ?? 0), xp_earned: xp, ended_at: new Date().toISOString(),
    ...(opts.state ? { state: opts.state } : {}),
  }).eq('id', gameId)
  await addWords(profile.id, review.words ?? [], domain, gameId)
  if (review.skills) await updateSkills(profile.id, group, review.skills)
  const { data } = await supabase.rpc('parley_award_game', { p_xp: xp, p_today: today() })
  // Profil, lexique et progrès sont relus partout (aussi dans les autres onglets).
  signaler('parley.profil', 'parley.lexique', 'parley.parties')
  return (data as Profile) ?? profile
}

export function xpFor(score: number, base = 20) {
  return Math.round(base + Math.max(0, Math.min(100, score)) * 0.6)
}

// Suggestion de changement de niveau à partir des 5 dernières parties
export async function levelSuggestion(profile: Profile): Promise<{ dir: 'up' | 'down'; to: Level } | null> {
  if (!profile.cefr_level) return null
  const { data } = await supabase.from('parley_games').select('score, review, level').eq('user_id', profile.id)
    .eq('status', 'finished').eq('level', profile.cefr_level).order('ended_at', { ascending: false }).limit(5)
  if (!data || data.length < 4) return null
  const avg = data.reduce((s, g) => s + (g.score ?? 0), 0) / data.length
  const ups = data.filter((g) => g.review?.level_hint === 'up').length
  const downs = data.filter((g) => g.review?.level_hint === 'down').length
  const i = LEVELS.indexOf(profile.cefr_level)
  if ((avg >= 82 || ups >= 3) && i < LEVELS.length - 1) return { dir: 'up', to: LEVELS[i + 1] }
  if ((avg <= 40 || downs >= 3) && i > 0) return { dir: 'down', to: LEVELS[i - 1] }
  return null
}

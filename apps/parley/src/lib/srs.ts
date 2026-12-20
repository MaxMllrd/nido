// Révision espacée, SM-2 simplifié. grade : 0 = à revoir, 1 = difficile, 2 = facile
export interface Card { ease: number; interval_days: number; reps: number; lapses: number }
export function schedule(c: Card, grade: 0 | 1 | 2) {
  let { ease, interval_days, reps, lapses } = c
  if (grade === 0) {
    reps = 0; lapses += 1; interval_days = 0; ease = Math.max(1.3, ease - 0.2)
  } else {
    reps += 1
    if (grade === 1) ease = Math.max(1.3, ease - 0.15)
    else ease = Math.min(3, ease + 0.1)
    if (reps === 1) interval_days = grade === 2 ? 2 : 1
    else if (reps === 2) interval_days = grade === 2 ? 6 : 3
    else interval_days = Math.round(interval_days * (grade === 2 ? ease : 1.2))
  }
  const due = new Date()
  if (interval_days === 0) due.setMinutes(due.getMinutes() + 10)
  else due.setDate(due.getDate() + interval_days)
  return { ease, interval_days, reps, lapses, due_at: due.toISOString() }
}

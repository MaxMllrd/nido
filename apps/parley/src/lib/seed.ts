import { supabase } from './supabase'

// Au premier lancement, si la bibliothèque est vide, on y verse les scénarios de départ.
export async function seedScenariosIfEmpty(userId: string) {
  const { count } = await supabase.from('parley_scenarios').select('id', { count: 'exact', head: true })
  if (count !== 0) return
  const seeds = (await import('../data/seed-scenarios.json')).default as any[]
  await supabase.from('parley_scenarios').insert(seeds.map((s) => ({ ...s, level_min: 'A1', level_max: 'C2', created_by: userId })))
}

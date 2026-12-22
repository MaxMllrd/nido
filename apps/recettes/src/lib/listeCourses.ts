// Choix de la liste de courses (table recettes_courses, une ligne par personne) : recettes choisies et leur nombre
// de personnes, cases cochées, articles ajoutés à la main. Le serveur fait foi ; tant que la table n'existe pas
// encore (migration en attente), on garde la liste sur cet appareil pour que l'onglet reste utilisable.
import { supabase } from './supabase'
import { tableAbsente } from './fiches'

export type ChoixRecette = { fiche: string; personnes: number }
export type Ajout = { id: string; texte: string; coche: boolean }
export type Courses = { selection: ChoixRecette[]; coches: string[]; ajouts: Ajout[]; surAppareil?: boolean }

export const SUJET_COURSES = 'recettes-courses'
const LOCAL = 'nido.recettes.courses'
export const VIDE: Courses = { selection: [], coches: [], ajouts: [] }

function nettoyer(c: Partial<Courses> | null | undefined): Courses {
  return {
    selection: Array.isArray(c?.selection) ? c!.selection.filter((s) => s && typeof s.fiche === 'string' && s.personnes > 0) : [],
    coches: Array.isArray(c?.coches) ? c!.coches.filter((x) => typeof x === 'string') : [],
    ajouts: Array.isArray(c?.ajouts) ? c!.ajouts.filter((a) => a && typeof a.texte === 'string') : [],
  }
}

const local = (): Courses => {
  try {
    return { ...nettoyer(JSON.parse(localStorage.getItem(LOCAL) ?? 'null')), surAppareil: true }
  } catch {
    return { ...VIDE, surAppareil: true }
  }
}

export async function lireCourses(): Promise<Courses> {
  const { data, error } = await supabase.from('recettes_courses').select('selection, coches, ajouts').maybeSingle()
  if (error) {
    if (tableAbsente(error) || /recettes_courses/.test(error.message)) return local()
    throw error
  }
  return nettoyer(data as Partial<Courses> | null)
}

export async function ecrireCourses(c: Courses): Promise<void> {
  const propre = nettoyer(c)
  if (c.surAppareil) {
    localStorage.setItem(LOCAL, JSON.stringify(propre))
    return
  }
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) throw new Error('Session expirée, reconnecte-toi à Nido.')
  const { error } = await supabase.from('recettes_courses').upsert({ user_id: u.user.id, ...propre }, { onConflict: 'user_id' })
  if (error) throw error
}

// Listes de courses. Deux sortes :
//  - la liste perso (table recettes_courses, une ligne par personne) : on garde les recettes choisies (par leur id),
//    leur nombre de personnes, les cases cochées et les articles ajoutés à la main ;
//  - la liste d'un groupe Nido, le foyer (table recettes_courses_groupe) : la même chose, mais chaque recette garde
//    une copie de ses ingrédients (les recettes restent privées), et chaque écriture part de la dernière version
//    lue (colonne version) pour ne jamais écraser ce que l'autre vient de faire.
// Le serveur fait foi. Tant que la table perso n'existe pas, la liste est gardée sur l'appareil.
import { supabase } from './supabase'
import { tableAbsente, type Fiche } from './fiches'
import type { Ingredient, Recette } from './recette'
import { personnesDe } from './portions'

export type ChoixRecette = {
  fiche: string
  personnes: number
  /** Copie gardée dans une liste partagée : titre, nombre de personnes de la recette, ingrédients. */
  titre?: string
  base?: number
  ingredients?: Ingredient[]
}
/** Nido Courses (apps/courses) écrit dans la même liste et y range en plus quantité, note, rayon et emoji : on les garde. */
export type Ajout = { id: string; texte: string; coche: boolean; quantite?: string }
export type Courses = {
  selection: ChoixRecette[]
  coches: string[]
  ajouts: Ajout[]
  surAppareil?: boolean
  /** Liste d'un groupe : sa version sur le serveur. */
  version?: number
  /** La liste partagée n'est pas encore installée sur le serveur. */
  indisponible?: boolean
}
export type Groupe = { id: string; nom: string }
/** 'perso', ou l'id d'un groupe. */
export type QuelleListe = string

export const SUJET_COURSES = 'recettes-courses'
const LOCAL = 'nido.recettes.courses'
const CHOIX = 'nido.recettes.liste'
export const VIDE: Courses = { selection: [], coches: [], ajouts: [] }

const ingredientsPropres = (v: unknown): Ingredient[] | undefined =>
  Array.isArray(v)
    ? v.filter((i) => i && typeof i.nom === 'string').slice(0, 80).map((i) => ({ nom: String(i.nom).slice(0, 200), quantite: String(i.quantite ?? '').slice(0, 100) }))
    : undefined

function nettoyer(c: Partial<Courses> | null | undefined): Courses {
  return {
    selection: Array.isArray(c?.selection)
      ? c!.selection
          .filter((s) => s && typeof s.fiche === 'string' && s.personnes > 0)
          .map((s) => ({
            fiche: s.fiche,
            personnes: s.personnes,
            ...(s.ingredients ? { titre: String(s.titre ?? '').slice(0, 200), base: Number(s.base) || 0, ingredients: ingredientsPropres(s.ingredients) } : {}),
          }))
      : [],
    coches: Array.isArray(c?.coches) ? c!.coches.filter((x) => typeof x === 'string') : [],
    ajouts: Array.isArray(c?.ajouts) ? c!.ajouts.filter((a) => a && typeof a.texte === 'string') : [],
  }
}

/** La recette telle qu'on la garde dans une liste partagée. */
export function copieRecette(f: Fiche, personnes: number): ChoixRecette {
  return { fiche: f.id, personnes, titre: f.titre, base: personnesDe(f.contenu) ?? 0, ingredients: f.contenu.ingredients }
}

/** Une recette de la liste, prête pour le calcul : depuis sa copie, ou depuis la fiche de la personne. */
export function recetteDuChoix(s: ChoixRecette, fiche: Fiche | undefined): { titre: string; recette: Recette; base: number } | null {
  if (s.ingredients) {
    const recette = { genre: 'recette', titre: s.titre ?? '', personnes: s.base ?? 0, portions: '', ingredients: s.ingredients } as unknown as Recette
    return { titre: s.titre || 'Recette', recette, base: s.base || s.personnes }
  }
  return fiche ? { titre: fiche.titre, recette: fiche.contenu, base: personnesDe(fiche.contenu) ?? 2 } : null
}

// --- Choix de la liste (sur cet appareil) ---
export const listeChoisie = (): QuelleListe => localStorage.getItem(CHOIX) || 'perso'
export const choisirListe = (l: QuelleListe) => localStorage.setItem(CHOIX, l)

export async function listerGroupes(): Promise<Groupe[]> {
  const { data, error } = await supabase.from('core_groupes').select('id, nom').order('nom')
  if (error) return []
  return (data ?? []) as Groupe[]
}

// --- Liste perso ---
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

// --- Liste du groupe ---
export async function lireCoursesGroupe(groupe: string): Promise<Courses> {
  const { data, error } = await supabase.from('recettes_courses_groupe').select('selection, coches, ajouts, version').eq('groupe_id', groupe).maybeSingle()
  if (error) {
    if (tableAbsente(error) || /recettes_courses_groupe/.test(error.message)) return { ...VIDE, indisponible: true }
    throw error
  }
  return { ...nettoyer(data as Partial<Courses> | null), version: (data as { version?: number } | null)?.version ?? 0 }
}

/**
 * Applique `changer` à la dernière version du serveur et l'écrit seulement si personne n'a écrit entre-temps ;
 * sinon on relit et on recommence (au plus 4 fois). Renvoie la liste écrite.
 */
export async function ecrireCoursesGroupe(groupe: string, changer: (c: Courses) => Courses, depart?: Courses): Promise<Courses> {
  let actuelle = depart && depart.version !== undefined ? depart : await lireCoursesGroupe(groupe)
  for (let essai = 0; essai < 4; essai++) {
    if (actuelle.indisponible) throw new Error("La liste partagée n'est pas encore installée sur le serveur.")
    const voulue = nettoyer(changer(actuelle))
    if (!actuelle.version) {
      const { data, error } = await supabase.from('recettes_courses_groupe').insert({ groupe_id: groupe, ...voulue }).select('version').maybeSingle()
      if (!error) return { ...voulue, version: (data as { version: number } | null)?.version ?? 1 }
      if (error.code !== '23505') throw error
    } else {
      const { data, error } = await supabase
        .from('recettes_courses_groupe')
        .update(voulue)
        .eq('groupe_id', groupe)
        .eq('version', actuelle.version)
        .select('version')
      if (error) throw error
      if (data?.length) return { ...voulue, version: (data[0] as { version: number }).version }
    }
    actuelle = await lireCoursesGroupe(groupe) // quelqu'un a écrit entre-temps : on repart de sa version
  }
  throw new Error('La liste change trop vite, réessaie.')
}

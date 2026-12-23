// Le pont vers Nido Courses : une recette envoyée rejoint la sélection de la liste (tables recettes_courses pour la
// liste perso, recettes_courses_groupe pour celle d'un groupe). Courses en tire les ingrédients, les additionne et les range.
// Une liste partagée reçoit une copie des ingrédients : la recette elle-même reste privée.
import { regrouper } from './courses'
import type { Fiche } from './fiches'
import { ajusterRecette, personnesDe } from './portions'
import type { Ingredient } from './recette'
import { supabase } from './supabase'

export type ChoixRecette = { fiche: string; personnes: number; titre?: string; base?: number; ingredients?: Ingredient[] }
/** Les articles ajoutés à la main appartiennent à Courses : on les rend tels quels. */
export type Liste = { selection: ChoixRecette[]; coches: string[]; ajouts: unknown[]; version?: number }
export type Groupe = { id: string; nom: string; foyer: boolean }

export const SUJET_COURSES = 'recettes-courses'
export const PERSO = 'perso'
/** Même clé que Nido Courses : les deux applis parlent toujours de la même liste. */
const CHOIX = 'nido.courses.liste'

export const listeRetenue = () => localStorage.getItem(CHOIX)
export const retenirListe = (id: string) => localStorage.setItem(CHOIX, id)

/** Liste visée, comme dans Courses : la dernière choisie, sinon celle du foyer, sinon la liste perso. */
export function listeVisee(choix: string | null, groupes: Groupe[]): string {
  if (choix === PERSO) return PERSO
  return (groupes.find((g) => g.id === choix) ?? (choix === null ? groupes.find((g) => g.foyer) : undefined))?.id ?? PERSO
}

/** Les groupes où la personne peut écrire. */
export async function listerGroupes(uid: string): Promise<Groupe[]> {
  const [g, m] = await Promise.all([
    supabase.from('core_groupes').select('id, nom, type').order('nom'),
    supabase.from('core_membres').select('groupe_id, role').eq('user_id', uid),
  ])
  if (g.error) throw g.error
  if (m.error) throw m.error
  const lecteur = new Set((m.data ?? []).filter((x) => x.role === 'lecteur').map((x) => x.groupe_id as string))
  return (g.data ?? []).filter((x) => !lecteur.has(x.id as string)).map((x) => ({ id: x.id as string, nom: x.nom as string, foyer: x.type === 'couple' || x.type === 'famille' }))
}

/** Met la recette dans la liste (ou change son nombre de personnes). Ses ingrédients sont de nouveau à prendre. */
export function avecRecette(l: Liste, f: Pick<Fiche, 'id' | 'titre' | 'contenu'>, personnes: number, partagee: boolean): Liste {
  const base = personnesDe(f.contenu)
  const choix: ChoixRecette = { fiche: f.id, personnes, ...(partagee ? { titre: f.titre, base: base ?? 2, ingredients: f.contenu.ingredients } : {}) }
  const cles = new Set(regrouper([{ titre: f.titre, ingredients: ajusterRecette(f.contenu, base ?? 2, personnes).ingredients }]).map((x) => x.cle))
  return {
    ...l,
    selection: l.selection.some((s) => s.fiche === f.id) ? l.selection.map((s) => (s.fiche === f.id ? choix : s)) : [...l.selection, choix],
    coches: l.coches.filter((c) => !cles.has(c)),
  }
}
export const sansRecette = (l: Liste, fiche: string): Liste => ({ ...l, selection: l.selection.filter((s) => s.fiche !== fiche) })

const lue = (d: { selection?: unknown; coches?: unknown; ajouts?: unknown; version?: number } | null): Liste => {
  const tableau = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])
  return { selection: tableau<ChoixRecette>(d?.selection), coches: tableau<string>(d?.coches), ajouts: tableau(d?.ajouts), version: d?.version ?? 0 }
}

export async function lireListe(uid: string, liste: string): Promise<Liste> {
  const { data, error } = liste === PERSO
    ? await supabase.from('recettes_courses').select('selection, coches, ajouts').eq('user_id', uid).maybeSingle()
    : await supabase.from('recettes_courses_groupe').select('selection, coches, ajouts, version').eq('groupe_id', liste).maybeSingle()
  if (error) throw error
  return lue(data)
}

/** Part toujours de la dernière version du serveur ; si l'autre a écrit entre-temps, on relit et on recommence. */
export async function modifierListe(uid: string, liste: string, changer: (l: Liste) => Liste): Promise<void> {
  for (let essai = 0; essai < 5; essai++) {
    const { version, ...voulue } = changer(await lireListe(uid, liste))
    if (liste === PERSO) {
      const { error } = await supabase.from('recettes_courses').upsert({ user_id: uid, ...voulue }, { onConflict: 'user_id' })
      if (error) throw error
      return
    }
    if (!version) {
      const { error } = await supabase.from('recettes_courses_groupe').insert({ groupe_id: liste, ...voulue })
      if (!error) return
      if (error.code !== '23505') throw error
    } else {
      const { data, error } = await supabase.from('recettes_courses_groupe').update(voulue).eq('groupe_id', liste).eq('version', version).select('version')
      if (error) throw error
      if (data?.length) return
    }
  }
  throw new Error('La liste change trop vite, réessaie.')
}

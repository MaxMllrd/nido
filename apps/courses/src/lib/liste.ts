// La liste de courses. Tables recettes_courses (perso) et recettes_courses_groupe (foyer), où Nido Recettes
// envoie aussi ses recettes (apps/recettes/src/lib/versCourses.ts) : leurs ingrédients arrivent ici.
//  - selection : les recettes choisies ; coches : leurs ingrédients déjà pris (clés de Recettes) ;
//  - ajouts : les articles ajoutés à la main. Nido Courses y range en plus quantité, note, rayon et emoji.
import { affiner, classer, cleArticle, cleRecette, estRayon, type Rayon } from './catalogue'
import { regrouper, type LigneCourses } from './courses'
import { ajusterRecette, personnesDe } from './portions'
import type { Ingredient, Recette } from './recette'
import type { Source } from './depot'
import { supabase } from './supabase'

export type Ajout = { id: string; texte: string; coche: boolean; quantite?: string; note?: string; rayon?: Rayon; emoji?: string }
export type ChoixRecette = { fiche: string; personnes: number; titre?: string; base?: number; ingredients?: Ingredient[] }
export type Liste = { selection: ChoixRecette[]; coches: string[]; ajouts: Ajout[]; version?: number }
export type Groupe = { id: string; nom: string; foyer: boolean; lecteur: boolean }
export type Fiche = { id: string; titre: string; contenu: Recette }

export const VIDE: Liste = { selection: [], coches: [], ajouts: [] }
export const SUJET_COURSES = 'recettes-courses'
export const MAX_ARTICLES = 200

export type Op =
  | { t: 'ajouter'; article: Ajout }
  | { t: 'modifier'; id: string; champs: Partial<Omit<Ajout, 'id'>> }
  /** Un texte qui contenait plusieurs articles. */
  | { t: 'remplacer'; id: string; par: Ajout[] }
  | { t: 'retirer'; ids: string[] }
  | { t: 'cocher'; ids: string[]; cle?: string; valeur: boolean }
  /** Recette envoyée par Nido Recettes : son nombre de personnes, ou on l'enlève. */
  | { t: 'personnes'; fiche: string; n: number }
  | { t: 'retirer-recette'; fiche: string }
  /** Fin des courses : les articles pris quittent la liste, avec les recettes dont tout est pris. */
  | { t: 'terminer'; ids: string[]; fiches: string[]; cles: string[] }

export function appliquer(l: Liste, op: Op): Liste {
  const poser = (a: Ajout[]) => ({ ...l, ajouts: a.slice(0, MAX_ARTICLES) })
  switch (op.t) {
    case 'ajouter':
      return l.ajouts.some((a) => a.id === op.article.id) ? l : poser([...l.ajouts, op.article])
    case 'modifier':
      return poser(l.ajouts.map((a) => (a.id === op.id ? { ...a, ...op.champs } : a)))
    case 'remplacer':
      return poser(l.ajouts.flatMap((a) => (a.id === op.id ? op.par.map((p) => ({ ...p, coche: a.coche })) : [a])))
    case 'retirer':
      return poser(l.ajouts.filter((a) => !op.ids.includes(a.id)))
    case 'cocher': {
      const coches = op.cle === undefined ? l.coches : op.valeur ? [...new Set([...l.coches, op.cle])] : l.coches.filter((c) => c !== op.cle)
      return { ...l, coches, ajouts: l.ajouts.map((a) => (op.ids.includes(a.id) ? { ...a, coche: op.valeur } : a)) }
    }
    case 'personnes':
      return { ...l, selection: l.selection.map((s) => (s.fiche === op.fiche ? { ...s, personnes: Math.min(50, Math.max(1, op.n)) } : s)) }
    case 'retirer-recette':
      return { ...l, selection: l.selection.filter((s) => s.fiche !== op.fiche) }
    case 'terminer':
      return {
        ...l,
        ajouts: l.ajouts.filter((a) => !op.ids.includes(a.id)),
        selection: l.selection.filter((s) => !op.fiches.includes(s.fiche)),
        coches: l.coches.filter((c) => !op.cles.includes(c)),
      }
  }
}

/* ---------- Ce qu'on affiche ---------- */

export type Article = {
  cle: string
  nom: string
  quantite: string
  note: string
  rayon: Rayon
  emoji: string
  coche: boolean
  /** Articles ajoutés à la main derrière cette tuile. */
  ids: string[]
  /** Clé de l'ingrédient côté Recettes, s'il vient d'une recette. */
  cleRecette?: string
  recettes: string[]
}

export function recettesDe(l: Liste, fiches: Fiche[]): { fiche: string; titre: string; personnes: number; ingredients: Ingredient[] }[] {
  return l.selection.flatMap((s) => {
    const f = fiches.find((x) => x.id === s.fiche)
    const r: Recette | undefined = s.ingredients ? { titre: s.titre ?? '', portions: '', personnes: s.base ?? 0, ingredients: s.ingredients } : f?.contenu
    if (!r?.ingredients) return []
    // Mêmes calculs que Recettes : les deux applis doivent montrer les mêmes quantités.
    const base = s.ingredients ? s.base || s.personnes : personnesDe(r as never) ?? 2
    return [{ fiche: s.fiche, titre: s.titre || f?.titre || 'Recette', personnes: s.personnes, ingredients: ajusterRecette(r as never, base, s.personnes).ingredients }]
  })
}

/** Une tuile par produit : l'article ajouté à la main et l'ingrédient de recette du même nom sont réunis. */
export function articles(l: Liste, fiches: Fiche[]): Article[] {
  const lignes: LigneCourses[] = regrouper(recettesDe(l, fiches).map((r) => ({ titre: r.titre, ingredients: r.ingredients })))
  const sortie: Article[] = lignes.map((x) => ({
    cle: `r:${x.cle}`, nom: x.nom, quantite: x.quantite === 'selon besoin' ? '' : x.quantite, note: '', ...classer(x.nom),
    coche: l.coches.includes(x.cle), ids: [], cleRecette: x.cle, recettes: x.recettes,
  }))
  const parCle = new Map(sortie.map((a) => [cleRecette(a.nom), a]))
  for (const a of l.ajouts) {
    const deviné = classer(a.texte)
    const r = parCle.get(cleRecette(a.texte))
    if (r && !r.ids.length) {
      r.ids.push(a.id)
      r.quantite = [r.quantite, a.quantite].filter(Boolean).join(' + ')
      r.note = a.note ?? ''
      r.coche = r.coche && a.coche
      if (a.rayon) r.rayon = affiner(a.rayon, a.texte)
      if (a.emoji) r.emoji = a.emoji
      continue
    }
    sortie.push({
      cle: a.id, nom: a.texte, quantite: a.quantite ?? '', note: a.note ?? '', rayon: a.rayon ? affiner(a.rayon, a.texte) : deviné.rayon, emoji: a.emoji || deviné.emoji,
      coche: a.coche, ids: [a.id], recettes: [],
    })
  }
  return sortie
}

/** Ce que « Terminer » enlève. Une recette part quand tous ses ingrédients sont pris ; sinon ses coches restent. */
export function finDesCourses(l: Liste, liste: Article[], fiches: Fiche[]): Extract<Op, { t: 'terminer' }> {
  const recettes = recettesDe(l, fiches)
  const cles = new Map(recettes.map((r) => [r.fiche, regrouper([{ titre: r.titre, ingredients: r.ingredients }]).map((x) => x.cle)]))
  const finies = recettes.filter((r) => cles.get(r.fiche)!.every((c) => l.coches.includes(c))).map((r) => r.fiche)
  const encore = new Set(recettes.filter((r) => !finies.includes(r.fiche)).flatMap((r) => cles.get(r.fiche)!))
  return {
    t: 'terminer', fiches: finies,
    ids: l.ajouts.filter((a) => a.coche && liste.some((x) => x.ids.includes(a.id))).map((a) => a.id),
    cles: finies.flatMap((f) => cles.get(f)!).filter((c) => !encore.has(c)),
  }
}

/** Article déjà dans la liste (pas pris ou pris), pour ne pas l'ajouter deux fois. */
export const dejaLa = (liste: Article[], nom: string) => liste.find((a) => cleArticle(a.nom) === cleArticle(nom))

export function texteListe(liste: Article[], ordre: { id: Rayon; nom: string }[]): string {
  return ordre
    .map((r) => ({ r, l: liste.filter((a) => a.rayon === r.id && !a.coche) }))
    .filter((x) => x.l.length)
    .map(({ r, l }) => `${r.nom.toUpperCase()}\n${l.map((a) => `- ${a.nom}${a.quantite ? ` : ${a.quantite}` : ''}${a.note ? ` (${a.note})` : ''}`).join('\n')}`)
    .join('\n\n')
}

/* ---------- Serveur ---------- */

const texte = (v: unknown, max: number) => (typeof v === 'string' && v ? v.slice(0, max) : undefined)

function nettoyer(d: Partial<Record<keyof Liste, unknown>> | null): Liste {
  const liste = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : [])
  return {
    selection: liste<ChoixRecette>(d?.selection).filter((s) => s && typeof s.fiche === 'string' && s.personnes > 0),
    coches: liste<unknown>(d?.coches).filter((c): c is string => typeof c === 'string'),
    ajouts: liste<Ajout>(d?.ajouts).filter((a) => a && typeof a.texte === 'string' && typeof a.id === 'string').map((a) => ({
      ...a, coche: !!a.coche, quantite: texte(a.quantite, 60), note: texte(a.note, 200), rayon: estRayon(a.rayon) ? a.rayon : undefined, emoji: texte(a.emoji, 16),
    })),
  }
}

const sansVersion = ({ selection, coches, ajouts }: Liste) => ({ selection, coches, ajouts })

/** Écriture qui part toujours de la dernière version : si quelqu'un a écrit entre-temps, on relit et on rejoue. */
export async function ecrireVersion<D extends { version?: number }>(
  lire: () => Promise<D>, creer: (d: D) => PromiseLike<{ error: { code?: string } | null }>,
  modifier: (d: D, version: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>, changer: (d: D) => D, depart: D | null,
): Promise<D> {
  let actuelle = depart ?? (await lire())
  for (let essai = 0; essai < 5; essai++) {
    const voulue = changer(actuelle)
    if (!actuelle.version) {
      const { error } = await creer(voulue)
      if (!error) return { ...voulue, version: 1 }
      if (error.code !== '23505') throw error
    } else {
      const { data, error } = await modifier(voulue, actuelle.version)
      if (error) throw error
      if (data?.length) return { ...voulue, version: actuelle.version + 1 }
    }
    actuelle = await lire()
  }
  throw new Error('La liste change trop vite, nouvel essai dans un instant.')
}

export function sourceListe(uid: string, groupe: string | null): Source<Liste> {
  if (!groupe) {
    const lire = async () => {
      const { data, error } = await supabase.from('recettes_courses').select('selection, coches, ajouts').eq('user_id', uid).maybeSingle()
      if (error) throw error
      return nettoyer(data)
    }
    return {
      lire,
      // Pas de colonne « version » sur la liste perso : on relit juste avant d'écrire.
      async ecrire(changer) {
        const voulue = changer(await lire())
        const { error } = await supabase.from('recettes_courses').upsert({ user_id: uid, ...sansVersion(voulue) }, { onConflict: 'user_id' })
        if (error) throw error
        return voulue
      },
    }
  }
  const table = () => supabase.from('recettes_courses_groupe')
  const lire = async (): Promise<Liste> => {
    const { data, error } = await table().select('selection, coches, ajouts, version').eq('groupe_id', groupe).maybeSingle()
    if (error) throw error
    return { ...nettoyer(data), version: data?.version ?? 0 }
  }
  return {
    lire,
    ecrire: (changer, depart) => ecrireVersion(
      lire,
      (l) => table().insert({ groupe_id: groupe, ...sansVersion(l) }),
      (l, v) => table().update(sansVersion(l)).eq('groupe_id', groupe).eq('version', v).select('version'),
      changer, depart,
    ),
  }
}

export async function listerGroupes(uid: string): Promise<Groupe[]> {
  const [g, m] = await Promise.all([
    supabase.from('core_groupes').select('id, nom, type').order('nom'),
    supabase.from('core_membres').select('groupe_id, role').eq('user_id', uid),
  ])
  if (g.error) throw g.error
  const roles = new Map((m.data ?? []).map((x) => [x.groupe_id as string, x.role as string]))
  return (g.data ?? []).map((x) => ({ id: x.id as string, nom: x.nom as string, foyer: x.type === 'couple' || x.type === 'famille', lecteur: roles.get(x.id as string) === 'lecteur' }))
}

/** Mes recettes choisies (la liste perso ne garde que leur identifiant), avec une copie pour le hors-ligne. */
export async function lireFiches(ids: string[]): Promise<Fiche[]> {
  if (!ids.length) return []
  const { data, error } = await supabase.from('recettes_fiches').select('id, titre, contenu').in('id', ids)
  if (error) throw error
  return (data ?? []) as Fiche[]
}

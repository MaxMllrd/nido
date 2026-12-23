// Ce que Nido Courses retient pour une liste (perso ou foyer), table courses_memoire :
//  - habituels : ce qu'on achète, pour le rajouter d'une touche ; leur nom n'est jamais « corrigé » ;
//  - magasins : les magasins favoris, l'ordre de leurs rayons et l'endroit où on a trouvé chaque produit.
import { affiner, cleArticle, estRayon, ORDRE_RAYONS, type Rayon } from './catalogue'
import type { Source } from './depot'
import { ecrireVersion } from './liste'
import { supabase } from './supabase'

export type Habituel = { cle: string; nom: string; emoji: string; rayon: Rayon; fois: number; vu: number }
export type Magasin = { id: string; nom: string; adresse: string; enseigne: string; rayons: Rayon[]; places: Record<string, string> }
export type Memoire = { habituels: Habituel[]; magasins: Magasin[]; actif: string | null; version?: number }

export const MEMOIRE_VIDE: Memoire = { habituels: [], magasins: [], actif: null }
export const SUJET_MEMOIRE = 'courses-memoire'
const MAX_HABITUELS = 150
const MAX_MAGASINS = 8

export type OpMemoire =
  | { t: 'vu'; nom: string; emoji: string; rayon: Rayon; quand: number; compter: boolean }
  | { t: 'oublier'; cle: string }
  | { t: 'magasin'; magasin: Magasin }
  | { t: 'retirer-magasin'; id: string }
  | { t: 'choisir'; id: string | null }
  | { t: 'ordre'; id: string; rayons: Rayon[] }
  | { t: 'place'; id: string; cle: string; texte: string }

/**
 * Ordre complet : un rayon qui manque (ajouté plus tard) se place juste après celui qui le précède d'habitude,
 * pour qu'un magasin enregistré garde son trajet (les fromages arrivent après les yaourts, pas à la fin).
 */
export function ordreComplet(r: Rayon[]): Rayon[] {
  const ordre = [...new Set(r.filter(estRayon))]
  for (const [i, id] of ORDRE_RAYONS.entries()) {
    if (ordre.includes(id)) continue
    let j = -1
    for (let k = i - 1; k >= 0 && j < 0; k--) j = ordre.indexOf(ORDRE_RAYONS[k])
    ordre.splice(j + 1, 0, id)
  }
  return ordre
}

export function appliquerMemoire(m: Memoire, op: OpMemoire): Memoire {
  const surMagasin = (id: string, f: (x: Magasin) => Magasin) => ({ ...m, magasins: m.magasins.map((x) => (x.id === id ? f(x) : x)) })
  switch (op.t) {
    case 'vu': {
      const cle = cleArticle(op.nom)
      const deja = m.habituels.find((h) => h.cle === cle)
      const h: Habituel = { cle, nom: op.nom, emoji: op.emoji, rayon: op.rayon, fois: (deja?.fois ?? 0) + (op.compter ? 1 : 0), vu: Math.max(op.quand, deja?.vu ?? 0) }
      return { ...m, habituels: [h, ...m.habituels.filter((x) => x.cle !== cle)].sort((a, b) => b.vu - a.vu).slice(0, MAX_HABITUELS) }
    }
    case 'oublier':
      return { ...m, habituels: m.habituels.filter((h) => h.cle !== op.cle) }
    case 'magasin':
      return { ...m, actif: op.magasin.id, magasins: m.magasins.some((x) => x.id === op.magasin.id) ? m.magasins : [...m.magasins, op.magasin].slice(-MAX_MAGASINS) }
    case 'retirer-magasin':
      return { ...m, actif: m.actif === op.id ? null : m.actif, magasins: m.magasins.filter((x) => x.id !== op.id) }
    case 'choisir':
      return { ...m, actif: op.id }
    case 'ordre':
      return surMagasin(op.id, (x) => ({ ...x, rayons: ordreComplet(op.rayons) }))
    case 'place':
      return surMagasin(op.id, (x) => {
        const places = { ...x.places }
        if (op.texte.trim()) places[op.cle] = op.texte.trim().slice(0, 40)
        else delete places[op.cle]
        return { ...x, places }
      })
  }
}

/**
 * Range les rayons dans l'ordre où on vient de les parcourir, sans toucher à ceux où on n'est pas passé :
 * les rayons visités se partagent les places qu'ils occupaient déjà.
 */
export function apprendreOrdre(ordre: Rayon[], parcours: Rayon[]): Rayon[] {
  const visites = [...new Set(parcours)]
  let i = 0
  return ordreComplet(ordre).map((r) => (visites.includes(r) ? visites[i++] : r))
}

function nettoyer(d: { habituels?: unknown; magasins?: unknown; magasin_actif?: unknown; version?: number } | null): Memoire {
  const h = Array.isArray(d?.habituels) ? (d.habituels as Habituel[]) : []
  const m = Array.isArray(d?.magasins) ? (d.magasins as Magasin[]) : []
  const magasins = m.filter((x) => x && typeof x.id === 'string' && typeof x.nom === 'string').map((x) => ({
    id: x.id, nom: x.nom, adresse: String(x.adresse ?? ''), enseigne: String(x.enseigne ?? ''),
    rayons: ordreComplet(Array.isArray(x.rayons) ? x.rayons : []),
    places: Object.fromEntries(Object.entries(x.places ?? {}).filter(([, v]) => typeof v === 'string')),
  }))
  return {
    habituels: h.filter((x) => x && typeof x.nom === 'string' && typeof x.cle === 'string').map((x) => ({
      cle: x.cle, nom: x.nom, emoji: String(x.emoji ?? '🛒'), rayon: estRayon(x.rayon) ? affiner(x.rayon, String(x.nom)) : 'autres', fois: Number(x.fois) || 0, vu: Number(x.vu) || 0,
    })),
    magasins,
    actif: magasins.some((x) => x.id === d?.magasin_actif) ? (d!.magasin_actif as string) : null,
    version: d?.version ?? 0,
  }
}

export function sourceMemoire(uid: string, groupe: string | null): Source<Memoire> {
  const [colonne, valeur] = groupe ? ['groupe_id', groupe] : ['user_id', uid]
  const table = () => supabase.from('courses_memoire')
  const lignes = (m: Memoire) => ({ habituels: m.habituels, magasins: m.magasins, magasin_actif: m.actif })
  const lire = async () => {
    const { data, error } = await table().select('habituels, magasins, magasin_actif, version').eq(colonne, valeur).maybeSingle()
    if (error) throw error
    return nettoyer(data)
  }
  return {
    lire,
    ecrire: (changer, depart) => ecrireVersion(
      lire,
      (m) => table().insert({ [colonne]: valeur, ...lignes(m) }),
      (m, v) => table().update(lignes(m)).eq(colonne, valeur).eq('version', v).select('version'),
      changer, depart,
    ),
  }
}

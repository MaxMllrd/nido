/**
 * Les dossiers. Une note porte son chemin (« Maison/Travaux ») ; un dossier vide a son propre bloc, pour exister sans note.
 * Rien d'autre à tenir à jour : l'arbre se déduit des deux.
 */
import { effacer, enregistrer, modifier, type Base, type Session } from './depot'
import type { Note } from './types'

const PROFONDEUR = 8
/** Un import plus gros est sans doute une erreur de fichier. */
export const DOSSIERS_MAX = 500

/** « / Maison //Travaux/ » devient « Maison/Travaux ». Les caractères refusés par Windows partent : l'export en fait de vrais dossiers. */
export const nettoyerChemin = (c: string): string => c.split('/')
  .map((x) => [...x.replace(/[\\:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '')].slice(0, 60).join('').trim())
  .filter(Boolean).slice(0, PROFONDEUR).join('/')

export const nomDe = (chemin: string) => chemin.slice(chemin.lastIndexOf('/') + 1)
export const parentDe = (chemin: string) => chemin.slice(0, Math.max(0, chemin.lastIndexOf('/')))
export const estDans = (chemin: string | undefined, dossier: string) => chemin === dossier || (chemin ?? '').startsWith(`${dossier}/`)

/** Avec tous ses parents. */
const lignee = (chemin: string) => chemin.split('/').map((_, i, t) => t.slice(0, i + 1).join('/'))

/** Tous les dossiers, parents compris, avec le nombre de notes (sous-dossiers compris). Un parent vient avant ses enfants. */
export function arbre(bases: Pick<Base, 'notes' | 'dossiers'>[]): Map<string, number> {
  const n = new Map<string, number>()
  for (const b of bases) {
    for (const d of b.dossiers) for (const x of lignee(d.chemin)) n.set(x, n.get(x) ?? 0)
    for (const note of b.notes) if (note.dossier && !note.supprimeeLe) for (const x of lignee(note.dossier)) n.set(x, (n.get(x) ?? 0) + 1)
  }
  return new Map([...n].sort(([a], [b]) => {
    const [x, y] = [a.split('/'), b.split('/')]
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i].localeCompare(y[i], 'fr', { numeric: true })
    return x.length - y.length
  }))
}

/** Crée ceux qui manquent. Rend combien. */
export async function creerDossiers(s: Session, base: Base, chemins: string[]): Promise<number> {
  const connus = new Set(arbre([base]).keys())
  const neufs = [...new Set(chemins.map(nettoyerChemin).filter(Boolean).flatMap(lignee))].filter((c) => !connus.has(c))
  if (neufs.length > DOSSIERS_MAX) throw new Error(`Ce schéma contient ${neufs.length} dossiers. ${DOSSIERS_MAX} au plus à la fois.`)
  // Un parent existe déjà par ses enfants : seuls les bouts ont besoin d'un bloc.
  for (const chemin of neufs.filter((c) => !neufs.some((x) => x.startsWith(`${c}/`)))) {
    await modifier(s, base.espace, crypto.randomUUID(), () => ({ genre: 'dossier', chemin }))
  }
  return neufs.length
}

/** Change le dossier d'une note, sans changer sa date : ranger n'est pas écrire. */
export const deplacerNote = (s: Session, base: Base, note: Note, dossier: string, etiquettes = note.etiquettes): Promise<unknown> => {
  const { dossier: _, ...reste } = note
  return enregistrer(s, base.espace, { ...reste, etiquettes, ...(dossier && { dossier }) }, true)
}

/** Renomme ou déplace un dossier et tout ce qu'il contient. `vers` vide : ses notes et sous-dossiers remontent d'un cran. */
export async function renommerDossier(s: Session, base: Base, de: string, vers: string): Promise<void> {
  const cible = nettoyerChemin(vers)
  if (cible === de) return
  if (cible && estDans(cible, de)) throw new Error('Un dossier ne peut pas aller dans lui-même.')
  const nouveau = (c: string) => (cible ? cible + c.slice(de.length) : [parentDe(de), c.slice(de.length + 1)].filter(Boolean).join('/'))
  for (const n of base.notes) if (n.dossier && estDans(n.dossier, de)) await deplacerNote(s, base, n, nettoyerChemin(nouveau(n.dossier)))
  for (const d of base.dossiers) {
    if (!estDans(d.chemin, de)) continue
    const chemin = nettoyerChemin(nouveau(d.chemin))
    await (chemin ? modifier(s, base.espace, d.id, () => ({ genre: 'dossier', chemin })) : effacer(s, base.espace, d.id))
  }
}

/**
 * Lit un schéma de dossiers, sous la forme que la personne a sous la main : une liste en retrait, des puces, l'affichage
 * de la commande « tree », des chemins (« Maison/Travaux »), ou du JSON.
 */
export function lireSchema(texte: string): string[] {
  const t = texte.trim()
  let chemins: string[] = []
  if (/^[[{]/.test(t)) {
    let json: unknown
    try { json = JSON.parse(t) } catch { throw new Error('Ce JSON est incomplet ou mal écrit.') }
    lireJson(json, '', chemins)
  } else {
    const niveaux: { retrait: number; chemin: string }[] = []
    for (const ligne of texte.replace(/\r/g, '').split('\n')) {
      // Les traits de « tree » comptent comme du retrait.
      const plat = ligne.replace(/\t/g, '    ').replace(/[│├└─┬|`\u00a0]/g, ' ').replace(/^(\s*)-{2,}\s/, '$1   ')
      const m = /^(\s*)(?:[-*+•]\s+|\d+[.)]\s+|#{1,6}\s+)?(.+)$/.exec(plat)
      if (!m || !m[2].trim()) continue
      const titres = /^\s*(#{1,6})\s/.exec(plat)
      const retrait = titres ? titres[1].length : m[1].length
      const chemin = nettoyerChemin(m[2].trim().replace(/^\.?\/+/, '').replace(/[:/]+$/, ''))
      if (!chemin || chemin === '.') continue
      while (niveaux.length && niveaux.at(-1)!.retrait >= retrait) niveaux.pop()
      const complet = [niveaux.at(-1)?.chemin, chemin].filter(Boolean).join('/')
      niveaux.push({ retrait, chemin: complet })
      chemins.push(complet)
    }
  }
  chemins = [...new Set(chemins.map(nettoyerChemin).filter(Boolean).flatMap(lignee))]
  if (!chemins.length) throw new Error('Je ne trouve aucun dossier dans ce schéma.')
  return chemins
}

function lireJson(x: unknown, parent: string, sortie: string[]): void {
  const ajouter = (nom: string) => {
    const c = [parent, nettoyerChemin(nom)].filter(Boolean).join('/')
    if (c) sortie.push(c)
    return c
  }
  if (typeof x === 'string') ajouter(x)
  else if (Array.isArray(x)) for (const y of x) lireJson(y, parent, sortie)
  else if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    const nom = o.nom ?? o.name ?? o.titre ?? o.title
    const enfants = o.enfants ?? o.children ?? o.dossiers ?? o.folders ?? o.sous_dossiers
    if (typeof nom === 'string') {
      const c = ajouter(nom)
      if (enfants) lireJson(enfants, c, sortie)
    } else for (const [cle, v] of Object.entries(o)) lireJson(v && typeof v === 'object' ? v : [], ajouter(cle), sortie)
  }
}

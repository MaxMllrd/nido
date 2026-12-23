/**
 * Ce que Plume peut lire : les notes et le texte de leurs documents, coupés en passages d'une demi-page. Tout se cherche
 * sur l'appareil ; seuls les passages choisis partent vers l'IA. Une note « privée » n'en donne jamais.
 */
import type { Donnees } from './depot'
import { enMots, motsUtiles } from './recherche'
import type { Fichier, Note, NoteJointe } from './types'

const LONGUEUR = 1800
const REPRISE = 200

export type Passage = {
  /** Même source = même note ou même document. */
  source: string
  ref: NoteJointe
  infos: string
  texte: string
  /** Pour la recherche. */
  mots: string
  tete: string
  rangement: string
}
type Bout = { debut: number; fin: number; mots: string }

/** Coupe de préférence entre deux paragraphes, sinon entre deux phrases, sinon entre deux mots. */
export function decouper(texte: string): { debut: number; fin: number }[] {
  const bouts: { debut: number; fin: number }[] = []
  for (let debut = 0; debut < texte.length;) {
    let fin = Math.min(texte.length, debut + LONGUEUR)
    if (fin < texte.length) {
      const zone = texte.slice(debut + LONGUEUR / 2, fin)
      const coupe = [zone.lastIndexOf('\n\n'), zone.lastIndexOf('\n'), zone.lastIndexOf('. '), zone.search(/\s\S*$/)].find((i) => i >= 0)
      if (coupe !== undefined) fin = debut + LONGUEUR / 2 + coupe + 1
    }
    bouts.push({ debut, fin })
    if (fin >= texte.length) break
    const recul = texte.slice(fin - REPRISE, fin).search(/\s/)
    debut = recul < 0 ? fin : fin - REPRISE + recul + 1
  }
  return bouts
}

const decoupes = new Map<string, { texte: string; bouts: Bout[] }>()
const boutsDe = (cle: string, texte: string): Bout[] => {
  const connu = decoupes.get(cle)
  if (connu?.texte === texte) return connu.bouts
  const bouts = decouper(texte).map((b) => ({ ...b, mots: enMots(texte.slice(b.debut, b.fin)) }))
  decoupes.set(cle, { texte, bouts })
  return bouts
}
/** À la fermeture de la mémoire : rien de lisible ne doit rester. */
export const oublierPassages = () => decoupes.clear()

export const boutsDuDocument = (f: Fichier, textes: ReadonlyMap<string, string>): { texte: string; bouts: Bout[] } | null => {
  const texte = textes.get(f.id)
  return texte ? { texte, bouts: boutsDe(f.id, texte) } : null
}

const infosDe = (n: Note) => [n.dossier && `dossier : ${n.dossier}`, n.lien && `lien : ${n.lien}`, n.etiquettes.length && `étiquettes : ${n.etiquettes.join(', ')}`, `modifiée le ${n.modifieLe.slice(0, 10)}`]
  .filter(Boolean).join(' ; ')

function passagesDe(n: Note, textes: ReadonlyMap<string, string>): Passage[] {
  const ref = { id: n.id, version: n.version, titre: n.titre }
  const rangement = enMots(`${n.etiquettes.join(' ')} ${n.dossier ?? ''}`)
  const infos = infosDe(n)
  const fichiers = n.fichiers ?? []
  // Une note sans texte existe quand même : son titre, son lien et ses documents se cherchent.
  const bouts = n.texte ? boutsDe(n.id, n.texte) : [{ debut: 0, fin: 0, mots: '' }]
  const noms = fichiers.length ? `\n(documents joints : ${fichiers.map((f) => f.nom).join(', ')})` : ''
  const tete = enMots(`${n.titre} ${n.lien ?? ''}`)
  return [
    ...bouts.map((b, i): Passage => ({
      source: n.id, ref: bouts.length > 1 ? { ...ref, place: [b.debut, b.fin] } : ref, infos, texte: n.texte.slice(b.debut, b.fin) + (i ? '' : noms), mots: b.mots, tete, rangement,
    })),
    ...fichiers.flatMap((f): Passage[] => {
      const lu = boutsDuDocument(f, textes)
      const teteDoc = enMots(`${n.titre} ${f.nom}`)
      const base = { source: f.id, infos: `document « ${f.nom} » ; ${infos}`, tete: teteDoc, rangement }
      if (!lu) return [{ ...base, ref: { ...ref, fichier: f.id, nom: f.nom }, texte: '(texte de ce document pas encore lu)', mots: '' }]
      return lu.bouts.map((b) => ({ ...base, ref: { ...ref, fichier: f.id, nom: f.nom, place: [b.debut, b.fin] }, texte: lu.texte.slice(b.debut, b.fin), mots: b.mots }))
    }),
  ]
}

const basesDe = (d: Donnees) => (d.commun ? [d.perso, d.commun] : [d.perso])

export const tousLesPassages = (d: Donnees): Passage[] =>
  basesDe(d).flatMap((b) => b.notes.filter((n) => !n.supprimeeLe && !n.privee).flatMap((n) => passagesDe(n, b.textes)))

export const clePassage = (r: NoteJointe) => `${r.id}|${r.version}|${r.fichier ?? ''}|${r.place?.[0] ?? ''}`

const occurrences = (texte: string, mot: string, max: number) => {
  let n = 0
  for (let i = texte.indexOf(mot); i >= 0 && n < max; i = texte.indexOf(mot, i + 1)) n++
  return n
}

/** Les passages les plus proches de la question, dans la limite de `place` caractères. Ceux d'une même source se suivent, dans l'ordre du texte. */
export function choisir(passages: Passage[], question: string, place: number, max = 16): Passage[] {
  const mots = motsUtiles(question).map((m) => ` ${m}`)
  if (!mots.length) return []
  const poids = mots.map((m) => {
    const avec = passages.filter((p) => p.mots.includes(m) || p.tete.includes(m) || p.rangement.includes(m)).length
    return avec ? Math.log(1 + passages.length / avec) : 0
  })
  const notes = passages.map((p) => ({
    p, score: mots.reduce((t, m, k) => {
      if (!poids[k]) return t
      const n = occurrences(p.mots, m, 6)
      return t + poids[k] * ((n * 2.2) / (n + 1.2) + (p.tete.includes(m) ? 1.6 : 0) + (p.rangement.includes(m) ? 0.8 : 0))
    }, 0),
  })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score)
  const seuil = (notes[0]?.score ?? 0) * 0.2
  const pris: Passage[] = []
  let reste = place
  for (const { p, score } of notes) {
    if (score < seuil || pris.length >= max) break
    if (p.texte.length > reste) continue
    reste -= p.texte.length
    pris.push(p)
  }
  return enOrdre(pris)
}

const enOrdre = (l: Passage[]): Passage[] => {
  const rang = new Map<string, number>()
  for (const p of l) if (!rang.has(p.source)) rang.set(p.source, rang.size)
  return [...l].sort((a, b) => rang.get(a.source)! - rang.get(b.source)! || (a.ref.place?.[0] ?? 0) - (b.ref.place?.[0] ?? 0))
}

/** La suite d'un passage déjà lu, dans la même note ou le même document. */
export function suiteDe(passages: Passage[], ref: NoteJointe, place: number): Passage[] {
  let reste = place
  return passages.filter((p) => p.source === (ref.fichier ?? ref.id) && (p.ref.place?.[0] ?? 0) > (ref.place?.[0] ?? 0)).filter((p) => (reste -= p.texte.length) >= 0)
}

/** Le texte d'un passage déjà envoyé, tel qu'il est maintenant. Rien si sa note a été effacée ou rendue privée depuis. */
export function relire(d: Donnees, r: NoteJointe): { texte: string; infos: string; note: Note } | undefined {
  for (const b of basesDe(d)) {
    const note = b.notes.find((n) => n.id === r.id)
    if (!note || note.supprimeeLe || note.privee) continue
    const entier = r.fichier ? b.textes.get(r.fichier) ?? '' : note.texte
    // Une note réécrite depuis n'a plus ses passages aux mêmes places.
    const exact = r.place && (r.fichier || note.version === r.version)
    return { note, infos: infosDe(note), texte: exact ? entier.slice(...r.place!) : entier.slice(0, LONGUEUR * 3) }
  }
}

/** Les titres seuls, pour les questions sur l'ensemble (« qu'est-ce que j'ai sur la voiture ? »). */
export function sommaire(d: Donnees, retirees: ReadonlySet<string>, max = 400): string {
  const lignes = basesDe(d).flatMap((b) => b.notes.filter((n) => !n.supprimeeLe && !n.privee && !retirees.has(n.id)).map((n) =>
    `- ${n.dossier ? `${n.dossier} / ` : ''}${n.titre || 'Sans titre'}${n.fichiers ? ` (documents : ${n.fichiers.filter((f) => !retirees.has(f.id)).map((f) => f.nom).join(', ')})` : ''}`))
  return lignes.slice(0, max).join('\n') + (lignes.length > max ? `\n(et ${lignes.length - max} autres)` : '')
}

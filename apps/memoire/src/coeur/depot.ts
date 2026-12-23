/**
 * Les notes telles que l'appli les voit : la copie de l'appareil, plus les écritures en attente. Rien ici n'a besoin du
 * serveur ; c'est `synchroniser` (synchro.ts) qui aligne les deux.
 */
import { chiffrer, dechiffrer } from './coffre'
import { espaceCommun } from './commun'
import type { Attente, Local } from './local'
import type { Magasin, MagasinBlocs } from './magasin'
import { copierFichiers, effacerFichiers } from './fichiers'
import type { Bloc, Commun, Contenu, Discussion, Ia, Note } from './types'

/** Une base : la sienne (« perso ») ou la commune (son identifiant). */
export type Espace = {
  nom: string
  /** Ce à quoi chaque texte chiffré est lié : la personne, ou la base commune. */
  proprietaire: string
  cle: CryptoKey
  distant: MagasinBlocs
}

export type Session = {
  utilisateur: string
  magasin: Magasin
  local: Local
  perso: Espace
  /** Blocs déjà déchiffrés, par texte chiffré : une relecture ne refait que ce qui a changé. */
  memo: Map<string, Contenu>
  communs: Map<string, Promise<Espace>>
}

export const PERSO = 'perso'

export const ouvrirSession = (utilisateur: string, magasin: Magasin, local: Local, cle: CryptoKey): Session => ({
  utilisateur, magasin, local, perso: { nom: PERSO, proprietaire: utilisateur, cle, distant: magasin }, memo: new Map(), communs: new Map(),
})

export async function lireBloc(s: Session, e: Espace, b: Bloc): Promise<Contenu | null> {
  const connu = s.memo.get(b.donnees)
  if (connu) return connu
  const contenu = await dechiffrer(e.cle, e.proprietaire, b).catch(() => null)
  if (contenu) s.memo.set(b.donnees, contenu)
  return contenu
}

/** Ce que l'appareil sait d'une base, bloc par bloc : l'écriture en attente passe devant la copie du serveur. */
async function etat(s: Session, e: Espace) {
  const [copies, attentes] = await Promise.all([s.local.blocs(e.nom), s.local.attentes(e.nom)])
  const blocs = new Map(copies.map((b) => [b.id, b]))
  for (const a of attentes) blocs.set(a.id, a.bloc)
  return { blocs: [...blocs.values()], attentes }
}

export type Base = {
  espace: Espace; notes: Note[]
  /** Les dossiers créés sans note (voir dossiers.ts). */
  dossiers: { id: string; chemin: string }[]
  /** Le texte lu dans chaque document, par identifiant de document. */
  textes: ReadonlyMap<string, string>
}
export type Donnees = {
  perso: Base
  /** La base commune dont on a la clé. */
  commun: (Base & { ref: Commun }) | null
  ia: Ia | null
  /** La plus récente d'abord. */
  discussions: Discussion[]
  /** Écritures que le serveur n'a pas encore. */
  enAttente: number
  /** Blocs qu'on n'a pas pu déchiffrer (abîmés ou modifiés hors de l'appli). */
  abimes: number
}

export async function lire(s: Session): Promise<Donnees> {
  let abimes = 0
  let enAttente = 0
  const contenus = async (e: Espace) => {
    const { blocs, attentes } = await etat(s, e)
    enAttente += attentes.length
    const l = await Promise.all(blocs.map((b) => lireBloc(s, e, b)))
    abimes += l.filter((c) => !c).length
    return { l, base: enBase(e, blocs.map((b) => b.id), l) }
  }
  const notesDe = (l: (Contenu | null)[]) => l.flatMap((c) => (c?.genre === 'note' ? [c.note] : []))
    .sort((a, b) => b.modifieLe.localeCompare(a.modifieLe) || a.id.localeCompare(b.id))
  const enBase = (espace: Espace, ids: string[], l: (Contenu | null)[]): Base => ({
    espace, notes: notesDe(l), textes: textesDe(l), dossiers: l.flatMap((c, i) => (c?.genre === 'dossier' ? [{ id: ids[i], chemin: c.chemin }] : [])),
  })
  const { l: miens, base: perso } = await contenus(s.perso)
  const ref = miens.flatMap((c) => (c?.genre === 'commun' ? [c.commun] : [])).sort((a, b) => a.id.localeCompare(b.id))[0]
  const ia = miens.flatMap((c) => (c?.genre === 'ia' ? [c.ia] : []))[0] ?? null
  const discussions = miens.flatMap((c) => (c?.genre === 'conversation' ? [c.conversation] : [])).sort((a, b) => b.modifieLe.localeCompare(a.modifieLe))
  let commun: Donnees['commun'] = null
  if (ref) {
    let espace = s.communs.get(ref.id)
    if (!espace) s.communs.set(ref.id, (espace = espaceCommun(s.magasin.communs, ref)))
    commun = { ref, ...(await contenus(await espace)).base }
  }
  return { perso, commun, ia, discussions, enAttente, abimes }
}

function textesDe(l: (Contenu | null)[]): Map<string, string> {
  // Lu sur deux appareils, un document a deux fois chaque partie : une seule compte.
  const parties = new Map<string, string[]>()
  for (const c of l) if (c?.genre === 'texte') {
    const p = parties.get(c.fichier) ?? []
    p[c.partie] ??= c.texte
    parties.set(c.fichier, p)
  }
  return new Map([...parties].map(([id, p]) => [id, p.join('')]))
}

/** Une partie tient dans un bloc, même pleine d'accents. */
const PARTIE = 90_000

/** Range le texte lu dans un document, à côté des notes : il se synchronise et se cherche comme elles. */
export async function rangerTexte(s: Session, e: Espace, fichier: string, texte: string): Promise<void> {
  for (let i = 0; i * PARTIE < texte.length; i++) {
    await modifier(s, e, crypto.randomUUID(), () => ({ genre: 'texte', fichier, partie: i, texte: texte.slice(i * PARTIE, (i + 1) * PARTIE) }))
  }
}

export async function effacerTextes(s: Session, e: Espace, fichiers: string[]): Promise<void> {
  if (!fichiers.length) return
  for (const b of (await etat(s, e)).blocs) {
    const c = await lireBloc(s, e, b)
    if (c?.genre === 'texte' && fichiers.includes(c.fichier)) await effacer(s, e, b.id)
  }
}

export async function preparer(e: Espace, id: string, base: number, contenu: Contenu, apres?: Attente['apres']): Promise<Attente> {
  return { id, base, bloc: await chiffrer(e.cle, e.proprietaire, id, base + 1, contenu), jeton: crypto.randomUUID(), ...(apres && { apres }) }
}

/**
 * Change le contenu d'un bloc sur l'appareil, à partir de ce qu'il contient maintenant. `f` peut rendre null pour ne rien
 * faire. Si la synchronisation ou un autre onglet passe au même moment, on recommence avec la nouvelle valeur.
 */
export async function modifier(
  s: Session, e: Espace, id: string, f: (actuel: Contenu | null) => Contenu | null, apres?: Attente['apres'],
): Promise<void> {
  for (;;) {
    const [copies, attentes] = await Promise.all([s.local.blocs(e.nom), s.local.attentes(e.nom)])
    const attente = attentes.find((a) => a.id === id)
    const copie = copies.find((b) => b.id === id)
    const bloc = attente?.bloc ?? copie
    const nouveau = f(bloc ? await lireBloc(s, e, bloc) : null)
    if (!nouveau) return
    const a = await preparer(e, id, attente?.base ?? copie?.revision ?? 0, nouveau, apres ?? attente?.apres)
    if (await s.local.poser(e.nom, id, attente?.jeton ?? null, a)) {
      s.memo.set(a.bloc.donnees, nouveau)
      return
    }
  }
}

export const nouvelleNote = (auteur?: string): Note => {
  const t = new Date().toISOString()
  return { id: crypto.randomUUID(), version: '', titre: '', texte: '', etiquettes: [], creeLe: t, modifieLe: t, ...(auteur && { auteur }) }
}

/** Un seul réglage par personne : son bloc a toujours le même identifiant, tiré de la personne. */
export async function reglerIa(s: Session, ia: Ia | null): Promise<void> {
  const o = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nido-memoire/v1/ia/${s.utilisateur}`)))
  const h = [...o.subarray(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('')
  const id = h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
  await modifier(s, s.perso, id, () => (ia ? { genre: 'ia', ia } : { genre: 'vide' }))
}

/**
 * Range la conversation après un échange. `avant` : sa date quand on l'a ouverte. Si elle a continué (ou disparu) ailleurs
 * depuis, la nôtre est rangée à part. Rend la conversation telle qu'elle est rangée.
 */
export async function rangerDiscussion(s: Session, d: Discussion, avant: string | null): Promise<Discussion> {
  let rangee = d
  let ailleurs = false
  await modifier(s, s.perso, d.id, (actuel) => {
    ailleurs = actuel ? actuel.genre !== 'conversation' || actuel.conversation.modifieLe !== avant : false
    return ailleurs ? null : { genre: 'conversation', conversation: d }
  })
  if (ailleurs) {
    rangee = { ...d, id: crypto.randomUUID() }
    await modifier(s, s.perso, rangee.id, () => ({ genre: 'conversation', conversation: rangee }))
  }
  return rangee
}

const datee = (n: Note, garderDate: boolean): Note => ({ ...n, version: crypto.randomUUID(), ...(!garderDate && { modifieLe: new Date().toISOString() }) })

/**
 * Enregistre une note. Si elle a changé ailleurs depuis qu'on l'a ouverte (`note.version`), on ne l'écrase pas : la nôtre
 * devient une copie. Rend la note telle qu'elle est rangée.
 */
export async function enregistrer(s: Session, e: Espace, note: Note, garderDate = false): Promise<{ note: Note; copie: boolean }> {
  const rangee = datee(note, garderDate)
  let ailleurs = false
  await modifier(s, e, note.id, (actuel) => {
    ailleurs = actuel !== null && (actuel.genre !== 'note' || actuel.note.version !== note.version)
    return ailleurs ? null : { genre: 'note', note: rangee }
  })
  if (!ailleurs) return { note: rangee, copie: false }
  // La synchronisation a peut-être déjà fait cette copie pendant qu'on écrivait : on continue dedans.
  const { perso, commun } = await lire(s)
  const suite = (e.nom === PERSO ? perso : commun)?.notes.find((n) => n.version === note.version)
  if (suite) return { note: (await enregistrer(s, e, { ...note, id: suite.id, titre: suite.titre === titreCopie(note) ? suite.titre : note.titre })).note, copie: true }
  const copie = enCopie(rangee)
  await modifier(s, e, copie.id, () => ({ genre: 'note', note: copie }))
  return { note: copie, copie: true }
}

const titreCopie = (n: Note) => `${n.titre || 'Sans titre'} (copie)`
export const enCopie = (n: Note): Note => ({ ...n, id: crypto.randomUUID(), titre: titreCopie(n) })

/** Efface pour de bon. */
export const effacer = (s: Session, e: Espace, id: string, apres?: Attente['apres']) => modifier(s, e, id, () => ({ genre: 'vide' }), apres)

/** Efface une note pour de bon, avec ses documents. Les documents d'abord : serveur éteint, rien ne change. */
export async function effacerNote(s: Session, e: Espace, note: Note): Promise<void> {
  await effacerFichiers(s, e, note.fichiers ?? [], note.id)
  await effacer(s, e, note.id)
}

/** Copie une note dans une autre base ; `deplacer` efface l'original, une fois la copie arrivée sur le serveur. */
export async function envoyerVers(s: Session, de: Espace, vers: Espace, note: Note, deplacer: boolean): Promise<Note> {
  const n = { ...note, id: crypto.randomUUID(), version: crypto.randomUUID(), ...(note.fichiers && { fichiers: await copierFichiers(vers, note.fichiers) }) }
  if (note.fichiers) {
    const { perso, commun } = await lire(s)
    const { textes } = de.nom === PERSO ? perso : commun!
    for (const [i, f] of note.fichiers.entries()) await rangerTexte(s, vers, n.fichiers![i].id, textes.get(f.id) ?? '')
  }
  await modifier(s, vers, n.id, () => ({ genre: 'note', note: n }))
  if (deplacer) {
    await effacer(s, de, note.id, { espace: vers.nom, id: n.id })
    // Au pire, une copie chiffrée que plus rien ne désigne reste sur le serveur.
    await effacerFichiers(s, de, note.fichiers ?? [], note.id).catch(() => {})
  }
  return n
}

/** Oublie la clé d'une base commune, et la copie de ses notes sur cet appareil. */
export async function oublierCommun(s: Session, id: string): Promise<void> {
  for (const b of (await etat(s, s.perso)).blocs) {
    const c = await lireBloc(s, s.perso, b)
    if (c?.genre === 'commun' && c.commun.id === id) await effacer(s, s.perso, b.id)
  }
  await s.local.oublier(id)
  s.communs.delete(id)
}

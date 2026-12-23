/**
 * Aligne la copie de l'appareil et le serveur, dans les deux sens.
 *
 * Le serveur garde la version de référence, mais il peut être éteint (serveur de la maison) ou avoir perdu des notes
 * (panne, retour à une vieille sauvegarde). Comme aucun bloc n'est jamais supprimé et que les révisions ne font
 * qu'avancer, un bloc absent ou plus vieux sur le serveur est un bloc perdu : l'appareil le lui renvoie.
 *
 * Deux personnes ont changé la même note : on garde les deux, jamais une seule en silence.
 */
import { enCopie, lire, lireBloc, modifier, preparer, type Espace, type Session } from './depot'
import type { Attente } from './local'
import { Conflit, HorsLigne } from './magasin'
import type { Bloc, Contenu, Note } from './types'

/** Le serveur répond, mais n'a pas (ou plus) cette base. */
export class BasePerdue extends Error {
  readonly espace: string
  constructor(espace: string) {
    super(espace === 'perso' ? 'Le serveur ne retrouve pas ta base.' : 'Le serveur ne te compte pas parmi les membres de la base commune.')
    this.espace = espace
  }
}

export async function synchroniser(s: Session): Promise<void> {
  const faire = async () => {
    const coffre = await s.magasin.lireCoffre()
    if (!coffre) throw new BasePerdue('perso')
    await s.local.garderCoffre(coffre)
    await aligner(s, s.perso)
    const { commun } = await lire(s)
    if (commun) {
      if (!(await s.magasin.communs.personnes(commun.ref.id))) throw new BasePerdue(commun.ref.id)
      await aligner(s, commun.espace)
      // Un original déplacé vers la commune attendait que sa copie y soit.
      await envoyer(s, s.perso)
    }
  }
  // Un seul onglet à la fois : sinon deux onglets enverraient les mêmes écritures.
  if (typeof navigator !== 'undefined' && navigator.locks) await navigator.locks.request(`memoire-${s.utilisateur}`, faire)
  else await faire()
}

async function aligner(s: Session, e: Espace): Promise<void> {
  const index = await e.distant.lireIndex()
  const copies = new Map((await s.local.blocs(e.nom)).map((b) => [b.id, b]))
  for (const b of copies.values()) if ((index.get(b.id) ?? 0) < b.revision) await rendre(s, e, b, index.get(b.id) ?? 0)
  const aLire = [...index].filter(([id, revision]) => revision > (copies.get(id)?.revision ?? 0)).map(([id]) => id)
  await s.local.garder(e.nom, await e.distant.lireBlocs(aLire))
  await envoyer(s, e)
}

/** Le serveur a perdu ce bloc, ou n'en a qu'une vieille révision : on remet ce qu'on a au-dessus de `base`. */
async function rendre(s: Session, e: Espace, b: Bloc, base: number): Promise<void> {
  if (base > 0) {
    // Un autre appareil a pu passer avant nous, puis continuer d'écrire : sa version plus récente reste. Si on a une
    // écriture en attente, le serveur la refusera et elle deviendra une copie.
    const [distant] = await e.distant.lireBlocs([b.id])
    const [sien, mien] = [distant && (await lireBloc(s, e, distant)), await lireBloc(s, e, b)]
    if (sien?.genre === 'conversation' && mien?.genre === 'conversation' && sien.conversation.modifieLe >= mien.conversation.modifieLe) return s.local.garder(e.nom, [distant])
    if (sien?.genre === 'note' && mien?.genre === 'note' && (sien.note.version === mien.note.version || sien.note.modifieLe > mien.note.modifieLe)) return s.local.garder(e.nom, [distant])
  }
  for (;;) {
    const attente = (await s.local.attentes(e.nom)).find((a) => a.id === b.id)
    if (attente?.base === base) return
    const contenu = await lireBloc(s, e, attente?.bloc ?? b)
    if (!contenu) return
    if (await s.local.poser(e.nom, b.id, attente?.jeton ?? null, await preparer(e, b.id, base, contenu, attente?.apres))) return
  }
}

async function envoyer(s: Session, e: Espace): Promise<void> {
  let refus: unknown = null
  let copies = false
  for (const a of await s.local.attentes(e.nom)) {
    if (a.apres && (await s.local.attentes(a.apres.espace)).some((x) => x.id === a.apres!.id)) continue
    try {
      if (await envoyerUn(s, e, a)) copies = true
    } catch (err) {
      // Sans réponse, inutile d'insister. Un refus (base pleine…) ne doit pas bloquer les autres notes.
      if (err instanceof HorsLigne) throw err
      refus ??= err
    }
  }
  if (refus) throw refus
  if (copies) await envoyer(s, e)
}

/** Rend true si un désaccord a créé une copie, à envoyer à son tour. */
async function envoyerUn(s: Session, e: Espace, a: Attente): Promise<boolean> {
  try {
    await (a.base === 0 ? e.distant.ajouterBloc(a.bloc) : e.distant.remplacerBloc(a.bloc))
  } catch (err) {
    if (!(err instanceof Conflit)) throw err
    return departager(s, e, a)
  }
  await arrive(s, e, a, a.bloc)
  return false
}

/** Le serveur a `bloc` : l'attente `a` est finie. Si on a encore écrit entre-temps, la suite s'appuie dessus. */
async function arrive(s: Session, e: Espace, a: Attente, bloc: Bloc): Promise<void> {
  if (await s.local.poser(e.nom, a.id, a.jeton, null, bloc)) return
  await s.local.garder(e.nom, [bloc])
  for (;;) {
    const suivante = (await s.local.attentes(e.nom)).find((x) => x.id === a.id)
    if (!suivante || suivante.base >= bloc.revision) return
    const contenu = await lireBloc(s, e, suivante.bloc)
    if (!contenu) return
    if (await s.local.poser(e.nom, a.id, suivante.jeton, await preparer(e, a.id, bloc.revision, contenu, suivante.apres))) return
  }
}

const memeTexte = (a: Note, b: Note) =>
  a.titre === b.titre && a.texte === b.texte && a.lien === b.lien && a.etiquettes.join('\n') === b.etiquettes.join('\n')
  && (a.fichiers ?? []).map((f) => f.id).join() === (b.fichiers ?? []).map((f) => f.id).join()

/** Quelqu'un a écrit ce bloc avant nous. */
async function departager(s: Session, e: Espace, a: Attente): Promise<boolean> {
  const [distant] = await e.distant.lireBlocs([a.id])
  if (!distant) throw new Error('Le serveur a changé pendant la synchronisation. Elle reprendra toute seule.')
  const mien = await lireBloc(s, e, a.bloc)
  const sien: Contenu | null = await lireBloc(s, e, distant)
  // Notre écriture était passée, mais la réponse s'est perdue en route.
  if (mien && sien && JSON.stringify(mien) === JSON.stringify(sien)) {
    await arrive(s, e, a, distant)
    return false
  }
  // Même texte des deux côtés (épinglée ici, corbeille là) : le dernier geste gagne, rien ne se perd.
  if (mien?.genre === 'note' && sien?.genre === 'note' && memeTexte(mien.note, sien.note)) {
    const suite = await preparer(e, a.id, distant.revision, mien, a.apres)
    if (await s.local.poser(e.nom, a.id, a.jeton, suite, distant)) return envoyerUn(s, e, suite)
    return false
  }
  if (mien?.genre === 'ia') {
    // Un réglage, pas un texte : le dernier geste gagne.
    const suite = await preparer(e, a.id, distant.revision, mien)
    if (await s.local.poser(e.nom, a.id, a.jeton, suite, distant)) return envoyerUn(s, e, suite)
    return false
  }
  if (mien?.genre === 'note') {
    const copie = sien?.genre === 'vide' ? { ...mien.note, id: crypto.randomUUID() } : enCopie(mien.note)
    await modifier(s, e, copie.id, () => ({ genre: 'note', note: copie }))
  }
  if (mien?.genre === 'conversation') {
    const conversation = { ...mien.conversation, id: crypto.randomUUID() }
    await modifier(s, e, conversation.id, () => ({ genre: 'conversation', conversation }))
  }
  // Dans les autres cas on voulait l'effacer, et quelqu'un l'a modifiée depuis : sa version reste.
  await s.local.poser(e.nom, a.id, a.jeton, null, distant)
  return mien?.genre === 'note' || mien?.genre === 'conversation'
}

/** Remet la base sur un serveur qui ne l'a pas (disque changé, installation neuve), depuis la copie de cet appareil. */
export async function rendreLaBase(s: Session, espace: string): Promise<void> {
  if (espace === s.perso.nom) {
    const coffre = await s.local.lireCoffre()
    if (!coffre) throw new Error('Cet appareil n’a pas de copie à rendre.')
    await s.magasin.creerCoffre({ ...coffre, revision: 1 })
  } else {
    await s.magasin.communs.creer(espace).catch((e) => {
      if (e instanceof HorsLigne) throw e
      throw new Error('La base commune existe toujours sur le serveur. Demande une nouvelle invitation à l’autre personne.')
    })
  }
  try {
    await synchroniser(s)
  } catch (e) {
    // La base personnelle est revenue ; la commune manque aussi : on la rend dans la foulée.
    if (espace !== s.perso.nom || !(e instanceof BasePerdue) || e.espace === s.perso.nom) throw e
    await rendreLaBase(s, e.espace)
  }
}

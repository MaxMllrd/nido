/** Les banques connectées : l'autorisation de chacune est chiffrée dans le coffre, comme les opérations. */
import { chiffrer } from './coffre'
import { importer, lire, type Donnees, type Session } from './depot'
import { Conflit } from './magasin'
import { nettoyer } from './nettoyage'
import { ErreurRelais, type BanqueProposee, type OperationBanque, type Relais } from './relais'
import type { Lien, OperationLue } from './types'

/** Ce que la banque renvoie dans l'adresse quand on revient dans l'appli. */
export type Retour = { etat: string; code?: string }

const JOUR = 86_400_000
const PAGES_MAX = 300
/** On relit quelques jours déjà lus : une opération peut être comptabilisée en retard. Les doublons sont écartés. */
const MARGE = 10
/** Au-delà, la plupart des banques refusent une date de début : on demande tout ce qu'elles acceptent de donner. */
const RECENT = 89

const ilYA = (jours: number, de = Date.now()) => new Date(de - jours * JOUR).toISOString().slice(0, 10)

export const aSuivre = (d: Donnees, l: Lien) =>
  l.session ? l.comptes.filter((c) => c.uid && c.compte && d.comptes.some((x) => x.id === c.compte)) : []

/** Comptes pour lesquels il reste à dire où ranger les opérations. */
export const aChoisir = (d: Donnees, l: Lien) =>
  l.session ? l.comptes.filter((c) => c.uid && !c.ignore && !d.comptes.some((x) => x.id === c.compte)) : []

export const joursRestants = (l: Lien, maintenant = Date.now()) =>
  l.session && l.jusqua ? Math.floor((Date.parse(l.jusqua) - maintenant) / JOUR) : null

async function ajouterLien(s: Session, lien: Lien) {
  await s.magasin.ajouterBloc(await chiffrer(s.cle, s.utilisateur, crypto.randomUUID(), 1, { genre: 'lien', lien }))
}

/** Relit le lien puis l'écrit ; recommence si un autre appareil l'a changé entre-temps. */
export async function modifierLien(s: Session, id: string, f: (l: Lien) => Lien): Promise<void> {
  for (let essai = 0; ; essai++) {
    const range = (await lire(s)).liens.find((x) => x.contenu.lien.id === id)
    if (!range) return
    const { bloc, contenu } = range
    try {
      return await s.magasin.remplacerBloc(
        await chiffrer(s.cle, s.utilisateur, bloc.id, bloc.revision + 1, { genre: 'lien', lien: f(contenu.lien) }))
    } catch (e) {
      if (!(e instanceof Conflit) || essai >= 2) throw e
    }
  }
}

/** Prépare la connexion et rend l'adresse où valider auprès de la banque. */
export async function demander(s: Session, relais: Relais, banque: Pick<BanqueProposee, 'nom' | 'duree'>): Promise<string> {
  const etat = crypto.randomUUID()
  const url = await relais.autoriser(banque.nom, banque.duree, etat)
  const ancien = (await lire(s)).liens.find((x) => x.contenu.lien.banque === banque.nom)?.contenu.lien
  if (ancien) await modifierLien(s, ancien.id, (l) => ({ ...l, duree: banque.duree, etat }))
  else await ajouterLien(s, { id: crypto.randomUUID(), banque: banque.nom, duree: banque.duree, etat, masquer: false, comptes: [] })
  return url
}

/** Au retour de la banque : échange le code contre l'autorisation, et la range dans le coffre. */
export async function conclure(s: Session, relais: Relais, r: Retour): Promise<string> {
  const lien = (await lire(s)).liens.find((x) => x.contenu.lien.etat === r.etat)?.contenu.lien
  if (!lien) throw new Error("Ce retour de banque ne correspond à aucune demande de ton coffre. Recommence la connexion.")
  if (!r.code) throw new Error('La banque n’a pas donné son accord, ou tu as annulé. Rien n’a changé.')
  const { session, jusqua, comptes } = await relais.ouvrir(r.code)
  if (!comptes.some((c) => c.uid)) {
    await relais.fermer(session).catch(() => {})
    throw new Error("La banque n'a donné accès à aucun compte. Sur le site d'Enable Banking, relie d'abord ce compte à ton application, puis recommence.")
  }
  await modifierLien(s, lien.id, (l) => ({
    ...l, etat: undefined, session, jusqua,
    // Les identifiants changent à chaque autorisation, pas l'empreinte : on retrouve les choix déjà faits.
    comptes: comptes.map((c) => {
      const avant = l.comptes.find((x) => x.cle === c.cle)
      return { ...c, compte: avant?.compte, ignore: avant?.ignore, dernier: avant?.dernier }
    }),
  }))
  return lien.banque
}

/** Ferme l'autorisation auprès de la banque, puis l'oublie. Les opérations déjà rangées restent. */
export async function deconnecter(s: Session, relais: Relais, id: string): Promise<void> {
  const range = (await lire(s)).liens.find((x) => x.contenu.lien.id === id)
  if (!range) return
  const { session } = range.contenu.lien
  if (session) {
    await relais.fermer(session).catch((e) => {
      if (!(e instanceof ErreurRelais && e.code === 'expire')) throw e
    })
  }
  await s.magasin.supprimerBlocs([range.bloc.id])
}

export type Bilan = { ajoutees: number; ignorees: number; erreurs: string[] }

/** Va chercher les nouvelles opérations de chaque compte suivi. Une banque en panne n'empêche pas les autres. */
export async function actualiser(s: Session, relais: Relais, seulement?: string): Promise<Bilan> {
  const bilan: Bilan = { ajoutees: 0, ignorees: 0, erreurs: [] }
  const d = await lire(s)
  for (const { contenu: { lien } } of d.liens) {
    if (seulement && lien.id !== seulement) continue
    for (const c of aSuivre(d, lien)) {
      try {
        const debut = ilYA(0)
        const depuis = c.dernier && c.dernier >= ilYA(RECENT - MARGE) ? ilYA(MARGE, Date.parse(c.dernier)) : undefined
        const { operations, ignorees } = await toutLire(relais, c.uid!, depuis)
        bilan.ajoutees += await importer(s, c.compte!, operations.map((o) => ({ ...(lien.masquer ? sansTiers(o) : nettoyer(o, false)), banque: true as const })))
        bilan.ignorees += ignorees
        await modifierLien(s, lien.id, (l) => ({ ...l, comptes: l.comptes.map((x) => (x.cle === c.cle ? { ...x, dernier: debut } : x)) }))
      } catch (e) {
        bilan.erreurs.push(`${lien.banque} : ${(e as Error).message}`)
        if (e instanceof ErreurRelais && e.code === 'expire') {
          await modifierLien(s, lien.id, (l) => (l.session === lien.session ? { ...l, session: undefined, jusqua: undefined } : l))
          break
        }
      }
    }
  }
  bilan.erreurs = [...new Set(bilan.erreurs)]
  return bilan
}

/** Masque aussi les virements que la banque ne nomme pas ainsi, reconnus au compte de l'autre personne. */
function sansTiers({ virement, ...o }: OperationBanque): OperationLue {
  return nettoyer(virement ? { ...o, detail: `VIREMENT ${o.detail ?? ''}` } : o, true)
}

async function toutLire(relais: Relais, compte: string, depuis?: string) {
  const operations = []
  let ignorees = 0
  let suite: string | undefined
  try {
    for (let i = 0; i < PAGES_MAX; i++) {
      const p = await relais.operations(compte, depuis, suite)
      operations.push(...p.operations)
      ignorees += p.ignorees
      if (!p.suite) return { operations, ignorees }
      suite = p.suite // une page vide peut avoir une suite
    }
  } catch (e) {
    if (depuis && e instanceof ErreurRelais && e.code === 'periode') return toutLire(relais, compte)
    throw e
  }
  throw new Error("L'historique est trop long pour être lu en une fois.")
}

/**
 * La base commune. Elle a sa propre clé, que chaque membre garde dans sa base personnelle : chacun l'ouvre donc avec son
 * Face ID. La clé passe de l'un à l'autre par un code d'invitation, donné de la main à la main. Ce code
 * enferme la clé, et une preuve qui en est tirée fait entrer la personne : le serveur ne voit ni le code, ni la clé.
 */
import { chiffrer, cleDeBlocs, deB64, fermer, hasard, normaliserCode, nouveauCode, ouvrir, secretDuCode, versB64 } from './coffre'
import { lire, oublierCommun, type Espace, type Session } from './depot'
import type { Communs } from './magasin'
import { BasePerdue, synchroniser } from './synchro'
import type { Commun } from './types'

const texte = new TextEncoder()
/** Remplace l'identifiant de la personne dans ce qui lie chaque texte chiffré à sa base. */
const proprietaire = (id: string) => `commun:${id}`

async function preuveDuCode(codeNormalise: string): Promise<string> {
  const base = await crypto.subtle.importKey('raw', secretDuCode(codeNormalise), 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: texte.encode('nido-memoire/v1/preuve-invitation') }, base, 256)
  return versB64(new Uint8Array(bits))
}

/** L'espace d'une base commune, à partir de la clé rangée dans la base personnelle. */
export async function espaceCommun(communs: Communs, c: Commun): Promise<Espace> {
  return { nom: c.id, proprietaire: proprietaire(c.id), cle: await cleDeBlocs(deB64(c.cle)), distant: communs.ouvrir(c.id) }
}

/** Range la clé dans la base personnelle, puis fait `suite` ; si elle échoue, la clé est retirée. */
async function garderPuis(s: Session, commun: Commun, suite: () => Promise<void>) {
  const { perso } = s
  const id = crypto.randomUUID()
  await perso.distant.ajouterBloc(await chiffrer(perso.cle, perso.proprietaire, id, 1, { genre: 'commun', commun }))
  try {
    await suite()
  } catch (e) {
    await perso.distant.remplacerBloc(await chiffrer(perso.cle, perso.proprietaire, id, 2, { genre: 'vide' })).catch(() => {})
    throw e
  }
  await synchroniser(s)
}

/** Ces gestes changent qui a accès à quoi : ils se font en ligne, sur des données à jour. Rend la base déjà connue. */
const aJour = async (s: Session): Promise<Commun | null> => {
  // Avoir la clé d'une base commune dont on n'est pas membre est normal ici : on vient justement y (re)entrer.
  await synchroniser(s).catch((e) => { if (!(e instanceof BasePerdue) || e.espace === s.perso.nom) throw e })
  return (await lire(s)).commun?.ref ?? null
}
const DEJA = 'Tu as déjà une base commune.'

export async function creerCommun(s: Session): Promise<void> {
  if (await aJour(s)) throw new Error(DEJA)
  const commun = { id: crypto.randomUUID(), cle: versB64(hasard(32)) }
  await garderPuis(s, commun, () => s.magasin.communs.creer(commun.id))
}

/** Rend le code à donner à l'autre personne. Une nouvelle invitation remplace la précédente. */
export async function inviter(communs: Communs, c: Commun): Promise<{ code: string; expire: string }> {
  const code = nouveauCode()
  const normalise = normaliserCode(code)!
  const enveloppe = await fermer(deB64(c.cle), secretDuCode(normalise), proprietaire(c.id), { genre: 'invitation', nom: '' })
  const condense = new Uint8Array(await crypto.subtle.digest('SHA-256', texte.encode(await preuveDuCode(normalise))))
  const empreinte = [...condense].map((o) => o.toString(16).padStart(2, '0')).join('')
  return { code, expire: await communs.inviter(c.id, empreinte, enveloppe) }
}

export async function rejoindre(s: Session, saisie: string): Promise<void> {
  const { communs } = s.magasin
  const code = normaliserCode(saisie)
  if (!code) throw new Error('Il manque des caractères : le code en compte 32.')
  const connue = await aJour(s)
  const preuve = await preuveDuCode(code)
  const invitation = await communs.invitation(preuve)
  if (!invitation) throw new Error('Ce code est inconnu, déjà utilisé ou expiré. Demande une nouvelle invitation.')
  const { commun: id, enveloppe } = invitation
  if (connue) {
    if (connue.id !== id) throw new Error(DEJA)
    // Après un déménagement : on a déjà la clé, il ne manque que d'être compté parmi les membres.
    await communs.rejoindre(preuve)
    return synchroniser(s)
  }
  const cle = await ouvrir(enveloppe, secretDuCode(code), proprietaire(id)).catch(() => {
    throw new Error('Cette invitation a été modifiée. Ne l’utilise pas et demandes-en une nouvelle.')
  })
  await garderPuis(s, { id, cle: versB64(cle) }, () => communs.rejoindre(preuve))
}

/** Sort de la base commune. Elle reste à l'autre personne ; s'il n'y a plus personne, le serveur l'efface. */
export async function quitter(s: Session, id: string): Promise<void> {
  await s.magasin.communs.quitter(id)
  await oublierCommun(s, id)
  await synchroniser(s)
}

/**
 * Parler de ses notes avec son IA. L'appareil choisit les notes utiles et n'envoie que celles-là, en clair, à l'OpenCode de
 * la personne (serveur de la maison), qui les passe à l'IA qu'elle a choisie. OpenCode n'a ni la clé, ni le reste.
 */
import { extraitsDe } from './recherche'
import type { Discussion, Echange, Ia, Note, NoteJointe } from './types'

const MAX_NOTES = 8
const MAX_TEXTE = 6000

/** Les notes les plus proches de la question, la meilleure d'abord. */
export const notesPour = (notes: Note[], question: string): Note[] => extraitsDe(notes, question).slice(0, MAX_NOTES)

/** `numero` : celui de la première note jointe. Il continue d'une question à l'autre, pour que [3] reste la même note. */
export function message(question: string, notes: Note[], numero: number): string {
  if (!notes.length) return question
  const liste = notes.map((n, i) => {
    const infos = [n.lien && `lien : ${n.lien}`, n.etiquettes.length && `étiquettes : ${n.etiquettes.join(', ')}`, `modifiée le ${n.modifieLe.slice(0, 10)}`].filter(Boolean).join(' ; ')
    return `[${numero + i}] ${n.titre || 'Sans titre'} (${infos})\n${n.texte.slice(0, MAX_TEXTE)}${n.texte.length > MAX_TEXTE ? '\n(note coupée)' : ''}`
  })
  return `Mes notes :\n\n${liste.join('\n\n---\n\n')}\n\n=====\n\nMa question : ${question}`
}

/** Les notes citées dans une réponse par leur numéro : « [2] » ou « [1, 3] ». */
export function citees<T>(reponse: string, envoyees: T[]): { numero: number; note: T }[] {
  const numeros = new Set([...reponse.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map(Number)))
  return [...numeros].sort((a, b) => a - b).flatMap((numero) => (envoyees[numero - 1] ? [{ numero, note: envoyees[numero - 1] }] : []))
}

/** Toutes les notes d'une conversation, dans l'ordre de leur numéro. */
export const jointes = (echanges: Echange[]): NoteJointe[] => echanges.flatMap((e) => e.notes)

/**
 * La conversation jusqu'ici, pour un modèle qui ne l'a pas suivie (autre modèle, autre appareil, tour redémarrée). Trop
 * longue, elle perd son début : les derniers échanges comptent le plus.
 */
export function reprise(echanges: Echange[], texteDe: (n: NoteJointe) => Note | undefined, limite: number): string {
  let numero = jointes(echanges).length + 1
  let place = limite
  const gardes: string[] = []
  for (const e of [...echanges].reverse()) {
    numero -= e.notes.length
    const notes = e.notes.map((n): Note => texteDe(n) ?? { ...n, texte: '(note effacée depuis)', etiquettes: [], creeLe: '', modifieLe: '' })
    const bout = `${message(e.question, notes, numero)}\n\nTa réponse : ${e.reponse}`
    if ((place -= bout.length) < 0) break
    gardes.unshift(bout)
  }
  if (!gardes.length) return ''
  const coupee = gardes.length < echanges.length ? ' (le début est coupé)' : ''
  return `Nous avons déjà parlé. Voici notre conversation${coupee}, continue-la :\n\n${gardes.join('\n\n=====\n\n')}\n\n=====\n\nMa nouvelle demande :\n\n`
}

type Jetons = { input?: number; output?: number; reasoning?: number; cache?: { read?: number; write?: number } }
type RetourMessage = {
  parts?: { type: string; text?: string }[]
  info?: { tokens?: Jetons; error?: { name?: string; data?: { message?: string; statusCode?: number } } }
}

export type Modele = { id: string; nom: string; contexte: number; gratuit: boolean }
/** `defauts` : un modèle par fournisseur dont la personne a donné la clé ; le premier sert d'habitude. */
export type Offre = { defauts: string[]; modeles: Modele[] }

/** Les modèles à essayer, dans l'ordre : celui de la personne, puis celui qui prend la suite. */
export function ordre(ia: Ia, offre: Offre | null): (string | undefined)[] {
  const premier = ia.modele ?? offre?.defauts[0]
  const suite = ia.secours !== undefined ? [ia.secours] : (offre?.defauts ?? []).filter((m) => m.split('/')[0] !== premier?.split('/')[0])
  return [premier, ...suite.filter((m) => m && m !== premier)]
}

class Perdue extends Error {
  constructor() { super('OpenCode ne retrouve pas la conversation. Réessaie.') }
}

async function appeler<T>(utilisateur: string, motDePasse: string, methode: string, chemin: string, corps?: unknown, signal?: AbortSignal): Promise<T> {
  const limite = AbortSignal.timeout(chemin.endsWith('/message') ? 180_000 : 20_000)
  const r = await fetch(`/ia/${utilisateur}${chemin}`, {
    method: methode,
    headers: { authorization: `Basic ${btoa(`opencode:${motDePasse}`)}`, ...(corps ? { 'content-type': 'application/json' } : {}) },
    ...(corps ? { body: JSON.stringify(corps) } : {}),
    signal: signal ? AbortSignal.any([signal, limite]) : limite,
  }).catch((e: unknown) => {
    if (signal?.aborted) throw e
    throw new Error('Ton IA ne répond pas. La tour est peut-être éteinte.')
  })
  if (r.status === 401) throw new Error('Mot de passe refusé par ton IA. Relie-la de nouveau dans les réglages.')
  if (r.status === 404) throw new Perdue()
  if (r.status >= 502 && r.status <= 504) throw new Error('Ton OpenCode est arrêté. Sur la tour : sudo ./memoire.sh ia, puis ton identifiant et « marche ».')
  if (!r.ok) throw new Error(`Ton IA a refusé la demande (erreur ${r.status}).`)
  return (await r.json()) as T
}

export async function verifierIa(utilisateur: string, motDePasse: string): Promise<void> {
  if (!/^[\x21-\x7e]+$/.test(motDePasse)) throw new Error('Ce mot de passe contient un caractère inattendu.')
  await appeler(utilisateur, motDePasse, 'GET', '/global/health')
}

export const lireModeles = (utilisateur: string, ia: Ia): Promise<Offre> => appeler(utilisateur, ia.motDePasse, 'GET', '/modeles')

/** Le code que le portier (serveur/ia/portier.mjs) donne à « quota épuisé » et « service surchargé ». */
const EPUISE = 402
const PAUSE = 10 * 60_000
/** Modèles épuisés, et jusqu'à quand on ne les redemande pas. */
const enPause = new Map<string, number>()

export type Demande = {
  question: string; notes: Note[]; nom: string; modeles: (string | undefined)[]; offre: Offre | null
  /** Le texte actuel d'une note déjà envoyée, pour reprendre une conversation. */
  texteDe: (n: NoteJointe) => Note | undefined
}

/**
 * Le fil avec son OpenCode. L'appareil garde la conversation ; OpenCode n'en a qu'une copie de travail, refaite quand elle
 * manque, quand elle déborde, ou quand un autre modèle prend la suite. `fermer` l'efface de la tour.
 */
export class Conversation {
  private id: string | null = null
  private tokens = 0
  private readonly utilisateur: string
  private readonly motDePasse: string
  private readonly arret = new AbortController()

  constructor(utilisateur: string, motDePasse: string) {
    this.utilisateur = utilisateur
    this.motDePasse = motDePasse
  }

  async demander(d: Discussion, q: Demande): Promise<{ echange: Echange; tokens: number }> {
    const connues = jointes(d.echanges)
    const neuves = q.notes.filter((n) => !connues.some((e) => e.id === n.id && e.version === n.version))
    const libres = q.modeles.filter((m) => (enPause.get(m ?? '') ?? 0) < Date.now())
    // Tous en pause : on retente quand même, le quota est peut-être revenu.
    const aEssayer = libres.length ? libres : q.modeles
    for (const modele of aEssayer) {
      const contexte = q.offre?.modeles.find((m) => m.id === modele)?.contexte ?? 0
      if (contexte && this.tokens > contexte * 0.8) this.oublier()
      const r = await this.envoyer(d, q, neuves, modele, contexte)
      if (r === EPUISE) {
        enPause.set(modele ?? '', Date.now() + PAUSE)
        this.oublier()
        continue
      }
      this.tokens = r.tokens
      return {
        tokens: r.tokens,
        echange: {
          question: q.question, reponse: r.texte, notes: neuves.map(({ id, version, titre }) => ({ id, version, titre })),
          ...(modele && { modele }), ...(modele !== q.modeles[0] && { relais: true as const }),
        },
      }
    }
    throw new Error(q.modeles.length > 1
      ? 'Le quota de tes modèles est épuisé, ou ils sont surchargés. Réessaie plus tard.'
      : 'Le quota de ce modèle est épuisé, ou il est surchargé. Réessaie plus tard, ou choisis-en un autre.')
  }

  private async envoyer(d: Discussion, q: Demande, neuves: Note[], modele: string | undefined, contexte: number, encore = true): Promise<{ texte: string; tokens: number } | typeof EPUISE> {
    const { signal } = this.arret
    const texte = message(q.question, neuves, jointes(d.echanges).length + 1)
    let debut = ''
    if (!this.id) {
      const { id } = await appeler<{ id: string }>(this.utilisateur, this.motDePasse, 'POST', '/session', { title: 'Question' })
      this.id = id
      // Fermée pendant sa création : `fermer` ne savait pas encore quoi effacer.
      if (signal.aborted) { this.oublier(); signal.throwIfAborted() }
      // Un peu plus de trois caractères par token : la reprise prend moins de la moitié de la place.
      debut = reprise(d.echanges, q.texteDe, contexte ? Math.min(contexte * 1.5, 600_000) : 100_000)
    }
    const [providerID, ...reste] = (modele ?? '').split('/')
    let r: RetourMessage
    try {
      r = await appeler<RetourMessage>(this.utilisateur, this.motDePasse, 'POST', `/session/${this.id}/message`, {
        agent: 'memoire', system: `Tu t’appelles ${q.nom}.`, parts: [{ type: 'text', text: debut + texte }],
        ...(modele && { model: { providerID, modelID: reste.join('/') } }),
      }, signal)
    } catch (e) {
      if (signal.aborted) throw e
      if (!(e instanceof Perdue)) { this.oublier(); throw e }
      // OpenCode a redémarré : on lui raconte la conversation, une seule fois.
      this.id = null
      if (!encore) throw e
      return this.envoyer(d, q, neuves, modele, contexte, false)
    }
    const erreur = r.info?.error
    const reponse = (r.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n').trim()
    if (erreur || !reponse) {
      if (erreur?.data?.statusCode === EPUISE) return EPUISE
      // La question ratée resterait dans la copie d'OpenCode : on repartira d'une copie propre.
      this.oublier()
      throw new Error(erreur ? `L’IA a répondu par une erreur : ${erreur.data?.message ?? erreur.name ?? 'inconnue'}` : 'L’IA n’a rien répondu. Réessaie.')
    }
    const t = r.info?.tokens
    return { texte: reponse, tokens: (t?.input ?? 0) + (t?.output ?? 0) + (t?.reasoning ?? 0) + (t?.cache?.read ?? 0) + (t?.cache?.write ?? 0) }
  }

  private oublier(): void {
    if (this.id) void appeler(this.utilisateur, this.motDePasse, 'DELETE', `/session/${this.id}`).catch(() => {})
    this.id = null
    this.tokens = 0
  }

  /** Arrête la réponse en cours et efface la copie de la tour. */
  fermer(): void {
    this.arret.abort()
    this.oublier()
  }
}

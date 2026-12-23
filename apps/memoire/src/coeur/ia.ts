/**
 * Parler de ses notes avec son IA. L'appareil choisit les notes utiles et n'envoie que celles-là, en clair, à l'OpenCode de
 * la personne (serveur de la maison), qui les passe à l'IA qu'elle a choisie. OpenCode n'a ni la clé, ni le reste.
 */
import { extraitsDe } from './recherche'
import type { Ia, Note } from './types'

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
export function citees(reponse: string, envoyees: Note[]): { numero: number; note: Note }[] {
  const numeros = new Set([...reponse.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map(Number)))
  return [...numeros].sort((a, b) => a - b).flatMap((numero) => (envoyees[numero - 1] ? [{ numero, note: envoyees[numero - 1] }] : []))
}

type Jetons = { input?: number; output?: number; reasoning?: number; cache?: { read?: number; write?: number } }
type RetourMessage = {
  parts?: { type: string; text?: string }[]
  info?: { tokens?: Jetons; error?: { name?: string; data?: { message?: string } } }
}

export type Modele = { id: string; nom: string; contexte: number; gratuit: boolean }
/** `tokens` : place prise dans la mémoire du modèle par toute la conversation, réponse comprise. */
export type Reponse = { texte: string; tokens: number }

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
  if (r.status === 404) throw new Error('Cette conversation n’existe plus sur la tour. Commences-en une nouvelle.')
  if (r.status >= 502 && r.status <= 504) throw new Error('Ton OpenCode est arrêté. Sur la tour : ./memoire.sh ia, puis ton identifiant et « marche ».')
  if (!r.ok) throw new Error(`Ton IA a refusé la demande (erreur ${r.status}).`)
  return (await r.json()) as T
}

export async function verifierIa(utilisateur: string, motDePasse: string): Promise<void> {
  if (!/^[\x21-\x7e]+$/.test(motDePasse)) throw new Error('Ce mot de passe contient un caractère inattendu.')
  await appeler(utilisateur, motDePasse, 'GET', '/global/health')
}

export const lireModeles = (utilisateur: string, ia: Ia): Promise<{ defaut: string; modeles: Modele[] }> =>
  appeler(utilisateur, ia.motDePasse, 'GET', '/modeles')

/** Une conversation avec son OpenCode, qui en garde le fil jusqu'à `fermer`. */
export class Conversation {
  /** Notes déjà envoyées, dans l'ordre de leur numéro. */
  readonly envoyees: Note[] = []
  private id: string | null = null
  private readonly utilisateur: string
  private readonly motDePasse: string
  private readonly arret = new AbortController()

  constructor(utilisateur: string, motDePasse: string) {
    this.utilisateur = utilisateur
    this.motDePasse = motDePasse
  }

  async demander(question: string, notes: Note[], nom: string, modele?: string): Promise<Reponse> {
    const { signal } = this.arret
    if (!this.id) {
      const { id } = await appeler<{ id: string }>(this.utilisateur, this.motDePasse, 'POST', '/session', { title: 'Question' })
      this.id = id
      // Fermée pendant sa création : `fermer` ne savait pas encore quoi effacer.
      if (signal.aborted) { this.fermer(); signal.throwIfAborted() }
    }
    const neuves = notes.filter((n) => !this.envoyees.some((e) => e.id === n.id && e.version === n.version))
    const texte = message(question, neuves, this.envoyees.length + 1)
    // Numérotées avant l'envoi : même si la réponse se perd, OpenCode a gardé la question et ses notes.
    this.envoyees.push(...neuves)
    const [providerID, ...reste] = (modele ?? '').split('/')
    const r = await appeler<RetourMessage>(this.utilisateur, this.motDePasse, 'POST', `/session/${this.id}/message`, {
      agent: 'memoire', system: `Tu t’appelles ${nom}.`, parts: [{ type: 'text', text: texte }],
      ...(modele && { model: { providerID, modelID: reste.join('/') } }),
    }, signal)
    if (r.info?.error) throw new Error(`L’IA a répondu par une erreur : ${r.info.error.data?.message ?? r.info.error.name ?? 'inconnue'}`)
    const reponse = (r.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n').trim()
    if (!reponse) throw new Error('L’IA n’a rien répondu. Réessaie.')
    const t = r.info?.tokens
    return { texte: reponse, tokens: (t?.input ?? 0) + (t?.output ?? 0) + (t?.reasoning ?? 0) + (t?.cache?.read ?? 0) + (t?.cache?.write ?? 0) }
  }

  /** Arrête la réponse en cours et efface la conversation sur la tour. */
  fermer(): void {
    this.arret.abort()
    if (this.id) void appeler(this.utilisateur, this.motDePasse, 'DELETE', `/session/${this.id}`).catch(() => {})
  }
}

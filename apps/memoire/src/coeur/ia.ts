/**
 * Poser une question à ses notes. L'appareil choisit les notes utiles et n'envoie que celles-là, en clair, à l'OpenCode de
 * la personne (serveur de la maison), qui les passe à l'IA qu'elle a choisie. OpenCode n'a ni la clé, ni le reste.
 */
import { extraitsDe } from './recherche'
import type { Note } from './types'

const MAX_NOTES = 8
const MAX_TEXTE = 6000

/** Les notes les plus proches de la question, la meilleure d'abord. */
export const notesPour = (notes: Note[], question: string): Note[] => extraitsDe(notes, question).slice(0, MAX_NOTES)

export function message(question: string, notes: Note[]): string {
  const liste = notes.map((n, i) => {
    const infos = [n.lien && `lien : ${n.lien}`, n.etiquettes.length && `étiquettes : ${n.etiquettes.join(', ')}`, `modifiée le ${n.modifieLe.slice(0, 10)}`].filter(Boolean).join(' ; ')
    return `[${i + 1}] ${n.titre || 'Sans titre'} (${infos})\n${n.texte.slice(0, MAX_TEXTE)}${n.texte.length > MAX_TEXTE ? '\n(note coupée)' : ''}`
  })
  return `Mes notes :\n\n${liste.join('\n\n---\n\n')}\n\n=====\n\nMa question : ${question}`
}

type Partie = { type: string; text?: string }
type Retour = { id?: string; parts?: Partie[]; info?: { error?: { name?: string; data?: { message?: string } } } }

async function appeler(utilisateur: string, motDePasse: string, methode: string, chemin: string, corps?: unknown, signal?: AbortSignal): Promise<Retour> {
  const limite = AbortSignal.timeout(corps && chemin.endsWith('/message') ? 180_000 : 15_000)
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
  if (r.status >= 502 && r.status <= 504) throw new Error('Ton OpenCode est arrêté. Sur la tour : ./memoire.sh ia, puis ton identifiant et « marche ».')
  if (!r.ok) throw new Error(`Ton IA a refusé la demande (erreur ${r.status}).`)
  return (await r.json()) as Retour
}

export async function verifierIa(utilisateur: string, motDePasse: string): Promise<void> {
  if (!/^[\x21-\x7e]+$/.test(motDePasse)) throw new Error('Ce mot de passe contient un caractère inattendu.')
  await appeler(utilisateur, motDePasse, 'GET', '/global/health')
}

/** Pose la question dans une conversation neuve, effacée aussitôt la réponse reçue. */
export async function demander(utilisateur: string, motDePasse: string, question: string, notes: Note[], signal?: AbortSignal): Promise<string> {
  const { id } = await appeler(utilisateur, motDePasse, 'POST', '/session', { title: 'Question' }, signal)
  try {
    const r = await appeler(utilisateur, motDePasse, 'POST', `/session/${id}/message`, { agent: 'memoire', parts: [{ type: 'text', text: message(question, notes) }] }, signal)
    if (r.info?.error) throw new Error(`L’IA a répondu par une erreur : ${r.info.error.data?.message ?? r.info.error.name ?? 'inconnue'}`)
    const texte = (r.parts ?? []).filter((p) => p.type === 'text').map((p) => p.text ?? '').join('\n').trim()
    if (!texte) throw new Error('L’IA n’a rien répondu. Réessaie.')
    return texte
  } finally {
    await appeler(utilisateur, motDePasse, 'DELETE', `/session/${id}`).catch(() => {})
  }
}

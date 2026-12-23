/** Pose une question à la fonction serveur et suit la réponse, mot après mot. */
import { supabase } from './supabase'

export type Nouvelle =
  | { quoi: 'conversation'; id: string }
  | { quoi: 'reveil' }
  | { quoi: 'agent'; agent: string; session: string }
  | { quoi: 'texte'; texte: string }
  | { quoi: 'passage'; agent: string; raison: string }
  | { quoi: 'fini' }
  | { quoi: 'erreur'; message: string }

const ADRESSE = '/ia/api/parler'

/** Le téléphone s'est verrouillé, ou le réseau a coupé : la réponse continue côté serveur. */
export class Coupure extends Error {}

async function appeler(methode: 'POST' | 'DELETE', corps: unknown): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  if (!data.session) throw new Error('Reconnecte-toi à Nido.')
  const r = await fetch(ADRESSE, {
    method: methode, headers: { authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify(corps),
  }).catch(() => { throw new Error('Pas de réseau. Ton message n’est pas parti.') })
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { message?: string } | null)?.message ?? 'Nido IA ne répond pas. Réessaie dans un instant.')
  return r
}

/** Découpe un flux « data: …\n\n » reçu par morceaux. */
export async function* lireFlux(corps: ReadableStream<Uint8Array>): AsyncGenerator<Nouvelle> {
  const lecteur = corps.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader()
  let reste = ''
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) return
    const blocs = (reste + value).split('\n\n')
    reste = blocs.pop()!
    for (const b of blocs) if (b.startsWith('data: ')) yield JSON.parse(b.slice(6)) as Nouvelle
  }
}

export async function poser(conversation: string | null, texte: string | null, dire: (n: Nouvelle) => void): Promise<void> {
  const r = await appeler('POST', { conversation, texte })
  let fini = false
  try {
    for await (const n of lireFlux(r.body!)) {
      fini = n.quoi === 'fini' || n.quoi === 'erreur'
      dire(n)
    }
  } catch { /* coupé en route */ }
  if (!fini) throw new Coupure()
}

export const arreter = async (session: string): Promise<void> => { await appeler('DELETE', { session }) }

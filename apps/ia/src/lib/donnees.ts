/** Ce que la base garde : conversations, messages, ordre des agents. */
import { supabase } from './supabase'

export type Conversation = { id: string; titre: string; modifiee_le: string }
export type Passage = { agent: string; raison: string }
export type Message = { id: number; auteur: 'moi' | 'ia'; texte: string; agent: string | null; passages: Passage[]; cree_le: string }
export type Choix = { id: string; actif: boolean }

export const SUJET_CONVERSATIONS = 'ia-conversations'
export const SUJET_AGENTS = 'ia-agents'
export const sujetMessages = (id: string) => `ia-messages:${id}`

function oui<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error
  return data as T
}

export const lireConversations = async (): Promise<Conversation[]> =>
  oui(await supabase.from('ia_conversations').select('id,titre,modifiee_le').order('modifiee_le', { ascending: false }).limit(200))

export const lireMessages = async (id: string): Promise<Message[]> =>
  oui<Message[]>(await supabase.from('ia_messages').select('id,auteur,texte,agent,passages,cree_le').eq('conversation_id', id).order('id', { ascending: false }).limit(200)).reverse()

export async function effacerConversation(id: string): Promise<void> {
  const { error } = await supabase.from('ia_conversations').delete().eq('id', id)
  if (error) throw error
}

export async function lireAgents(): Promise<{ choix: Choix[]; cles: string[] }> {
  const [reglages, cles] = await Promise.all([
    supabase.from('ia_reglages').select('agents').maybeSingle(),
    supabase.from('portail_api_keys').select('fournisseur'),
  ])
  if (reglages.error) throw reglages.error
  return { choix: (reglages.data?.agents as Choix[] | undefined) ?? [], cles: oui<{ fournisseur: string }[]>(cles).map((c) => c.fournisseur) }
}

export async function garderAgents(uid: string, agents: Choix[]): Promise<void> {
  const { error } = await supabase.from('ia_reglages').upsert({ user_id: uid, agents })
  if (error) throw error
}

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

/* ---------- La réponse en cours, écrite par la tour ---------- */

export type Reponse = { statut: 'attente' | 'ecrit' | 'echec'; texte: string; agent: string | null; passages: Passage[]; arret: boolean }
export const sujetReponse = (id: string) => `ia-reponse:${id}`

export const lireReponse = async (id: string): Promise<Reponse | null> => {
  const { data, error } = await supabase.from('ia_reponses').select('statut,texte,agent,passages,arret').eq('conversation_id', id).maybeSingle()
  if (error) throw error
  return data
}
export const tourAllumee = async (): Promise<boolean> => oui(await supabase.rpc('ia_tour_allumee')) as boolean

/** Les refus de la base, dits à la personne. */
const REFUS: Record<string, string> = {
  bloquee: 'Tu n’as pas accès à Nido IA.',
  introuvable: 'Cette conversation n’existe plus.',
  rien: 'Cette question a déjà sa réponse.',
  longueur: 'Ton message est vide ou trop long.',
  limite: 'Tu as posé 200 questions aujourd’hui, c’est la limite. À demain !',
  occupe: 'Attends la fin de ce qui est en cours.',
  plein: 'Il y a déjà 12 chantiers ouverts. Jettes-en un d’abord.',
}
async function geste<T>(fonction: string, corps: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fonction, corps)
  if (error) throw new Error(REFUS[error.hint ?? ''] ?? (error.code ? 'Ça n’a pas marché. Réessaie dans un instant.' : 'Pas de réseau. Rien n’est parti.'))
  return data as T
}
export const demander = (conversation: string | null, texte: string | null) => geste<string>('ia_demander_tour', { p_conversation: conversation, p_texte: texte })
export const arreter = (conversation: string) => geste<void>('ia_arreter_tour', { p_conversation: conversation })

/* ---------- L'atelier de code ---------- */

export type Statut = 'attente' | 'travail' | 'pause' | 'pret' | 'echec' | 'envoi' | 'envoye' | 'effacement'
export type Resume = { id: string; appli: string; titre: string; statut: Statut; modifie_le: string }
export type Chantier = Resume & {
  etape: string | null; agent: string | null; arret: boolean; reprendre_le: string | null; pr_url: string | null; diff: string | null
  fichiers: { chemin: string; etat: string; plus: number; moins: number }[]
  refus: { chemin: string; raison: string }[]
  verif: { ok: boolean; texte: string } | null
}
export type MessageChantier = { id: number; auteur: 'moi' | 'ia' | 'tour'; texte: string; agent: string | null; passages: Passage[] }

export const SUJET_CHANTIERS = 'ia-chantiers'
export const statutAdmin = async (): Promise<{ membre: boolean; ok: boolean }> => oui(await supabase.rpc('portail_admin_statut')) as { membre: boolean; ok: boolean }
export const lireChantiers = async (): Promise<Resume[]> =>
  oui(await supabase.from('ia_chantiers').select('id,appli,titre,statut,modifie_le').order('modifie_le', { ascending: false }))
export async function lireChantier(id: string): Promise<{ chantier: Chantier; messages: MessageChantier[] } | null> {
  const [c, m] = await Promise.all([
    supabase.from('ia_chantiers').select('id,appli,titre,statut,modifie_le,etape,agent,arret,reprendre_le,pr_url,diff,fichiers,refus,verif').eq('id', id).maybeSingle(),
    supabase.from('ia_chantier_messages').select('id,auteur,texte,agent,passages').eq('chantier_id', id).order('id', { ascending: true }),
  ])
  if (c.error) throw c.error
  return c.data && { chantier: c.data as Chantier, messages: oui(m) as MessageChantier[] }
}
export const ouvrirChantier = (appli: string, texte: string) => geste<string>('ia_chantier_ouvrir', { p_appli: appli, p_texte: texte })
export const direChantier = (id: string, texte: string) => geste<void>('ia_chantier_dire', { p_chantier: id, p_texte: texte })
export const gesteChantier = (id: string, quoi: 'valider' | 'jeter' | 'arreter' | 'reprendre') => geste<void>('ia_chantier_geste', { p_chantier: id, p_geste: quoi })

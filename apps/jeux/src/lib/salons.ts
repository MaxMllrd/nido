import { supabase } from './supabase'
import type { Partie } from '../noyau/partie'
import type { Etat } from '../jeux/nid/logique'
import type { SouvenirDate } from '../jeux/nid/Vue'

export type Partenaire = {
  user_id: string; nom: string; avatar: string | null; ami: boolean
  salon: string | null; invitation: boolean; jeu: string | null; manches: number; dernier: string | null
}
export type Salon = { id: string; hote: boolean; autre: string; nom: string; avatar: string | null; jeu: string | null; etat: Partie | null }
export type LigneBilan = { jeu: string; niveau: number; parties: number; victoires: number; etoiles: number; score: number; duree_s: number | null }

export const SUJET = 'jeux.salons'
export const SUJET_BILAN = 'jeux.bilan'

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}
export const partenaires = () => rpc<Partenaire[]>('jeux_partenaires')
export const ouvrir = (autre: string, jeu?: string) => rpc<string>('jeux_ouvrir', { p_autre: autre, p_jeu: jeu ?? null })
export const lireSalon = (id: string) => rpc<Salon>('jeux_salon', { p_salon: id })
export const invitationVue = (id: string) => rpc<void>('jeux_invitation_vue', { p_salon: id })
export const bilanDuo = (id: string) => rpc<LigneBilan[]>('jeux_bilan', { p_salon: id })
export const sauver = (id: string, p: Partie) => rpc<boolean>('jeux_sauver', { p_salon: id, p_version: p.v, p_jeu: p.jeu, p_etat: p })
export const terminer = (id: string, p: Partie) =>
  rpc<boolean>('jeux_terminer', {
    p_salon: id, p_manche: p.manche, p_jeu: p.jeu, p_niveau: p.niveau,
    p_gagne: p.bilan!.gagne, p_etoiles: p.bilan!.etoiles, p_score: Math.round(p.bilan!.score), p_duree: p.bilan!.duree,
  })

export type MaQuestion = { id: string; q: string; r: string[]; mienne: boolean }
export const SUJET_QUESTIONS = 'jeux.questions'
export const questions = (salon: string) => rpc<MaQuestion[]>('jeux_questions_lire', { p_salon: salon })
export const ajouterQuestion = (salon: string, q: string, r: string[]) => rpc<string>('jeux_question_ajouter', { p_salon: salon, p_question: q, p_reponses: r })
export const retirerQuestion = (id: string) => rpc<boolean>('jeux_question_retirer', { p_id: id })

/** Réessaie en cas de coupure : un résultat de partie ne doit pas se perdre. */
export async function insister<T>(f: () => Promise<T>, essais = 5): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f()
    } catch (e) {
      if (i + 1 >= essais || !/fetch|network|timeout/i.test((e as Error).message)) throw e
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i))
    }
  }
}

export function messageErreur(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  if (/fetch|network/i.test(m)) return 'Pas de connexion internet.'
  if (/schema cache|does not exist|could not find/i.test(m)) return 'Nido Jeux n’est pas encore installé sur le serveur.'
  return m.charAt(0).toUpperCase() + m.slice(1)
}

/* ---------- Notre nid ---------- */
export type Foyer = { salon: string; autre: string; nom: string; avatar: string | null; minute: number; maj_le: string }
export const foyers = () => rpc<Foyer[]>('jeux_mondes_lister')
export const lireMonde = (salon: string) => rpc<Etat | null>('jeux_monde_lire', { p_salon: salon })
export const sauverMonde = (salon: string, e: Etat) => rpc<boolean>('jeux_monde_sauver', { p_salon: salon, p_etat: e })
export async function lireAlbum(salon: string): Promise<SouvenirDate[]> {
  const { data, error } = await supabase.from('jeux_souvenirs').select('k, minute, emoji, texte, cree_le').eq('salon', salon).order('k', { ascending: false }).limit(500)
  if (error) throw new Error(error.message)
  return data.map((l) => ({ k: l.k, m: l.minute, e: l.emoji, x: l.texte, quand: l.cree_le }))
}

// Groupes Nido vus depuis Homy : on lit et on agit sur les groupes Nido Core (core_*), sans système à part.
// Toutes les écritures passent par les fonctions SQL core_* qui vérifient les droits (voir la migration
// supabase/migrations/20261220213935_core_groupes_partages.sql) ; ici on ne fait que les appeler.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export type Role = 'proprietaire' | 'admin' | 'membre' | 'lecteur'
export type GroupeNido = { id: string; nom: string; type: string }
export type MembreGroupe = { user_id: string; nom: string; role: Role; ajoute_le: string }
export type Invitation = { id: string; groupe_id: string; email: string; role: Role; expire_le: string }

export const ROLES: Record<Role, string> = { proprietaire: 'Propriétaire', admin: 'Responsable', membre: 'Membre', lecteur: 'Lecteur' }

const ok = <T,>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error) throw new Error(messageErreur(error.message))
  return data as T
}
const rpc = async <T = unknown,>(fn: string, args?: Record<string, unknown>) => ok<T>(await supabase.rpc(fn, args))

// Messages des fonctions core_* rendus lisibles.
function messageErreur(m: string) {
  if (m.includes('déjà membre')) return 'Cette personne est déjà dans le groupe.'
  if (m.includes('core_invitations_email') || m.includes('check constraint')) return 'Adresse e-mail invalide.'
  if (m.includes('transfère')) return 'Tu es propriétaire du groupe : transfère la propriété dans Nido › Groupes avant de le quitter.'
  if (m.includes('expirée')) return 'Cette invitation a expiré ou a été annulée.'
  return m
}

// Mes groupes, dans l'ordre de création.
export async function mesGroupesNido(): Promise<GroupeNido[]> {
  return ok(await supabase.from('core_groupes').select('id,nom,type').order('cree_le')) as GroupeNido[]
}

export async function membres(groupe: string): Promise<MembreGroupe[]> {
  return rpc<MembreGroupe[]>('core_membres_du_groupe', { p_groupe: groupe })
}

// Invitations en attente envoyées par le groupe (visibles seulement par ses responsables, grâce à la RLS).
export async function invitationsDuGroupe(groupe: string): Promise<Invitation[]> {
  const l = ok(await supabase.from('core_invitations').select('id,groupe_id,email,role,expire_le')
    .eq('groupe_id', groupe).eq('statut', 'en_attente').order('cree_le')) as Invitation[]
  return l.filter((i) => new Date(i.expire_le) > new Date())
}

// Invitations reçues à mon adresse e-mail, encore valables.
export async function invitationsRecues(): Promise<Invitation[]> {
  const email = (await supabase.auth.getSession()).data.session?.user.email
  if (!email) return []
  const l = ok(await supabase.from('core_invitations').select('id,groupe_id,email,role,expire_le')
    .eq('statut', 'en_attente').ilike('email', email)) as Invitation[]
  return l.filter((i) => new Date(i.expire_le) > new Date())
}

export const creerGroupe = (nom: string) => rpc<string>('core_creer_groupe', { p_nom: nom, p_type: 'couple' })
export const renommerGroupe = (groupe: string, nom: string) => rpc('core_renommer_groupe', { p_groupe: groupe, p_nom: nom })
export const inviter = (groupe: string, email: string) => rpc('core_inviter', { p_groupe: groupe, p_email: email, p_role: 'membre' })
export const annulerInvitation = (id: string) => rpc('core_annuler_invitation', { p_invitation: id })
export const repondre = (id: string, accepter: boolean) => rpc('core_repondre_invitation', { p_invitation: id, p_accepter: accepter })
// Retirer quelqu'un (responsable) ou se retirer soi-même (quitter).
export const retirer = (groupe: string, user: string) => rpc('core_retirer_membre', { p_groupe: groupe, p_user: user })

// Affichage toujours à jour : renvoie un compteur qui augmente dès que les groupes peuvent avoir changé
// (membre ajouté ou parti, invitation envoyée ou acceptée, partage du foyer…), pour que l'écran relise.
// Temps réel Supabase sur core_membres, core_invitations et core_partages (publiés par la migration Nido Core),
// plus une relecture au retour sur l'appli et toutes les 30 s (le nom d'un groupe n'est pas suivi en temps réel).
export function useGroupesEnDirect(): number {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let attente: ReturnType<typeof setTimeout> | undefined
    const bump = () => { clearTimeout(attente); attente = setTimeout(() => setVersion((v) => v + 1), 300) }
    const canal = supabase.channel(`homy-groupes-${Math.random().toString(36).slice(2)}`)
    for (const table of ['core_membres', 'core_invitations', 'core_partages']) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table }, bump)
    }
    canal.subscribe()
    const visible = () => document.visibilityState === 'visible' && bump()
    document.addEventListener('visibilitychange', visible)
    const minuteur = setInterval(() => document.visibilityState === 'visible' && bump(), 30_000)
    return () => {
      clearTimeout(attente); clearInterval(minuteur)
      document.removeEventListener('visibilitychange', visible)
      void supabase.removeChannel(canal)
    }
  }, [])
  return version
}

import { supabase } from './supabase'

/**
 * Lien avec le portail « Nido » : prénom, avatar, thème et couleur
 * choisis dans ses réglages. Le kit commun (/ateliers/kit.js, chargé par
 * index.html) pose le thème et affiche la barre ; ici on lit le profil.
 */

type KitSnapshot = { name: string; avatar: string; dark: boolean }
type Kit = {
  displayName: () => string
  profil: { prenom: string; nom: string; surnom: string; avatar: string } | null
  onChange: (fn: (s: KitSnapshot) => void) => () => void
  login: (retour?: string) => void
}

declare global {
  interface Window { Ateliers?: Kit }
}

/** Le kit est présent quand Parley est servi par le site (diay-ten.vercel.app/anglais/). */
export const kit = (): Kit | undefined => window.Ateliers

export type Identity = { name: string; avatar: string }

/** Nom à afficher : surnom, sinon prénom du portail. Vide si rien n'est rempli. */
export async function portalIdentity(userId: string): Promise<Identity | null> {
  const { data, error } = await supabase.from('portail_profiles').select('prenom, surnom, avatar').eq('user_id', userId).maybeSingle()
  if (error || !data) return null
  const name = (data.surnom ?? '').trim() || (data.prenom ?? '').trim()
  return { name, avatar: data.avatar ?? '' }
}

/** Appelé quand le profil ou les réglages changent (autre onglet, retour sur la page). */
export function onPortalChange(fn: () => void): () => void {
  const k = kit()
  return k ? k.onChange(() => fn()) : () => {}
}

/** Vrai si l'utilisateur a enregistré une clé Gemini dans « Nido › Réglages ». */
export async function hasGeminiKey(userId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('portail_api_keys').select('fournisseur').eq('user_id', userId).eq('fournisseur', 'gemini').maybeSingle()
  if (error) return null
  return !!data
}

/**
 * Rappels « Ne plus demander », gardés dans les réglages du compte Nido (portail_profiles.preferences.rappels_masques) :
 * le choix suit sur tous les appareils et se réaffiche dans Nido › Réglages › Notifications.
 */
export async function rappelMasque(userId: string, id: string): Promise<boolean> {
  const { data } = await supabase.from('portail_profiles').select('preferences').eq('user_id', userId).maybeSingle()
  const liste = (data?.preferences as { rappels_masques?: unknown } | null)?.rappels_masques
  return Array.isArray(liste) && liste.includes(id)
}

export async function masquerRappel(userId: string, id: string): Promise<void> {
  const { data } = await supabase.from('portail_profiles').select('preferences').eq('user_id', userId).maybeSingle()
  const prefs = (data?.preferences ?? {}) as { rappels_masques?: string[] } & Record<string, unknown>
  const liste = Array.isArray(prefs.rappels_masques) ? prefs.rappels_masques : []
  if (liste.includes(id)) return
  const preferences = { ...prefs, rappels_masques: [...liste, id] }
  if (data) await supabase.from('portail_profiles').update({ preferences }).eq('user_id', userId)
  else await supabase.from('portail_profiles').insert({ user_id: userId, preferences })
}

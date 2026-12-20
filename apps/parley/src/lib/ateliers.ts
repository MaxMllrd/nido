import { supabase } from './supabase'

/**
 * Lien avec le portail « Mes ateliers » : prénom, avatar, thème et couleur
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

/** Vrai si l'utilisateur a enregistré une clé Gemini dans « Mes ateliers › Réglages ». */
export async function hasGeminiKey(userId: string): Promise<boolean | null> {
  const { data, error } = await supabase.from('portail_api_keys').select('fournisseur').eq('user_id', userId).eq('fournisseur', 'gemini').maybeSingle()
  if (error) return null
  return !!data
}

// Fiches enregistrées (table recettes_fiches, privée) et rangement du PDF dans les Documents Nido.
import { supabase } from './supabase'
import type { Recette, Source } from './recette'

export type Fiche = {
  id: string
  lien: string
  genre: 'recette' | 'autre'
  titre: string
  auteur: string
  contenu: Recette
  source: Source
  photo: string | null
  document_id: string | null
  cree_le: string
}

export const SUJET = 'recettes-fiches'
const COLONNES = 'id, lien, genre, titre, auteur, contenu, source, photo, document_id, cree_le'

/** Table pas encore créée sur le serveur (migration en attente). */
export const tableAbsente = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return x?.code === '42P01' || x?.code === 'PGRST205' || /recettes_fiches/.test(x?.message ?? '') && /exist|schema cache/i.test(x?.message ?? '')
}

export async function listerFiches(): Promise<Fiche[]> {
  const { data, error } = await supabase.from('recettes_fiches').select(COLONNES).order('cree_le', { ascending: false }).limit(200)
  if (error) throw error
  return (data ?? []) as Fiche[]
}

/** Enregistre (ou remplace) la fiche de cette vidéo et renvoie la version relue sur le serveur. */
export async function enregistrerFiche(recette: Recette, source: Source, photo: string | null): Promise<Fiche> {
  const { transcription, description, texteAjoute, langue, auteur, pseudo, duree } = source
  const { data, error } = await supabase
    .from('recettes_fiches')
    .upsert(
      {
        lien: source.lien,
        genre: recette.genre,
        titre: recette.titre,
        auteur: auteur || (pseudo ? '@' + pseudo : ''),
        contenu: recette,
        photo,
        source: { lien: source.lien, plateforme: source.plateforme, auteur, pseudo, duree, langue, description, transcription, texteAjoute },
      },
      { onConflict: 'user_id,lien' },
    )
    .select(COLONNES)
    .single()
  if (error) throw error
  return data as Fiche
}

export async function supprimerFiche(id: string): Promise<void> {
  const { error } = await supabase.from('recettes_fiches').delete().eq('id', id)
  if (error) throw error
}

/** Dépose le PDF dans le bucket « documents », crée la fiche document, et la rattache à la recette. */
export async function rangerDansDocuments(pdf: Blob, titre: string, ficheId: string | null): Promise<string> {
  const { data: u } = await supabase.auth.getUser()
  if (!u.user) throw new Error('Session expirée, reconnecte-toi à Nido.')
  const chemin = `${u.user.id}/${crypto.randomUUID()}.pdf`
  const depot = await supabase.storage.from('documents').upload(chemin, pdf, { contentType: 'application/pdf', upsert: false })
  if (depot.error) throw new Error(`Dépôt du PDF impossible : ${depot.error.message}`)
  const { data: docId, error } = await supabase.rpc('core_document_ajouter', {
    p_chemin: chemin,
    p_titre: titre.slice(0, 200),
    p_module: 'perso',
    p_dossier: 'Recettes',
    p_tags: ['recette'],
  })
  if (error) {
    await supabase.storage.from('documents').remove([chemin]) // fichier orphelin : on le retire
    throw new Error(`Rangement impossible : ${error.message}`)
  }
  if (ficheId) await supabase.from('recettes_fiches').update({ document_id: docId }).eq('id', ficheId)
  return docId as string
}

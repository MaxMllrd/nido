/**
 * Les documents joints aux notes : découpés et chiffrés sur l'appareil, rangés sur le serveur. La clé de chacun est dans
 * sa note, elle-même chiffrée ; le serveur ne connaît ni le nom, ni le genre du document.
 */
import { deB64, hasard, versB64 } from './coffre'
import { effacerTextes, lire, type Espace, type Session } from './depot'
import type { Fichier } from './types'

const MORCEAU = 1024 * 1024
export const TAILLE_MAX = 100 * 1024 * 1024

const importer = (cle: string) => crypto.subtle.importKey('raw', deB64(cle), 'AES-GCM', false, ['encrypt', 'decrypt'])
/** La clé ne sert qu'à ce document : lier chaque morceau à sa place suffit pour qu'on ne puisse ni en échanger, ni en retirer. */
const lien = (numero: number, morceaux: number) => new TextEncoder().encode(`nido-memoire/v1/fichier/${numero}/${morceaux}`)

/** `avancer` reçoit la part déjà envoyée, de 0 à 1. */
export async function deposerFichier(e: Espace, f: File, avancer: (part: number) => void = () => {}): Promise<Fichier> {
  if (!f.size) throw new Error(`« ${f.name} » est vide.`)
  if (f.size > TAILLE_MAX) throw new Error(`« ${f.name} » dépasse 100 Mo.`)
  const id = crypto.randomUUID()
  const cle = versB64(hasard(32))
  const k = await importer(cle)
  const morceaux = Math.ceil(f.size / MORCEAU)
  try {
    for (let i = 0; i < morceaux; i++) {
      const clair = await f.slice(i * MORCEAU, (i + 1) * MORCEAU).arrayBuffer()
      const iv = hasard(12)
      const ferme = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: lien(i, morceaux) }, k, clair))
      const tout = new Uint8Array(12 + ferme.length)
      tout.set(iv)
      tout.set(ferme, 12)
      await e.distant.fichiers.ajouter(id, i, versB64(tout))
      avancer((i + 1) / morceaux)
    }
  } catch (err) {
    void e.distant.fichiers.effacer(id).catch(() => {})
    throw err
  }
  return { id, nom: f.name || 'Document', type: f.type, taille: f.size, morceaux, cle }
}

export async function ouvrirFichier(e: Espace, f: Fichier): Promise<Blob> {
  const k = await importer(f.cle)
  const parts: ArrayBuffer[] = []
  for (let i = 0; i < f.morceaux; i++) {
    const donnees = await e.distant.fichiers.lire(f.id, i)
    if (donnees === null) throw new Error('Ce document n’est plus sur le serveur.')
    const tout = deB64(donnees)
    parts.push(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: tout.subarray(0, 12), additionalData: lien(i, f.morceaux) }, k, tout.subarray(12))
      .catch(() => { throw new Error('Ce document est abîmé : il ne peut pas être ouvert.') }))
  }
  return new Blob(parts, { type: f.type })
}

/** Les recopie dans une autre base, directement sur le serveur : ils restent chiffrés avec leur propre clé. */
export async function copierFichiers(vers: Espace, fichiers: Fichier[]): Promise<Fichier[]> {
  const copies: Fichier[] = []
  for (const f of fichiers) {
    const id = crypto.randomUUID()
    await vers.distant.fichiers.copier(f.id, id)
    copies.push({ ...f, id })
  }
  return copies
}

/** Efface du serveur, sauf ceux qu'une autre note de la base utilise encore (une note en double garde les mêmes). */
export async function effacerFichiers(s: Session, e: Espace, fichiers: Fichier[], saufNote: string): Promise<void> {
  if (!fichiers.length) return
  const { perso, commun } = await lire(s)
  const utiles = new Set((e.nom === perso.espace.nom ? perso : commun)?.notes.filter((n) => n.id !== saufNote).flatMap((n) => (n.fichiers ?? []).map((f) => f.id)))
  const inutiles = fichiers.map((f) => f.id).filter((id) => !utiles.has(id))
  for (const id of inutiles) await e.distant.fichiers.effacer(id)
  await effacerTextes(s, e, inutiles)
}

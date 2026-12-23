/**
 * Le coffre : tout est chiffré et déchiffré ici, sur l'appareil (WebCrypto).
 *
 * - Une clé de coffre aléatoire (AES-256-GCM) chiffre les blocs.
 * - Cette clé est rangée dans des « enveloppes » : une par clé d'accès (Face ID…) et une pour le code de secours.
 *   Le serveur n'a que les enveloppes fermées.
 * - Chaque texte chiffré est lié à son propriétaire, à son identifiant et à sa révision (données associées) :
 *   le serveur ne peut ni échanger deux blocs, ni faire passer une vieille version pour la nouvelle révision.
 */
import type { Bloc, Coffre, Contenu, Enveloppe } from './types'

type Octets = Uint8Array<ArrayBuffer>
const texte = new TextEncoder()
export const hasard = (n: number): Octets => crypto.getRandomValues(new Uint8Array(n))

export function versB64(o: Uint8Array): string {
  let s = ''
  for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192))
  return btoa(s)
}
export function deB64(s: string): Octets {
  const b = atob(s)
  const o = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i)
  return o
}

/* ---------- Code de secours : 160 bits au hasard, écrits en 8 groupes de 4 ---------- */

// Alphabet de Crockford : sans I, L, O ni U, pour ne pas se tromper en recopiant.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function nouveauCode(): string {
  let bits = 0n
  for (const o of hasard(20)) bits = (bits << 8n) | BigInt(o)
  let s = ''
  for (let i = 0; i < 32; i++) {
    s = ALPHABET[Number(bits & 31n)] + s
    bits >>= 5n
  }
  return s.match(/.{4}/g)!.join('-')
}

/** Remet un code saisi à la main en forme ; null s'il est incomplet ou contient un caractère impossible. */
export function normaliserCode(saisie: string): string | null {
  const s = saisie.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  return s.length === 32 && [...s].every((c) => ALPHABET.includes(c)) ? s : null
}

/* ---------- Enveloppes ---------- */

async function cleEnveloppe(secret: Octets, sel: Octets, genre: Enveloppe['genre']): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: sel, info: texte.encode(`nido-memoire/v1/${genre}`) },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}
const lienEnveloppe = (utilisateur: string, id: string) => texte.encode(`nido-memoire/v1/enveloppe/${utilisateur}/${id}`)

export const secretDuCode = (codeNormalise: string): Octets => texte.encode(codeNormalise)

export async function fermer(
  cleBrute: Octets, secret: Octets, utilisateur: string,
  infos: Pick<Enveloppe, 'genre' | 'nom' | 'credential' | 'domaine'>,
): Promise<Enveloppe> {
  const id = crypto.randomUUID()
  const sel = hasard(32)
  const iv = hasard(12)
  const cle = await cleEnveloppe(secret, sel, infos.genre)
  const ferme = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: lienEnveloppe(utilisateur, id) }, cle, cleBrute)
  return { ...infos, id, sel: versB64(sel), iv: versB64(iv), cle: versB64(new Uint8Array(ferme)) }
}

/** Rend la clé brute du coffre, ou lève une erreur si le secret n'est pas le bon. */
export async function ouvrir(e: Enveloppe, secret: Octets, utilisateur: string): Promise<Octets> {
  const cle = await cleEnveloppe(secret, deB64(e.sel), e.genre)
  const brute = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: deB64(e.iv), additionalData: lienEnveloppe(utilisateur, e.id) }, cle, deB64(e.cle))
  return new Uint8Array(brute)
}

export async function ouvrirAvecCode(c: Coffre, saisie: string, utilisateur: string): Promise<Octets> {
  const code = normaliserCode(saisie)
  if (!code) throw new Error('Il manque des caractères : le code en compte 32.')
  for (const e of c.enveloppes.filter((x) => x.genre === 'secours')) {
    try {
      return await ouvrir(e, secretDuCode(code), utilisateur)
    } catch { /* enveloppe suivante */ }
  }
  throw new Error("Ce code n'ouvre pas ta mémoire.")
}

/** Clé utilisable pour les blocs, impossible à ressortir du navigateur. */
export const cleDeBlocs = (brute: Octets): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', brute, 'AES-GCM', false, ['encrypt', 'decrypt'])

/* ---------- Blocs ---------- */

// La taille d'un bloc trahirait la longueur d’une note : on arrondit au multiple de 2 Kio supérieur.
const PAS = 2048
const lienBloc = (utilisateur: string, id: string, revision: number) =>
  texte.encode(`nido-memoire/v1/bloc/${utilisateur}/${id}/${revision}`)

export async function chiffrer(cle: CryptoKey, utilisateur: string, id: string, revision: number, c: Contenu): Promise<Bloc> {
  const json = texte.encode(JSON.stringify(c))
  const clair = new Uint8Array(Math.ceil((json.length + 4) / PAS) * PAS)
  new DataView(clair.buffer).setUint32(0, json.length)
  clair.set(json, 4)
  const iv = hasard(12)
  const ferme = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: lienBloc(utilisateur, id, revision) }, cle, clair))
  const tout = new Uint8Array(12 + ferme.length)
  tout.set(iv)
  tout.set(ferme, 12)
  return { id, revision, donnees: versB64(tout) }
}

export async function dechiffrer(cle: CryptoKey, utilisateur: string, b: Bloc): Promise<Contenu> {
  const tout = deB64(b.donnees)
  const clair = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: tout.subarray(0, 12), additionalData: lienBloc(utilisateur, b.id, b.revision) }, cle, tout.subarray(12)))
  const n = new DataView(clair.buffer).getUint32(0)
  return JSON.parse(new TextDecoder().decode(clair.subarray(4, 4 + n))) as Contenu
}

/**
 * Clé d'accès (passkey) : Face ID, Touch ID ou Windows Hello produit un secret stable (extension WebAuthn « PRF »)
 * qui ouvre une enveloppe du coffre. Le secret ne sort jamais de l'appareil et n'est jamais enregistré.
 */
import { deB64, hasard, versB64 } from './coffre'
import type { Coffre } from './types'

type Octets = Uint8Array<ArrayBuffer>
type SortiePrf = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } }

const enOctets = (b: BufferSource): Octets =>
  b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array((b as Uint8Array).slice().buffer as ArrayBuffer)

export class PasskeyImpossible extends Error {}

export async function passkeyDisponible(): Promise<boolean> {
  if (typeof PublicKeyCredential === 'undefined') return false
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)
}

function traduire(e: unknown): Error {
  const nom = (e as DOMException)?.name
  if (nom === 'NotAllowedError' || nom === 'AbortError') return new Error('Demande annulée ou expirée. Réessaie.')
  if (nom === 'InvalidStateError') return new Error("Cet appareil a déjà une clé d'accès pour cette mémoire.")
  return e instanceof Error ? e : new Error(String(e))
}

async function demander(selPrf: string, credentials: string[]): Promise<{ credential: string; secret: Octets }> {
  const r = (await navigator.credentials.get({
    publicKey: {
      challenge: hasard(32),
      userVerification: 'required',
      // « internal » : l'appareil lui-même. Sinon l'iPhone, sans clé à lui, réclame une clé de sécurité NFC.
      allowCredentials: credentials.map((id) => ({ type: 'public-key', id: deB64(id), transports: ['internal'] })),
      extensions: { prf: { eval: { first: deB64(selPrf) } } },
    },
  })) as PublicKeyCredential | null
  const first = r && (r.getClientExtensionResults() as SortiePrf).prf?.results?.first
  if (!r || !first) throw new PasskeyImpossible("Cet appareil ne sait pas ouvrir ta mémoire avec une clé d'accès. Utilise le code de secours.")
  return { credential: versB64(new Uint8Array(r.rawId)), secret: enOctets(first) }
}

/** Crée une clé d'accès sur cet appareil et rend le secret qu'elle produit. */
export async function creerPasskey(selPrf: string, dejaLa: string[]): Promise<{ credential: string; secret: Octets; domaine: string }> {
  try {
    const r = (await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Nido Mémoire', id: location.hostname },
        user: { id: hasard(16), name: 'Nido Mémoire', displayName: 'Nido Mémoire' },
        challenge: hasard(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        excludeCredentials: dejaLa.map((id) => ({ type: 'public-key', id: deB64(id) })),
        extensions: { prf: { eval: { first: deB64(selPrf) } } },
      },
    })) as PublicKeyCredential | null
    if (!r) throw new PasskeyImpossible("La clé d'accès n'a pas été créée.")
    const prf = (r.getClientExtensionResults() as SortiePrf).prf
    const credential = versB64(new Uint8Array(r.rawId))
    // Certains navigateurs ne donnent le secret qu'à l'usage suivant : on redemande une fois.
    const secret = prf?.results?.first ? enOctets(prf.results.first) : (await demander(selPrf, [credential])).secret
    return { credential, secret, domaine: location.hostname }
  } catch (e) {
    throw traduire(e)
  }
}

/** Clés d'accès du coffre qui marchent à cette adresse. */
export const passkeysIci = (c: Coffre) => c.enveloppes.filter((e) => e.genre === 'passkey' && e.credential && e.domaine === location.hostname)

export async function secretPasskey(c: Coffre) {
  try {
    return await demander(c.selPrf, passkeysIci(c).map((e) => e.credential!))
  } catch (e) {
    throw traduire(e)
  }
}

import { useEffect, useRef, useState } from 'react'
import { cleDeBlocs, fermer, ouvrir, ouvrirAvecCode } from '../coeur/coffre'
import type { Magasin } from '../coeur/magasin'
import { creerPasskey, passkeyDisponible, passkeysIci, secretPasskey } from '../coeur/passkey'
import type { Coffre } from '../coeur/types'
import { Avatar } from './Avatar'
import { Erreur, useAction } from './commun'

/** Les clés d'accès déjà utilisées sur cet appareil : un nouvel appareil commence par le code de secours. */
const CONNUES = 'memoire.cles-ici'
const connues = (): string[] => { try { return JSON.parse(localStorage.getItem(CONNUES) ?? '[]') as string[] } catch { return [] } }
export function retenirAppareil(credential: string) {
  try { localStorage.setItem(CONNUES, JSON.stringify([...new Set([...connues(), credential])])) } catch { /* navigation privée */ }
}

/** Le nom proposé pour cet appareil dans la liste des clés d'accès. */
export const nomAppareil = (ua = navigator.userAgent) =>
  /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'PC' : 'Autre appareil'

/** Rend la clé brute du coffre avec la clé d'accès de l'appareil. */
export async function ouvrirAvecPasskey(coffre: Coffre, utilisateur: string) {
  const { credential, secret } = await secretPasskey(coffre)
  const e = passkeysIci(coffre).find((x) => x.credential === credential)
  if (!e) throw new Error("Cette clé d'accès n'ouvre pas ta mémoire.")
  const brute = await ouvrir(e, secret, utilisateur).catch(() => { throw new Error("Cette clé d'accès n'ouvre pas ta mémoire.") })
  retenirAppareil(credential)
  return brute
}

export function Deverrouillage({ magasin, coffre, utilisateur, relireCoffre, onOuvert, sortie }: {
  magasin: Magasin; coffre: Coffre; relireCoffre: () => Promise<void>; utilisateur: string; onOuvert: (cle: CryptoKey) => void; sortie: React.ReactNode
}) {
  const aPasskey = passkeysIci(coffre).length > 0
  const [ici] = useState(() => passkeysIci(coffre).some((e) => connues().includes(e.credential!)))
  const [parCode, setParCode] = useState(!ici)
  const [disponible, setDisponible] = useState(false)
  const [proposer, setProposer] = useState(false)
  const attente = useRef<Uint8Array<ArrayBuffer> | null>(null)
  useEffect(() => void passkeyDisponible().then(setDisponible), [])
  useEffect(() => () => void attente.current?.fill(0), [])
  const [saisie, setSaisie] = useState('')
  const { occupe, erreur, lancer } = useAction()
  const entrer = async (brute: Uint8Array<ArrayBuffer>) => {
    const cle = await cleDeBlocs(brute)
    brute.fill(0)
    onOuvert(cle)
  }
  const ouvrirPar = (f: () => Promise<Uint8Array<ArrayBuffer>>) => lancer(async () => entrer(await f()))
  /** Le code vient d'être tapé : c'est le moment d'enregistrer cet appareil, sans le redemander dans les réglages. */
  const parLeCode = () => lancer(async () => {
    const brute = await ouvrirAvecCode(coffre, saisie, utilisateur)
    setSaisie('')
    if (ici || !disponible) return entrer(brute)
    attente.current = brute
    setProposer(true)
  })
  const enregistrer = () => lancer(async () => {
    const brute = attente.current!
    const { secret, ...ref } = await creerPasskey(coffre.selPrf, passkeysIci(coffre).map((p) => p.credential!))
    const env = await fermer(brute, secret, utilisateur, { genre: 'passkey', nom: nomAppareil(), ...ref })
    try { await magasin.changerCoffre({ ...coffre, enveloppes: [...coffre.enveloppes, env] }) } finally { await relireCoffre() }
    retenirAppareil(ref.credential)
    await entrer(brute)
  })
  if (proposer) return (
    <main className="mm-seul">
      <Avatar rond={false} />
      <h1 className="mm-grand">C’est bien toi</h1>
      <p>La prochaine fois, ouvre ta mémoire avec Face ID, Touch ID ou Windows Hello, sans ton code de secours.</p>
      {erreur && <Erreur texte={erreur} />}
      <button type="button" className="mm-bouton" disabled={occupe} onClick={() => void enregistrer()}>Activer sur cet appareil</button>
      <button type="button" className="mm-lien" disabled={occupe} onClick={() => void lancer(() => entrer(attente.current!))}>Plus tard</button>
    </main>
  )
  return (
    <main className="mm-seul">
      <Avatar rond={false} />
      <h1 className="mm-grand">Nido Mémoire</h1>
      {parCode ? (
        <form onSubmit={(e) => { e.preventDefault(); void parLeCode() }}>
          {!ici && <p>Nouvel appareil : saisis ton code de secours, une seule fois.</p>}
          <label className="mm-champ">
            <span>Code de secours</span>
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required />
          </label>
          {erreur && <Erreur texte={erreur} />}
          <button className="mm-bouton" disabled={occupe}>Ouvrir</button>
          {aPasskey && <button type="button" className="mm-lien" onClick={() => setParCode(false)}>{ici ? 'Utiliser Face ID' : 'Face ID est déjà activé ici'}</button>}
        </form>
      ) : (
        <section>
          <p>Ta mémoire est fermée.</p>
          {erreur && <Erreur texte={erreur} />}
          <button type="button" className="mm-bouton" disabled={occupe} onClick={() => void ouvrirPar(() => ouvrirAvecPasskey(coffre, utilisateur))}>
            Ouvrir avec Face ID
          </button>
          <button type="button" className="mm-lien" onClick={() => setParCode(true)}>Utiliser le code de secours</button>
        </section>
      )}
      {sortie}
    </main>
  )
}

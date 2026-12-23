import { useEffect, useRef, useState } from 'react'
import { cleDeBlocs, fermer, hasard, normaliserCode, nouveauCode, secretDuCode, versB64 } from '../coeur/coffre'
import type { Magasin } from '../coeur/magasin'
import { creerPasskey, passkeyDisponible } from '../coeur/passkey'
import { deposer } from '../coeur/demenagement'
import type { Local } from '../coeur/local'
import { Avatar } from './Avatar'
import { nomAppareil, retenirAppareil } from './Deverrouillage'
import { Erreur, useAction } from './commun'

/** Premier passage : le code de secours, sa vérification, puis Face ID. */
export function Creation({ magasin, local, utilisateur, onDepose, onFini }: {
  magasin: Magasin; local: Local; utilisateur: string; onDepose: () => Promise<void>; onFini: (cle: CryptoKey) => Promise<void>
}) {
  const [etape, setEtape] = useState<'intro' | 'code' | 'verifier' | 'passkey'>('intro')
  const [code] = useState(nouveauCode)
  const [saisie, setSaisie] = useState('')
  const [copie, setCopie] = useState(false)
  const [disponible, setDisponible] = useState(false)
  const secrets = useRef({ brute: hasard(32), selPrf: versB64(hasard(32)) })
  const { occupe, erreur, lancer } = useAction()
  useEffect(() => void passkeyDisponible().then(setDisponible), [])

  const finir = (avecPasskey: boolean) => lancer(async () => {
    const { brute, selPrf } = secrets.current
    const enveloppes = [await fermer(brute, secretDuCode(normaliserCode(code)!), utilisateur, { genre: 'secours', nom: 'Code de secours' })]
    if (avecPasskey) {
      const { secret, ...ref } = await creerPasskey(selPrf, [])
      enveloppes.push(await fermer(brute, secret, utilisateur, { genre: 'passkey', nom: nomAppareil(), ...ref }))
      retenirAppareil(ref.credential)
    }
    await magasin.creerCoffre({ selPrf, enveloppes, revision: 1 })
    const cle = await cleDeBlocs(brute)
    brute.fill(0)
    await onFini(cle)
  })

  const recevoir = (f: File | undefined) => f && void lancer(async () => {
    await deposer(await f.text(), utilisateur, local)
    await onDepose()
  })

  const groupes = code.split('-')
  const verifier = (e: React.FormEvent) => {
    e.preventDefault()
    void lancer(async () => {
      if (normaliserCode(saisie) !== normaliserCode(code)) throw new Error('Ce n’est pas le même code. Vérifie chaque groupe.')
      setEtape('passkey')
    })
  }

  return (
    <main className="mm-seul">
      {etape === 'intro' && (
        <section>
          <Avatar rond={false} />
          <h1 className="mm-grand">Crée ta mémoire</h1>
          <p>Tes notes seront chiffrées sur cet appareil avant d’être envoyées. Personne d’autre ne pourra les lire, pas même un administrateur de Nido.</p>
          <p>Tu l’ouvriras avec Face ID. Un code de secours te servira si tu perds ton téléphone.</p>
          <button type="button" className="mm-bouton" onClick={() => setEtape('code')}>Commencer</button>
          <label className="mm-fichier"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); recevoir(e.dataTransfer.files[0]) }}>
            <span>Tu en as déjà une ?</span>
            <small>Dépose ici son fichier (.nido), ou touche pour le choisir.</small>
            <input type="file" disabled={occupe} onChange={(e) => { recevoir(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {erreur && <Erreur texte={erreur} />}
        </section>
      )}
      {etape === 'code' && (
        <section>
          <h1>Note ton code de secours</h1>
          <p>Écris-le sur papier ou range-le dans ton gestionnaire de mots de passe. Il ne sera plus jamais affiché.</p>
          <ol className="mm-code" aria-label="Code de secours">{groupes.map((g, i) => <li key={i}>{g}</li>)}</ol>
          <p className="mm-note">Si tu perds à la fois ta clé d’accès et ce code, tes notes sont perdues. Personne ne peut les récupérer, pas même Nido.</p>
          <button type="button" className="mm-bouton" onClick={() => setEtape('verifier')}>Je l’ai noté</button>
          <button type="button" className="mm-lien" onClick={() => void lancer(async () => { await navigator.clipboard.writeText(code); setCopie(true) })}>
            {copie ? 'Copié' : 'Copier le code'}
          </button>
          {erreur && <Erreur texte="La copie n’a pas marché. Recopie le code à la main." />}
        </section>
      )}
      {etape === 'verifier' && (
        <form onSubmit={verifier}>
          <h1>Vérifie ton code</h1>
          <p>Saisis le code que tu viens de noter.</p>
          <label className="mm-champ">
            <span>Code de secours</span>
            <input value={saisie} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required />
          </label>
          {erreur && <Erreur texte={erreur} />}
          <button className="mm-bouton" disabled={occupe}>Vérifier</button>
          <button type="button" className="mm-lien" onClick={() => setEtape('code')}>Revoir le code</button>
        </form>
      )}
      {etape === 'passkey' && (
        <section>
          <h1>Ouvre-la avec Face ID</h1>
          <p>Une clé d’accès sera créée sur cet appareil. Selon ton matériel, ce sera Face ID, Touch ID ou Windows Hello.</p>
          {erreur && <Erreur texte={erreur} />}
          {disponible
            ? <button type="button" className="mm-bouton" disabled={occupe} onClick={() => void finir(true)}>Créer la clé d’accès</button>
            : <p className="mm-note">Cet appareil ne propose pas de clé d’accès. Tu ouvriras ta mémoire avec ton code de secours.</p>}
          <button type="button" className={disponible ? 'mm-lien' : 'mm-bouton'} disabled={occupe} onClick={() => void finir(false)}>
            Continuer avec le code seulement
          </button>
        </section>
      )}
    </main>
  )
}

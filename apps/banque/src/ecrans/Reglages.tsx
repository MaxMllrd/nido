import { useEffect, useState } from 'react'
import { SUJET } from '../Banque'
import { fermer, ouvrirAvecCode } from '../coeur/coffre'
import { supprimerCompte, type Donnees, type Session } from '../coeur/depot'
import { creerPasskey, passkeyDisponible, passkeysIci } from '../coeur/passkey'
import type { Relais } from '../coeur/relais'
import type { Coffre } from '../coeur/types'
import { apresEcriture } from '../lib/serveur'
import { Erreur, useAction } from './commun'

const MOT = 'EFFACER'

export function Reglages({ session, relais, coffre, donnees, relireCoffre, onEfface, onSortir }: {
  session: Session; relais?: Relais; coffre: Coffre; donnees: Donnees
  relireCoffre: () => Promise<void>; onEfface: () => Promise<void>; onSortir?: () => void
}) {
  const [disponible, setDisponible] = useState(false)
  const [code, setCode] = useState('')
  const [nom, setNom] = useState('')
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const [mot, setMot] = useState('')
  const ajout = useAction()
  const retrait = useAction()
  const effacement = useAction()
  useEffect(() => void passkeyDisponible().then(setDisponible), [])
  const passkeys = coffre.enveloppes.filter((e) => e.genre === 'passkey')
  const { magasin, utilisateur } = session

  const ajouter = (e: React.FormEvent) => {
    e.preventDefault()
    void ajout.lancer(async () => {
      const brute = await ouvrirAvecCode(coffre, code, utilisateur)
      try {
        const { secret, ...ref } = await creerPasskey(coffre.selPrf, passkeysIci(coffre).map((p) => p.credential!))
        const env = await fermer(brute, secret, utilisateur, { genre: 'passkey', nom: nom.trim() || 'Autre appareil', ...ref })
        await magasin.changerCoffre({ ...coffre, enveloppes: [...coffre.enveloppes, env] })
        setCode('')
        setNom('')
      } finally {
        brute.fill(0)
        await relireCoffre()
      }
    })
  }

  return (
    <section>
      <h2>Clés d’accès</h2>
      <ul className="bq-liste">
        {passkeys.map((p) => (
          <li key={p.id}>
            <span><b>{p.nom}</b><small>{p.domaine}</small></span>
            <button type="button" className="bq-lien danger" disabled={retrait.occupe} onClick={() => aConfirmer === p.id
              ? void retrait.lancer(async () => {
                try { await magasin.changerCoffre({ ...coffre, enveloppes: coffre.enveloppes.filter((x) => x.id !== p.id) }) } finally { setAConfirmer(null); await relireCoffre() }
              })
              : setAConfirmer(p.id)}>{aConfirmer === p.id ? 'Confirmer le retrait' : 'Retirer'}</button>
          </li>
        ))}
      </ul>
      {!passkeys.length && <p className="bq-note">Aucune : le coffre s’ouvre seulement avec ton code de secours.</p>}
      {retrait.erreur && <Erreur texte={retrait.erreur} />}
      {disponible && (
        <details className="bq-aide">
          <summary>Ajouter cet appareil</summary>
          <form onSubmit={ajouter}>
            <label className="bq-champ"><span>Code de secours</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required /></label>
            <label className="bq-champ"><span>Nom de l’appareil</span>
              <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={40} placeholder="Mon ordinateur" /></label>
            {ajout.erreur && <Erreur texte={ajout.erreur} />}
            <button className="bq-bouton" disabled={ajout.occupe}>Créer la clé d’accès</button>
          </form>
        </details>
      )}

      <h2>Comptes</h2>
      <ul className="bq-liste">
        {donnees.comptes.map((c) => (
          <li key={c.id}>
            <span><b>{c.nom}</b></span>
            <button type="button" className="bq-lien danger" disabled={retrait.occupe} onClick={() => aConfirmer === c.id
              ? void retrait.lancer(async () => { try { await apresEcriture(() => supprimerCompte(session, c.id), SUJET) } finally { setAConfirmer(null) } })
              : setAConfirmer(c.id)}>{aConfirmer === c.id ? 'Confirmer : tout supprimer' : 'Supprimer'}</button>
          </li>
        ))}
      </ul>
      {!donnees.comptes.length && <p className="bq-note">Aucun compte pour l’instant.</p>}

      <h2>Tout effacer</h2>
      <p>Supprime le coffre, tes comptes et tes opérations. Tes banques sont déconnectées. C’est définitif.</p>
      <form onSubmit={(e) => { e.preventDefault(); void effacement.lancer(async () => {
        // Sans réponse d'une banque, on efface quand même : sans le coffre, plus personne n'a l'autorisation, et elle expire seule.
        for (const { contenu: { lien } } of donnees.liens) if (lien.session) await relais?.fermer(lien.session).catch(() => {})
        await magasin.effacerTout(); await onEfface() }) }}>
        <label className="bq-champ"><span>Écris {MOT} pour confirmer</span>
          <input value={mot} onChange={(e) => setMot(e.target.value)} autoComplete="off" autoCapitalize="characters" /></label>
        {effacement.erreur && <Erreur texte={effacement.erreur} />}
        <button className="bq-bouton danger" disabled={effacement.occupe || mot.trim().toUpperCase() !== MOT}>Effacer mon coffre</button>
      </form>
      {onSortir && <button type="button" className="bq-lien bq-discret" onClick={onSortir}>Me déconnecter</button>}
    </section>
  )
}

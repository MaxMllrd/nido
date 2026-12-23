import { useState } from 'react'
import { SUJET } from '../Banque'
import { ajouterCompte, importer, nouvelles, operationsDe, type Donnees, type Session } from '../coeur/depot'
import { lireFichier, type Lecture } from '../coeur/lecture'
import { nettoyer } from '../coeur/nettoyage'
import { apresEcriture } from '../lib/serveur'
import { Erreur, euros, jourCourt, useAction } from './commun'

const TAILLE_MAX = 10_000_000
const NOUVEAU = ''

export function Import({ session, donnees, onFini }: { session: Session; donnees: Donnees; onFini: () => void }) {
  const [lecture, setLecture] = useState<Lecture | null>(null)
  const [compte, setCompte] = useState(donnees.comptes[0]?.id ?? NOUVEAU)
  const [nom, setNom] = useState('')
  const [masquer, setMasquer] = useState(false)
  const [bilan, setBilan] = useState<number | null>(null)
  const { occupe, erreur, lancer } = useAction()

  const choisir = (f: File | undefined) => f && lancer(async () => {
    setLecture(null)
    setBilan(null)
    if (f.size > TAILLE_MAX) throw new Error('Ce fichier est trop gros pour un relevé (10 Mo au plus).')
    const l = lireFichier(new Uint8Array(await f.arrayBuffer()))
    setLecture(l)
    if (!donnees.comptes.length) setNom(l.format.includes('LCL') ? 'LCL' : l.format.includes('Épargne') ? "Caisse d'Épargne" : '')
  })

  if (bilan !== null) {
    return (
      <section>
        <h2>{bilan === 0 ? 'Tout y était déjà' : bilan === 1 ? '1 opération ajoutée' : `${bilan} opérations ajoutées`}</h2>
        <p>Tu peux maintenant supprimer le fichier de ton appareil : lui n’est pas chiffré.</p>
        <button type="button" className="bq-bouton" onClick={onFini}>Voir mes opérations</button>
        <button type="button" className="bq-lien" onClick={() => { setBilan(null); setLecture(null) }}>Importer un autre fichier</button>
      </section>
    )
  }

  const ops = lecture?.operations.map((o) => nettoyer(o, masquer)) ?? []
  const dates = ops.map((o) => o.date).sort()
  const aAjouter = compte === NOUVEAU ? ops : nouvelles(operationsDe(donnees, compte), ops)

  const enregistrer = (e: React.FormEvent) => {
    e.preventDefault()
    void lancer(async () => {
      let id = compte
      if (id === NOUVEAU) {
        const propre = nom.trim()
        if (!propre) throw new Error('Donne un nom à ce compte.')
        if (donnees.comptes.some((c) => c.nom.toLowerCase() === propre.toLowerCase())) throw new Error('Un compte porte déjà ce nom. Choisis-le dans la liste.')
        id = (await ajouterCompte(session, propre)).id
        setCompte(id) // si la suite échoue, on ne recrée pas le compte
      }
      setBilan(await apresEcriture(() => importer(session, id, ops), SUJET))
    })
  }

  return (
    <section>
      <h2>Importer des opérations</h2>
      <p>Depuis le site de ta banque, télécharge les opérations en CSV, OFX ou QIF. Un fichier par compte.</p>
      <label className="bq-fichier">
        <input type="file" onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = '' }} />
        <span>{lecture ? 'Choisir un autre fichier' : 'Choisir un fichier'}</span>
      </label>
      <details className="bq-aide">
        <summary>Où trouver le fichier ?</summary>
        <p><strong>Caisse d’Épargne</strong>, sur le site : ouvre le compte, puis « Télécharger les opérations ». Choisis CSV et ta période.</p>
        <p><strong>LCL</strong>, sur le site : dans la synthèse des comptes, télécharge les opérations au format texte (Excel, Lotus).</p>
        <p><strong>BoursoBank</strong>, sur le site : ouvre le compte, puis exporte les mouvements au format OFX ou QIF.</p>
      </details>
      {erreur && <Erreur texte={erreur} />}
      {lecture && (
        <form onSubmit={enregistrer}>
          <h3>{ops.length} opérations, du {jourCourt(dates[0])} au {jourCourt(dates.at(-1)!)}</h3>
          <p className="bq-note">
            Format : {lecture.format}. {ops.length - aAjouter.length > 0 ? `${ops.length - aAjouter.length} déjà dans ton coffre.` : ''}
          </p>
          {lecture.illisibles.length > 0 && (
            <Erreur texte={`${lecture.illisibles.length} ligne(s) illisible(s), qui ne seront pas importées : ${lecture.illisibles.slice(0, 8).join(', ')}${lecture.illisibles.length > 8 ? '…' : ''}.`} />
          )}
          <ul className="bq-liste">
            {ops.slice(0, 4).map((o, i) => (
              <li key={i}><span><b>{o.libelle}</b><small>{jourCourt(o.date)}</small></span><span className={o.montant > 0 ? 'plus' : ''}>{euros(o.montant, true)}</span></li>
            ))}
          </ul>
          <label className="bq-champ">
            <span>Compte</span>
            <select value={compte} onChange={(e) => setCompte(e.target.value)}>
              {donnees.comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              <option value={NOUVEAU}>Nouveau compte</option>
            </select>
          </label>
          {compte === NOUVEAU && (
            <label className="bq-champ"><span>Nom du compte</span><input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={40} required /></label>
          )}
          <label className="bq-case">
            <input type="checkbox" checked={masquer} onChange={(e) => setMasquer(e.target.checked)} />
            <span>Masquer les noms dans les virements</span>
          </label>
          <p className="bq-note">Les IBAN et les numéros de compte ou de carte sont toujours retirés.</p>
          <button className="bq-bouton" disabled={occupe}>
            {occupe ? 'Chiffrement…' : aAjouter.length ? `Chiffrer et ajouter ${aAjouter.length} opération${aAjouter.length > 1 ? 's' : ''}` : 'Rien de nouveau à ajouter'}
          </button>
        </form>
      )}
    </section>
  )
}

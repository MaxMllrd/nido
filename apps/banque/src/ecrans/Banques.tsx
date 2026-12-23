import { useEffect, useRef, useState } from 'react'
import { SUJET } from '../Banque'
import {
  aChoisir, actualiser, aSuivre, conclure, deconnecter, demander, joursRestants, modifierLien, type Bilan, type Retour,
} from '../coeur/banques'
import { ajouterCompte, type Donnees, type Session } from '../coeur/depot'
import { ErreurRelais, type BanqueProposee, type Relais } from '../coeur/relais'
import type { CompteLie, Lien } from '../coeur/types'
import { apresEcriture } from '../lib/serveur'
import { Chargement, Erreur, jourCourt, useAction } from './commun'

const simple = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const partir = (url: string) => window.location.assign(url)

function texteBilan(b: Bilan): string {
  const n = b.ajoutees === 0 ? 'Rien de nouveau.' : b.ajoutees === 1 ? '1 nouvelle opération.' : `${b.ajoutees} nouvelles opérations.`
  return b.ignorees ? `${n} ${b.ignorees} opération(s) que Nido ne sait pas lire (autre devise ou donnée manquante) n’ont pas été ajoutées.` : n
}

/** Le bouton « Actualiser ». Rien ne part vers les banques tant qu'on n'appuie pas. */
export function Actualiser({ session, donnees, relais }: { session: Session; donnees: Donnees; relais: Relais }) {
  const { occupe, erreur, lancer } = useAction()
  const [bilan, setBilan] = useState<Bilan | null>(null)
  const suivis = donnees.liens.flatMap((l) => aSuivre(donnees, l.contenu.lien))
  if (!suivis.length && !bilan) return null
  const dates = suivis.map((c) => c.dernier).filter((x) => x !== undefined).sort()
  return (
    <>
      <div className="bq-actualiser">
        <p className="bq-note" role="status">
          {occupe ? 'Lecture auprès de ta banque…' : bilan ? texteBilan(bilan) : dates.length ? `À jour au ${jourCourt(dates[0])}` : 'Jamais actualisé'}
        </p>
        <button type="button" className="bq-bouton" disabled={occupe || !suivis.length} onClick={() => void lancer(async () => {
          setBilan(null)
          setBilan(await apresEcriture(() => actualiser(session, relais), SUJET))
        })}>Actualiser</button>
      </div>
      {erreur && <Erreur texte={erreur} />}
      {bilan?.erreurs.map((e) => <Erreur key={e} texte={e} />)}
    </>
  )
}

export function Banques({ session, donnees, relais, retour, onRetourPris, onVoir }: {
  session: Session; donnees: Donnees; relais: Relais
  retour: Retour | null; onRetourPris: () => void; onVoir: () => void
}) {
  const [ajout, setAjout] = useState(false)
  const arrivee = useAction()
  const pris = useRef(false)
  const { lancer } = arrivee
  useEffect(() => {
    if (!retour || pris.current) return // le code de la banque ne sert qu'une fois
    pris.current = true
    onRetourPris()
    void lancer(() => apresEcriture(() => conclure(session, relais, retour), SUJET))
  }, [retour, session, relais, onRetourPris, lancer])

  if (arrivee.occupe) return <p className="bq-attente" role="status">Ta banque a répondu, on termine la connexion…</p>
  return (
    <section>
      <h2>Mes banques</h2>
      {arrivee.erreur && <Erreur texte={arrivee.erreur} />}
      {donnees.liens.map(({ contenu: { lien } }) => (
        <UneBanque key={lien.id} lien={lien} session={session} donnees={donnees} relais={relais} onVoir={onVoir} />
      ))}
      {!donnees.liens.length && (
        <p>Connecte ta banque pour récupérer tes opérations avec un bouton. Tu t’identifies directement chez elle : Nido ne voit jamais tes codes et ne peut que lire.</p>
      )}
      {ajout || !donnees.liens.length
        ? <Ajout session={session} relais={relais} />
        : <button type="button" className="bq-bouton" onClick={() => setAjout(true)}>Connecter une autre banque</button>}
    </section>
  )
}

function UneBanque({ lien, session, donnees, relais, onVoir }: { lien: Lien; session: Session; donnees: Donnees; relais: Relais; onVoir: () => void }) {
  const [confirmer, setConfirmer] = useState(false)
  const [ennuis, setEnnuis] = useState<string[]>([])
  const action = useAction()
  const choix = (
    <Choix
      key={JSON.stringify(lien.comptes.map((c) => [c.cle, c.compte, c.ignore]))}
      lien={lien} session={session} donnees={donnees} relais={relais}
      onLu={(b) => { setEnnuis(b.erreurs); if (!b.erreurs.length) onVoir() }}
    />
  )
  const reste = joursRestants(lien)
  const active = lien.session !== undefined && (reste ?? 0) >= 0
  const renouveler = () => void action.lancer(async () => partir(await demander(session, relais, { nom: lien.banque, duree: lien.duree })))
  return (
    <article className="bq-banque">
      <h3>{lien.banque}</h3>
      <p className="bq-note">
        {active && lien.jusqua ? `Connectée jusqu’au ${jourCourt(lien.jusqua.slice(0, 10))}.`
          : lien.comptes.length ? 'L’autorisation est terminée. Tes opérations sont toujours là.' : 'La connexion n’est pas terminée.'}
      </p>
      {active && aChoisir(donnees, lien).length > 0
        ? choix
        : active && (
          <details className="bq-aide">
            <summary>Comptes suivis ({aSuivre(donnees, lien).length} sur {lien.comptes.length})</summary>
            {choix}
          </details>
        )}
      {ennuis.map((e) => <Erreur key={e} texte={e} />)}
      {action.erreur && <Erreur texte={action.erreur} />}
      {(!active || (reste ?? 99) <= 14) && (
        <button type="button" className="bq-bouton" disabled={action.occupe} onClick={renouveler}>
          {active ? 'Renouveler l’autorisation' : lien.comptes.length ? 'Reconnecter' : 'Reprendre la connexion'}
        </button>
      )}
      <button type="button" className="bq-lien danger" disabled={action.occupe} onClick={() => confirmer
        ? void action.lancer(() => apresEcriture(() => deconnecter(session, relais, lien.id), SUJET))
        : setConfirmer(true)}>{confirmer ? 'Confirmer la déconnexion' : 'Déconnecter'}</button>
    </article>
  )
}

const NOUVEAU = 'nouveau'
const IGNORER = 'ignorer'

function Choix({ lien, session, donnees, relais, onLu }: { lien: Lien; session: Session; donnees: Donnees; relais: Relais; onLu: (b: Bilan) => void }) {
  const lisibles = lien.comptes.filter((c) => c.uid)
  const depart = (c: CompteLie) => (donnees.comptes.some((x) => x.id === c.compte) ? c.compte! : c.ignore ? IGNORER : NOUVEAU)
  const [choix, setChoix] = useState(() => Object.fromEntries(lisibles.map((c) => [c.cle, depart(c)])))
  const [noms, setNoms] = useState(() => Object.fromEntries(lisibles.map((c) => [c.cle, `${lien.banque} ${c.nom}`.slice(0, 40)])))
  const [masquer, setMasquer] = useState(lien.masquer)
  const { occupe, erreur, lancer } = useAction()

  const enregistrer = (e: React.FormEvent) => {
    e.preventDefault()
    void lancer(async () => {
      const pris = Object.values(choix).filter((v) => v !== NOUVEAU && v !== IGNORER)
      if (new Set(pris).size < pris.length) throw new Error('Deux comptes de la banque ne peuvent pas aller dans le même compte.')
      const nouveaux = lisibles.filter((c) => choix[c.cle] === NOUVEAU).map((c) => noms[c.cle].trim().toLowerCase())
      const existants = donnees.comptes.map((c) => c.nom.toLowerCase())
      if (nouveaux.some((n, i) => !n || existants.includes(n) || nouveaux.indexOf(n) !== i)) throw new Error('Donne à chaque nouveau compte un nom différent.')
      const vers: Record<string, string | undefined> = {}
      for (const c of lisibles) {
        const v = choix[c.cle]
        vers[c.cle] = v === NOUVEAU ? (await ajouterCompte(session, noms[c.cle].trim())).id : v === IGNORER ? undefined : v
      }
      // Tout de suite : la plupart des banques ne donnent l'historique complet que pendant la première heure.
      onLu(await apresEcriture(async () => {
        await modifierLien(session, lien.id, (l) => ({
          ...l, masquer,
          comptes: l.comptes.map((c) => (c.cle in vers
            ? { ...c, compte: vers[c.cle], ignore: !vers[c.cle], dernier: vers[c.cle] === c.compte ? c.dernier : undefined } : c)),
        }))
        return actualiser(session, relais, lien.id)
      }, SUJET))
    })
  }

  return (
    <form onSubmit={enregistrer}>
      {lisibles.map((c) => (
        <fieldset key={c.cle} className="bq-choix">
          <legend>{c.nom}{c.fin ? `, finit par ${c.fin}` : ''}</legend>
          <label className="bq-champ">
            <span>Ranger dans</span>
            <select value={choix[c.cle]} onChange={(e) => setChoix({ ...choix, [c.cle]: e.target.value })}>
              {donnees.comptes.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
              <option value={NOUVEAU}>Nouveau compte</option>
              <option value={IGNORER}>Ne pas suivre</option>
            </select>
          </label>
          {choix[c.cle] === NOUVEAU && (
            <label className="bq-champ"><span>Nom du compte</span>
              <input value={noms[c.cle]} onChange={(e) => setNoms({ ...noms, [c.cle]: e.target.value })} maxLength={40} required /></label>
          )}
        </fieldset>
      ))}
      <label className="bq-case">
        <input type="checkbox" checked={masquer} onChange={(e) => setMasquer(e.target.checked)} />
        <span>Masquer les noms dans les virements</span>
      </label>
      {erreur && <Erreur texte={erreur} />}
      <button className="bq-bouton" disabled={occupe}>{occupe ? 'Lecture auprès de ta banque…' : 'Enregistrer et lire les opérations'}</button>
    </form>
  )
}

function Ajout({ session, relais }: { session: Session; relais: Relais }) {
  const [banques, setBanques] = useState<BanqueProposee[] | null>(null)
  const [panne, setPanne] = useState<Error | null>(null)
  const [recherche, setRecherche] = useState('')
  const [tour, setTour] = useState(0)
  const { occupe, erreur, lancer } = useAction()
  useEffect(() => {
    let vivant = true
    relais.banques().then((b) => vivant && setBanques(b), (e) => vivant && setPanne(e as Error))
    return () => { vivant = false }
  }, [relais, tour])

  const reessayer = () => { setPanne(null); setTour((n) => n + 1) }
  if (panne instanceof ErreurRelais && panne.code === 'non_configure') return <Preparation secrets={panne.secrets} onReessayer={reessayer} />
  if (panne) return <Erreur texte={panne.message} onReessayer={reessayer} />
  if (!banques) return <Chargement />
  const q = simple(recherche.trim())
  const trouvees = q ? banques.filter((b) => simple(b.nom).includes(q)) : []
  return (
    <>
      <label className="bq-champ"><span>Chercher ta banque</span>
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="LCL, Caisse d’Épargne…" autoComplete="off" /></label>
      {q && !trouvees.length && <p className="bq-note">Aucune banque de ce nom. Tu peux toujours importer un fichier.</p>}
      {trouvees.length > 0 && (
        <ul className="bq-liste">
          {trouvees.slice(0, 30).map((b) => (
            <li key={b.nom}>
              <span><b>{b.nom}</b>{b.essai && <small>Prise en charge récente, encore en rodage</small>}</span>
              <button type="button" className="bq-lien" disabled={occupe} aria-label={`Connecter ${b.nom}`}
                onClick={() => void lancer(async () => partir(await demander(session, relais, b)))}>Connecter</button>
            </li>
          ))}
        </ul>
      )}
      {erreur && <Erreur texte={erreur} />}
      <p className="bq-note">Tu vas quitter Nido pour valider chez Enable Banking puis chez ta banque. Si tu reviens dans Safari, ouvre ton coffre là-bas pour terminer.</p>
    </>
  )
}

function Preparation({ secrets, onReessayer }: { secrets?: { appli: string; cle: string }; onReessayer: () => void }) {
  return (
    <>
      <h3>Une préparation, une seule fois</h3>
      <p>La lecture passe par Enable Banking, gratuit pour ses propres comptes. Il faut y créer une application à ton nom, puis ranger sa clé dans Supabase, sous ces deux noms :</p>
      {secrets && <ul className="bq-secrets"><li>{secrets.appli}</li><li>{secrets.cle}</li></ul>}
      <p className="bq-note">Le premier contient l’identifiant de l’application, le second tout le contenu du fichier .pem. Ne les envoie à personne.</p>
      <button type="button" className="bq-bouton" onClick={onReessayer}>C’est fait, vérifier</button>
    </>
  )
}

export const RetourEnAttente = () => (
  <p className="bq-attente" role="status">Ta banque a répondu. Ouvre ton coffre pour terminer la connexion.</p>
)

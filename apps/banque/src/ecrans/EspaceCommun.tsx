import { useCallback, useEffect, useState } from 'react'
import { SUJET } from '../Banque'
import { creerCommun, inviter, quitter, rejoindre, sessionCommune } from '../coeur/commun'
import { lire, type Donnees, type Session } from '../coeur/depot'
import type { Communs } from '../coeur/magasin'
import type { Commun } from '../coeur/types'
import { apresEcriture, useServeur } from '../lib/serveur'
import { Chargement, Erreur, useAction } from './commun'
import { Comptes } from './Comptes'
import { Import } from './Import'
import { Operations } from './Operations'

type Onglet = 'operations' | 'import' | 'reglages'

/** Le coffre commun, une fois son propre coffre ouvert. Mêmes écrans que le coffre personnel, sans connexion aux banques. */
export function EspaceCommun({ commun, communs, perso }: { commun: Commun; communs: Communs; perso: Session }) {
  const [session, setSession] = useState<Session | null>(null)
  const [onglet, setOnglet] = useState<Onglet>('operations')
  const [visite, setVisite] = useState(0)
  useEffect(() => {
    let vivant = true
    void sessionCommune(communs, commun).then((s) => vivant && setSession(s))
    return () => { vivant = false }
  }, [communs, commun])
  const charger = useCallback(async () => {
    const [personnes, donnees] = await Promise.all([communs.personnes(commun.id), lire(session!)])
    return { personnes, donnees }
  }, [communs, commun.id, session])
  const { donnees: lu, erreur, recharger } = useServeur(session ? session.utilisateur : null, charger, { sujets: [SUJET] })

  let contenu
  if (!session || !lu) contenu = erreur ? null : <Chargement />
  else if (lu.personnes === 0) contenu = <Perdu commun={commun} communs={communs} perso={perso} />
  else {
    const { donnees, personnes } = lu
    contenu = (
      <>
        {donnees.abimes > 0 && <Erreur texte={`${donnees.abimes} partie(s) du coffre commun ne peuvent pas être lues. Elles ont été abîmées ou modifiées hors de l'appli.`} />}
        {onglet === 'operations' && <Operations session={session} donnees={donnees} onImporter={() => setOnglet('import')} />}
        {onglet === 'import' && <Import key={visite} session={session} donnees={donnees} onFini={() => setOnglet('operations')} />}
        {onglet === 'reglages' && <ReglagesCommun commun={commun} communs={communs} perso={perso} session={session} donnees={donnees} personnes={personnes} />}
      </>
    )
  }
  return (
    <>
      {erreur ? <Erreur texte={`Mise à jour impossible : ${(erreur as Error).message}`} onReessayer={recharger} /> : null}
      {contenu}
      <nav className="bq-onglets" aria-label="Rubriques du coffre commun">
        {([['operations', 'Opérations'], ['import', 'Importer'], ['reglages', 'Réglages']] as const).map(([id, nom]) => (
          <button key={id} type="button" aria-current={onglet === id ? 'page' : undefined} onClick={() => { setOnglet(id); setVisite((n) => n + 1) }}>{nom}</button>
        ))}
      </nav>
    </>
  )
}

function ReglagesCommun({ commun, communs, perso, session, donnees, personnes }: {
  commun: Commun; communs: Communs; perso: Session; session: Session; donnees: Donnees; personnes: number
}) {
  const [invitation, setInvitation] = useState<{ code: string; expire: string } | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const invite = useAction()
  const depart = useAction()
  const seul = personnes === 1
  return (
    <section>
      <h2>Qui y a accès</h2>
      <p>{seul ? 'Toi seulement, pour l’instant.' : `${personnes} personnes, dont toi. Chacune l’ouvre avec sa propre clé d’accès, peut tout lire et tout modifier.`}</p>
      {invitation ? (
        <>
          <p>Donne ce code à l’autre personne, de préférence de vive voix ou sur papier. Il sert une seule fois, jusqu’au {
            new Intl.DateTimeFormat('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(invitation.expire))}.</p>
          <ol className="bq-code">{invitation.code.split('-').map((g, i) => <li key={i}>{g}</li>)}</ol>
          <p className="bq-note">Elle ouvre son propre coffre, puis Réglages, « Rejoindre avec un code ». Le code ne sera plus affiché.</p>
          <button type="button" className="bq-lien danger" disabled={invite.occupe}
            onClick={() => void invite.lancer(async () => { await communs.annuler(commun.id); setInvitation(null) })}>Annuler l’invitation</button>
        </>
      ) : (
        <button type="button" className="bq-bouton" disabled={invite.occupe}
          onClick={() => void invite.lancer(async () => setInvitation(await inviter(communs, commun)))}>Inviter quelqu’un</button>
      )}
      {invite.erreur && <Erreur texte={invite.erreur} />}

      <Comptes session={session} donnees={donnees} />

      <h2>Quitter le coffre commun</h2>
      <p>{seul
        ? 'Tu es la seule personne à y avoir accès : le quitter efface définitivement ses comptes et ses opérations.'
        : 'Tu n’y auras plus accès. Il reste intact pour l’autre personne.'}</p>
      {depart.erreur && <Erreur texte={depart.erreur} />}
      <button type="button" className="bq-lien danger" disabled={depart.occupe} onClick={() => confirmer
        ? void depart.lancer(() => apresEcriture(() => quitter(perso, communs, commun.id), SUJET))
        : setConfirmer(true)}>{!confirmer ? 'Quitter' : seul ? 'Confirmer : tout effacer' : 'Confirmer le départ'}</button>
    </section>
  )
}

/** La clé est là, mais le serveur ne nous compte plus parmi les membres. */
function Perdu({ commun, communs, perso }: { commun: Commun; communs: Communs; perso: Session }) {
  const { occupe, erreur, lancer } = useAction()
  return (
    <section className="bq-vide">
      <h2>Tu n’as plus accès à ce coffre commun</h2>
      <p>Il a été quitté depuis un autre appareil, ou sa création n’est pas allée au bout.</p>
      {erreur && <Erreur texte={erreur} />}
      <button type="button" className="bq-bouton" disabled={occupe}
        onClick={() => void lancer(() => apresEcriture(() => quitter(perso, communs, commun.id), SUJET))}>Le retirer d’ici</button>
    </section>
  )
}

/** Dans les réglages personnels, tant qu'on n'a pas de coffre commun. */
export function AjouterCommun({ session, communs, onPret }: { session: Session; communs: Communs; onPret: () => void }) {
  const [code, setCode] = useState('')
  const creation = useAction()
  const entree = useAction()
  const finir = async (f: () => Promise<void>) => { await apresEcriture(f, SUJET); onPret() }
  return (
    <>
      <h2>Coffre commun</h2>
      <p>Pour un compte joint. Chacun l’ouvre avec sa propre clé d’accès. Ton coffre personnel reste privé.</p>
      <button type="button" className="bq-bouton" disabled={creation.occupe}
        onClick={() => void creation.lancer(() => finir(() => creerCommun(session, communs)))}>Créer un coffre commun</button>
      {creation.erreur && <Erreur texte={creation.erreur} />}
      <details className="bq-aide">
        <summary>Rejoindre avec un code</summary>
        <form onSubmit={(e) => { e.preventDefault(); void entree.lancer(() => finir(() => rejoindre(session, communs, code))) }}>
          <label className="bq-champ"><span>Code d’invitation</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required /></label>
          {entree.erreur && <Erreur texte={entree.erreur} />}
          <button className="bq-bouton" disabled={entree.occupe}>Rejoindre</button>
        </form>
      </details>
    </>
  )
}

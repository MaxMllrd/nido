import { useEffect, useState } from 'react'
import { fermer, ouvrirAvecCode } from '../coeur/coffre'
import { creerCommun, inviter, quitter, rejoindre } from '../coeur/commun'
import { effacerNote, enregistrer, reglerIa, type Donnees, type Session } from '../coeur/depot'
import { emporter } from '../coeur/demenagement'
import { accesDe, changerCle, FOURNISSEURS, lireCles, retirerCle, verifierIa, type Cles, type Fournisseur } from '../coeur/ia'
import { fichiers, zip } from '../coeur/export'
import { creerPasskey, passkeyDisponible, passkeysIci } from '../coeur/passkey'
import type { Coffre, Commun, Ia } from '../coeur/types'
import { Erreur, jour, pluriel, useAction } from './commun'
import { nomAppareil, retenirAppareil } from './Deverrouillage'
import { Icone } from './icones'

const MOT = 'EFFACER'

export function Reglages({ avecIa, session, coffre, donnees, avis, onChange, relireCoffre, onEfface, onFermer, sortie }: {
  avecIa: boolean; session: Session; coffre: Coffre; donnees: Donnees; avis: React.ReactNode; onChange: () => Promise<void>
  relireCoffre: () => Promise<void>; onEfface: () => Promise<void>; onFermer: () => void; sortie: React.ReactNode
}) {
  const depart = useAction()
  return (
    <>
      <header className="mm-tete">
        <button type="button" className="mm-rond" aria-label="Retour aux notes" onClick={onFermer}><Icone nom="retour" /></button>
      </header>
      <main className="mm-page mm-reglages">
        <h1 className="mm-grand">Réglages</h1>
        {avis}
        {donnees.commun ? <BaseCommune session={session} commun={donnees.commun.ref} onChange={onChange} /> : <AjouterCommune session={session} onChange={onChange} />}
        <MonIa session={session} donnees={donnees} avecIa={avecIa} onChange={onChange} />
        <ClesAcces session={session} coffre={coffre} relireCoffre={relireCoffre} />
        <Corbeille session={session} donnees={donnees} onChange={onChange} />
        <section>
          <h2>Emporter ma mémoire</h2>
          <p>Un seul fichier, chiffré, avec ta base et la base commune. Dépose-le dans Nido Mémoire sur un autre serveur : tout y revient. C’est aussi une copie de secours.{avecIa && ' Les documents joints n’y sont pas : ils restent sur la tour, dans sa propre sauvegarde.'}</p>
          <button type="button" className="mm-bouton" disabled={depart.occupe} onClick={() => void depart.lancer(async () => telecharger(await emporter(session), 'nido'))}>Télécharger ma mémoire</button>
          {depart.erreur && <Erreur texte={depart.erreur} />}
        </section>
        <section>
          <h2>Lire mes notes ailleurs</h2>
          <p>Un fichier zip avec une note par fichier Markdown, lisible par Obsidian et la plupart des applis de notes. Il n’est plus chiffré : range-le en lieu sûr.</p>
          <button type="button" className="mm-lien" onClick={() => telecharger(zip(fichiers([{ nom: 'Ma base', notes: donnees.perso.notes }, { nom: 'Commune', notes: donnees.commun?.notes ?? [] }])), 'zip')}>Télécharger mes notes en clair</button>
        </section>
        <ToutEffacer session={session} donnees={donnees} onEfface={onEfface} />
        {sortie}
      </main>
    </>
  )
}

function telecharger(contenu: Blob, extension: string) {
  const adresse = URL.createObjectURL(contenu)
  const a = document.createElement('a')
  a.href = adresse
  a.download = `memoire-${new Date().toISOString().slice(0, 10)}.${extension}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(adresse), 60_000)
}

function BaseCommune({ session, commun, onChange }: { session: Session; commun: Commun; onChange: () => Promise<void> }) {
  const { communs } = session.magasin
  const [personnes, setPersonnes] = useState<number | null>(null)
  const [invitation, setInvitation] = useState<{ code: string; expire: string } | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const invite = useAction()
  const depart = useAction()
  useEffect(() => void communs.personnes(commun.id).then(setPersonnes, () => {}), [communs, commun.id])
  const seul = personnes === 1
  return (
    <section>
      <h2>Base commune</h2>
      {personnes !== null && <p>{seul ? 'Toi seulement, pour l’instant.' : personnes ? `${personnes} personnes, dont toi. Chacune peut tout lire et tout modifier.` : 'Tu n’en fais plus partie sur le serveur.'}</p>}
      {invitation ? (
        <>
          <p>Donne ce code à l’autre personne, de préférence de vive voix ou sur papier. Il sert une seule fois, jusqu’au {
            new Intl.DateTimeFormat('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(invitation.expire))}.</p>
          <ol className="mm-code">{invitation.code.split('-').map((g, i) => <li key={i}>{g}</li>)}</ol>
          <p className="mm-note">Elle ouvre sa propre mémoire, puis Réglages, « Rejoindre avec un code ». Le code ne sera plus affiché.</p>
          <button type="button" className="mm-lien danger" disabled={invite.occupe}
            onClick={() => void invite.lancer(async () => { await communs.annuler(commun.id); setInvitation(null) })}>Annuler l’invitation</button>
        </>
      ) : personnes !== 0 && (
        <button type="button" className="mm-bouton" disabled={invite.occupe}
          onClick={() => void invite.lancer(async () => setInvitation(await inviter(communs, commun)))}>Inviter quelqu’un</button>
      )}
      {invite.erreur && <Erreur texte={invite.erreur} />}
      {personnes === 0 && <Rejoindre session={session} onChange={onChange} />}
      {depart.erreur && <Erreur texte={depart.erreur} />}
      {confirmer && <p>{seul ? 'Tu es la seule personne à y avoir accès : la quitter efface définitivement ses notes.' : 'Tu n’y auras plus accès. Elle reste intacte pour l’autre personne.'}</p>}
      <button type="button" className="mm-lien danger" disabled={depart.occupe || personnes === null} onClick={() => confirmer
        ? void depart.lancer(async () => { await quitter(session, commun.id); await onChange() })
        : setConfirmer(true)}>{!confirmer ? 'Quitter la base commune' : seul ? 'Confirmer : tout effacer' : 'Confirmer le départ'}</button>
    </section>
  )
}

function AjouterCommune({ session, onChange }: { session: Session; onChange: () => Promise<void> }) {
  const creation = useAction()
  return (
    <section>
      <h2>Base commune</h2>
      <p>Des notes à deux, à côté de ta base, qui reste privée. Chacun l’ouvre avec sa propre clé d’accès.</p>
      <button type="button" className="mm-bouton" disabled={creation.occupe}
        onClick={() => void creation.lancer(async () => { await creerCommun(session); await onChange() })}>Créer une base commune</button>
      {creation.erreur && <Erreur texte={creation.erreur} />}
      <Rejoindre session={session} onChange={onChange} />
    </section>
  )
}

function Rejoindre({ session, onChange }: { session: Session; onChange: () => Promise<void> }) {
  const [code, setCode] = useState('')
  const { occupe, erreur, lancer } = useAction()
  return (
    <details className="mm-aide">
      <summary>Rejoindre avec un code</summary>
      <form onSubmit={(e) => { e.preventDefault(); void lancer(async () => { await rejoindre(session, code); await onChange() }) }}>
        <label className="mm-champ"><span>Code d’invitation</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required /></label>
        {erreur && <Erreur texte={erreur} />}
        <button className="mm-bouton" disabled={occupe}>Rejoindre</button>
      </form>
    </details>
  )
}

export function MonIa({ session, donnees, avecIa, onChange }: { session: Session; donnees: Donnees; avecIa: boolean; onChange: () => Promise<void> }) {
  const [motDePasse, setMotDePasse] = useState('')
  const { occupe, erreur, lancer } = useAction()
  const { ia } = donnees
  const regler = (v: Parameters<typeof reglerIa>[1]) => lancer(async () => { await reglerIa(session, v); await onChange() })
  return (
    <section>
      <h2>Mon IA</h2>
      {!avecIa ? <p>Pour poser des questions à tes notes. Elle arrive avec le serveur de la maison, où chacun a son propre OpenCode, avec sa clé.</p> : ia ? (
        <>
          <label className="mm-case"><input type="checkbox" checked={ia.actif} disabled={occupe} onChange={(e) => void regler({ ...ia, actif: e.target.checked })} /><span>Pouvoir interroger ma mémoire</span></label>
          <p className="mm-note">Ton IA reçoit seulement les passages utiles à ta question, et tu vois lesquels. Désactivée, plus rien ne part.</p>
          <ClesIa session={session} ia={ia} />
          <button type="button" className="mm-lien danger" disabled={occupe} onClick={() => void regler(null)}>Oublier cette IA</button>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); void lancer(async () => {
          await verifierIa(accesDe(session, motDePasse.trim()))
          await reglerIa(session, { actif: true, motDePasse: motDePasse.trim() })
          setMotDePasse('')
          await onChange()
        }) }}>
          <p>Ton propre OpenCode, avec ta clé et ton modèle. Sur la tour, lance cette commande, puis colle ici le mot de passe qu’elle affiche.</p>
          <code className="mm-commande">sudo ./memoire.sh ia {session.utilisateur}</code>
          <label className="mm-champ"><span>Mot de passe de mon IA</span>
            <input type="password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} autoComplete="off" required /></label>
          <button className="mm-bouton" disabled={occupe}>Relier mon IA</button>
        </form>
      )}
      {erreur && <Erreur texte={erreur} />}
    </section>
  )
}

/** Les clés d'API de la personne. Elles vivent sur la tour ; ici, on ne sait que lesquelles existent. */
function ClesIa({ session, ia }: { session: Session; ia: Ia }) {
  const [cles, setCles] = useState<Cles | null | undefined>(undefined)
  const [choix, setChoix] = useState<{ de: Fournisseur; retirer: boolean } | null>(null)
  const [cle, setCle] = useState('')
  const [code, setCode] = useState('')
  const [fait, setFait] = useState<{ texte: string; avis?: string | null } | null>(null)
  const lecture = useAction()
  const { occupe, erreur, lancer } = useAction()
  const lire = () => lecture.lancer(async () => setCles(await lireCles(accesDe(session, ia.motDePasse))))
  useEffect(() => void lire(), [session, ia.motDePasse]) // eslint-disable-line react-hooks/exhaustive-deps
  const ouvrir = (c: typeof choix) => { setChoix(c); setCle(''); setCode(''); setFait(null) }

  if (lecture.erreur) return <Erreur texte={lecture.erreur} onReessayer={lire} />
  if (cles === undefined) return null
  if (cles === null) return <p className="mm-note">Pour changer ta clé d’ici, mets d’abord la tour à jour, puis relance : sudo ./memoire.sh ia {session.utilisateur}</p>
  const envoyer = (e: React.FormEvent) => {
    e.preventDefault()
    const { de, retirer } = choix!
    void lancer(async () => {
      const acces = accesDe(session, ia.motDePasse)
      try { await session.magasin.confirmer(code) } finally { setCode('') }
      if (retirer) {
        setCles(await retirerCle(acces, de))
        setFait({ texte: `Clé ${FOURNISSEURS[de]} retirée de la tour. Pour l’annuler tout à fait, efface-la aussi chez ce fournisseur.` })
      } else {
        const r = await changerCle(acces, de, cle.trim())
        setCles(r.cles)
        setFait({ texte: r.avis ? `Clé ${FOURNISSEURS[de]} gardée, mais elle ne répond pas encore.` : `Clé ${FOURNISSEURS[de]} essayée et enregistrée.`, avis: r.avis })
      }
      setChoix(null)
      setCle('')
    })
  }
  return (
    <>
      <h3>Mes clés</h3>
      <ul className="mm-rangs">
        {(Object.keys(FOURNISSEURS) as Fournisseur[]).map((f) => (
          <li key={f}>
            <span><b>{FOURNISSEURS[f]}</b><small>{cles[f] ? 'Clé en place' : 'Pas de clé'}</small></span>
            <span>
              {cles[f] && <button type="button" className="mm-lien danger" disabled={occupe} aria-label={`Retirer la clé ${FOURNISSEURS[f]}`} onClick={() => ouvrir({ de: f, retirer: true })}>Retirer</button>}
              <button type="button" className="mm-lien" disabled={occupe} aria-label={`${cles[f] ? 'Changer' : 'Ajouter'} la clé ${FOURNISSEURS[f]}`} onClick={() => ouvrir({ de: f, retirer: false })}>{cles[f] ? 'Changer' : 'Ajouter'}</button>
            </span>
          </li>
        ))}
      </ul>
      {choix && (
        <form onSubmit={envoyer}>
          {!choix.retirer && <label className="mm-champ"><span>Nouvelle clé {FOURNISSEURS[choix.de]}</span>
            <input type="password" value={cle} onChange={(e) => setCle(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} required /></label>}
          <label className="mm-champ"><span>Code à 6 chiffres de ton appli d’authentification</span>
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required /></label>
          <div className="mm-cote">
            <button className="mm-bouton" disabled={occupe}>{choix.retirer ? 'Retirer la clé' : occupe ? 'Essai de la clé…' : 'Essayer et enregistrer'}</button>
            <button type="button" className="mm-lien" disabled={occupe} onClick={() => ouvrir(null)}>Annuler</button>
          </div>
        </form>
      )}
      {erreur && <Erreur texte={erreur} />}
      {fait && <p className="mm-etat" role="status">{fait.texte}{fait.avis && ` ${fait.avis}`}</p>}
      <p className="mm-note">La clé va directement à la tour, qui ne la réaffiche jamais. Avec les deux, l’une prend la suite quand le quota de l’autre est épuisé.</p>
    </>
  )
}

function ClesAcces({ session, coffre, relireCoffre }: { session: Session; coffre: Coffre; relireCoffre: () => Promise<void> }) {
  const { magasin, utilisateur } = session
  const [disponible, setDisponible] = useState(false)
  const [code, setCode] = useState('')
  const [nom, setNom] = useState('')
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const ajout = useAction()
  const retrait = useAction()
  useEffect(() => void passkeyDisponible().then(setDisponible), [])
  const passkeys = coffre.enveloppes.filter((e) => e.genre === 'passkey')
  const ajouter = (e: React.FormEvent) => {
    e.preventDefault()
    void ajout.lancer(async () => {
      const brute = await ouvrirAvecCode(coffre, code, utilisateur)
      try {
        const { secret, ...ref } = await creerPasskey(coffre.selPrf, passkeysIci(coffre).map((p) => p.credential!))
        const env = await fermer(brute, secret, utilisateur, { genre: 'passkey', nom: nom.trim() || nomAppareil(), ...ref })
        await magasin.changerCoffre({ ...coffre, enveloppes: [...coffre.enveloppes, env] })
        retenirAppareil(ref.credential)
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
      {passkeys.length > 0 && (
        <ul className="mm-rangs">
          {passkeys.map((p) => (
            <li key={p.id}>
              <span><b>{p.nom}</b><small>{p.domaine}</small></span>
              <button type="button" className="mm-lien danger" disabled={retrait.occupe} onClick={() => aConfirmer === p.id
                ? void retrait.lancer(async () => {
                  try { await magasin.changerCoffre({ ...coffre, enveloppes: coffre.enveloppes.filter((x) => x.id !== p.id) }) } finally { setAConfirmer(null); await relireCoffre() }
                })
                : setAConfirmer(p.id)}>{aConfirmer === p.id ? 'Confirmer le retrait' : 'Retirer'}</button>
            </li>
          ))}
        </ul>
      )}
      {!passkeys.length && <p className="mm-note">Aucune : ta mémoire s’ouvre seulement avec ton code de secours.</p>}
      {retrait.erreur && <Erreur texte={retrait.erreur} />}
      {disponible && (
        <details className="mm-aide">
          <summary>Ajouter cet appareil</summary>
          <form onSubmit={ajouter}>
            <label className="mm-champ"><span>Code de secours</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required /></label>
            <label className="mm-champ"><span>Nom de l’appareil</span>
              <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={40} placeholder="Mon ordinateur" /></label>
            {ajout.erreur && <Erreur texte={ajout.erreur} />}
            <button className="mm-bouton" disabled={ajout.occupe}>Créer la clé d’accès</button>
          </form>
        </details>
      )}
    </section>
  )
}

function Corbeille({ session, donnees, onChange }: { session: Session; donnees: Donnees; onChange: () => Promise<void> }) {
  const [aConfirmer, setAConfirmer] = useState<string | null>(null)
  const { occupe, erreur, lancer } = useAction()
  const jetees = [donnees.perso, ...(donnees.commun ? [donnees.commun] : [])].flatMap((b) => b.notes.filter((n) => n.supprimeeLe).map((note) => ({ note, espace: b.espace })))
  if (!jetees.length) return null
  return (
    <section>
      <h2>Corbeille</h2>
      <p>{pluriel(jetees.length, 'note')}. Rien ne s’efface tout seul.</p>
      {erreur && <Erreur texte={erreur} />}
      <ul className="mm-rangs">
        {jetees.map(({ note, espace }) => (
          <li key={note.id}>
            <span><b>{note.titre || 'Sans titre'}</b><small>{espace === donnees.perso.espace ? '' : 'Commune · '}Jetée le {jour(note.supprimeeLe!)}</small></span>
            <span>
              <button type="button" className="mm-lien" disabled={occupe} onClick={() => void lancer(async () => {
                const { supprimeeLe: _, ...reste } = note
                await enregistrer(session, espace, reste)
                await onChange()
              })}>Remettre</button>
              <button type="button" className="mm-lien danger" disabled={occupe} onClick={() => aConfirmer === note.id
                ? void lancer(async () => { await effacerNote(session, espace, note); await onChange() })
                : setAConfirmer(note.id)}>{aConfirmer === note.id ? 'Confirmer' : 'Effacer'}</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function ToutEffacer({ session, donnees, onEfface }: { session: Session; donnees: Donnees; onEfface: () => Promise<void> }) {
  const [mot, setMot] = useState('')
  const { occupe, erreur, lancer } = useAction()
  return (
    <section>
      <h2>Tout effacer</h2>
      <p>Supprime ta base et toutes tes notes, sur le serveur et sur cet appareil{donnees.commun ? '. Tu quittes aussi la base commune' : ''}. C’est définitif.</p>
      <form onSubmit={(e) => { e.preventDefault(); void lancer(async () => {
        if (donnees.commun) await session.magasin.communs.quitter(donnees.commun.ref.id)
        await session.magasin.effacerTout()
        await onEfface()
      }) }}>
        <label className="mm-champ"><span>Écris {MOT} pour confirmer</span>
          <input value={mot} onChange={(e) => setMot(e.target.value)} autoComplete="off" autoCapitalize="characters" /></label>
        {erreur && <Erreur texte={erreur} />}
        <button className="mm-bouton danger" disabled={occupe || mot.trim().toUpperCase() !== MOT}>Effacer ma mémoire</button>
      </form>
    </section>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Base, Donnees, Session } from '../coeur/depot'
import { arbre, creerDossiers, deplacerNote, lireSchema, nettoyerChemin, nomDe, parentDe, renommerDossier } from '../coeur/dossiers'
import { accesDe, Conversation, lireModeles, ordre } from '../coeur/ia'
import { aRanger, proposerRangement, type Proposition } from '../coeur/rangement'
import { NOM } from './Avatar'
import { Erreur, pluriel, useAction } from './commun'
import { Icone } from './icones'

const EXEMPLE = 'Maison\n  Travaux\n  Factures\nVoiture\n  Entretien\nSanté'

/** Les dossiers : les créer un par un, tous d'un coup depuis un schéma, ou laisser l'assistant proposer un rangement. */
export function Organiser({ session, donnees, depart, onChange, onFermer }: {
  session: Session; donnees: Donnees; depart: 'perso' | 'commun'; onChange: () => Promise<void>; onFermer: () => void
}) {
  const [choix, setChoix] = useState(depart)
  const base = choix === 'commun' && donnees.commun ? donnees.commun : donnees.perso
  return (
    <>
      <header className="mm-tete">
        <button type="button" className="mm-rond" aria-label="Retour aux notes" onClick={onFermer}><Icone nom="retour" /></button>
      </header>
      <main className="mm-page mm-reglages">
        <h1 className="mm-grand">Dossiers</h1>
        {donnees.commun && (
          <div className="mm-bases" role="group" aria-label="Base">
            {([['perso', 'Ma base'], ['commun', 'Commune']] as const).map(([id, nom]) => <button key={id} type="button" aria-pressed={choix === id} onClick={() => setChoix(id)}>{nom}</button>)}
          </div>
        )}
        <MesDossiers key={`d-${choix}`} session={session} base={base} onChange={onChange} />
        <Schema key={`s-${choix}`} session={session} base={base} onChange={onChange} />
        <Ranger key={`r-${choix}`} session={session} donnees={donnees} base={base} onChange={onChange} />
      </main>
    </>
  )
}

function MesDossiers({ session, base, onChange }: { session: Session; base: Base; onChange: () => Promise<void> }) {
  const [neuf, setNeuf] = useState('')
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [nom, setNom] = useState('')
  const [aConfirmer, setAConfirmer] = useState(false)
  const { occupe, erreur, lancer } = useAction()
  const dossiers = useMemo(() => [...arbre([base])], [base])
  const changer = (vers: string) => lancer(async () => {
    try { await renommerDossier(session, base, ouvert!, vers) } finally { await onChange() }
    setOuvert(null)
  })
  return (
    <section>
      <h2>Mes dossiers</h2>
      {dossiers.length > 0 ? (
        <ul className="mm-arbre">
          {dossiers.map(([chemin, n]) => (
            <li key={chemin} style={{ paddingLeft: `${(chemin.split('/').length - 1) * 20}px` }}>
              <button type="button" aria-expanded={ouvert === chemin} onClick={() => { setOuvert(ouvert === chemin ? null : chemin); setNom(nomDe(chemin)); setAConfirmer(false) }}>
                <Icone nom="dossier" /><b>{nomDe(chemin)}</b><small>{n || ''}</small></button>
              {ouvert === chemin && (
                <form onSubmit={(e) => { e.preventDefault(); const propre = nettoyerChemin(nom.replace(/\//g, ' ')); if (propre) void changer([parentDe(chemin), propre].filter(Boolean).join('/')) }}>
                  <label className="mm-champ"><span>Nom</span><input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} /></label>
                  <div className="mm-cote">
                    <button className="mm-lien" disabled={occupe || !nom.trim()}>Renommer</button>
                    <button type="button" className="mm-lien danger" disabled={occupe} onClick={() => (aConfirmer ? void changer('') : setAConfirmer(true))}>{aConfirmer ? 'Confirmer : retirer' : 'Retirer ce dossier'}</button>
                  </div>
                  {aConfirmer && <p className="mm-note">Aucune note n’est effacée : ce qu’il contient remonte d’un cran.</p>}
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : <p>Aucun dossier pour l’instant.</p>}
      <form className="mm-cote" onSubmit={(e) => { e.preventDefault(); void lancer(async () => {
        if (!await creerDossiers(session, base, [neuf])) throw new Error('Ce dossier existe déjà.')
        setNeuf('')
        await onChange()
      }) }}>
        <label className="mm-champ"><span>Nouveau dossier</span>
          <input value={neuf} onChange={(e) => setNeuf(e.target.value)} placeholder="Maison/Travaux" maxLength={300} autoComplete="off" /></label>
        <button className="mm-rond" aria-label="Créer le dossier" disabled={occupe || !nettoyerChemin(neuf)}><Icone nom="plus" /></button>
      </form>
      {erreur && <Erreur texte={erreur} />}
    </section>
  )
}

function Schema({ session, base, onChange }: { session: Session; base: Base; onChange: () => Promise<void> }) {
  const [texte, setTexte] = useState('')
  const [fait, setFait] = useState<number | null>(null)
  const { occupe, erreur, lancer } = useAction()
  const lu = useMemo(() => {
    if (!texte.trim()) return null
    try { return { chemins: lireSchema(texte) } } catch (e) { return { erreur: (e as Error).message } }
  }, [texte])
  const neufs = useMemo(() => {
    const connus = arbre([base])
    return lu?.chemins?.filter((c) => !connus.has(c)) ?? []
  }, [lu, base])
  return (
    <section>
      <h2>Importer un schéma</h2>
      <p>Colle ou dépose un plan de dossiers : une liste en retrait, des chemins, un fichier texte ou du JSON.</p>
      <textarea className="mm-schema" value={texte} onChange={(e) => { setTexte(e.target.value); setFait(null) }} rows={7} placeholder={EXEMPLE} aria-label="Schéma de dossiers" spellCheck={false} autoCapitalize="none" />
      <label className="mm-joindre"><Icone nom="document" /><span>Choisir un fichier</span>
        <input type="file" accept=".txt,.md,.json,.csv,text/plain,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void lancer(async () => {
          if (f.size > 1_000_000) throw new Error('Ce fichier est trop gros pour un plan de dossiers.')
          setTexte(await f.text())
          setFait(null)
        }) }} /></label>
      {lu?.erreur && <p className="mm-note" role="status">{lu.erreur}</p>}
      {neufs.length > 0 && (
        <ul className="mm-arbre mm-apercu" aria-label="Aperçu">
          {neufs.slice(0, 60).map((c) => <li key={c} style={{ paddingLeft: `${(c.split('/').length - 1) * 20}px` }}><Icone nom="dossier" />{nomDe(c)}</li>)}
          {neufs.length > 60 && <li>et {neufs.length - 60} autres</li>}
        </ul>
      )}
      {lu?.chemins && !neufs.length && fait === null && <p className="mm-note" role="status">Tous ces dossiers existent déjà.</p>}
      {fait !== null && <p className="mm-etat" role="status">{pluriel(fait, 'dossier créé', 'dossiers créés')}.</p>}
      {neufs.length > 0 && <button type="button" className="mm-bouton" disabled={occupe} onClick={() => void lancer(async () => {
        const n = await creerDossiers(session, base, neufs).finally(onChange)
        setFait(n)
        setTexte('')
      })}>Créer {pluriel(neufs.length, 'dossier')}</button>}
      {erreur && <Erreur texte={erreur} />}
    </section>
  )
}

function Ranger({ session, donnees, base, onChange }: { session: Session; donnees: Donnees; base: Base; onChange: () => Promise<void> }) {
  const { ia } = donnees
  const nom = ia?.nom ?? NOM
  const [toutes, setToutes] = useState(false)
  const [propositions, setPropositions] = useState<Proposition[] | null>(null)
  const [refusees, setRefusees] = useState<ReadonlySet<string>>(new Set())
  const [faites, setFaites] = useState(0)
  /** Où étaient les notes avant, pour tout remettre. */
  const [avant, setAvant] = useState<{ id: string; dossier: string; etiquettes: string[] }[] | null>(null)
  const { occupe, erreur, lancer } = useAction()
  const conversation = useRef<Conversation | null>(null)
  useEffect(() => () => conversation.current?.fermer(), [])
  if (!ia?.actif) return <section><h2>Ranger avec {nom}</h2><p>Relie ton IA dans l’onglet {nom} : elle proposera un dossier pour chaque note.</p></section>
  const notes = aRanger(base, toutes)
  const libres = aRanger(base, false).length
  const demander = () => lancer(async () => {
    setAvant(null)
    setFaites(0)
    conversation.current?.fermer()
    const acces = accesDe(session, ia.motDePasse)
    const c = (conversation.current = new Conversation(acces))
    const p = await proposerRangement(c, base, notes, ordre(ia, await lireModeles(acces)), setFaites)
    setRefusees(new Set())
    setPropositions(p)
  })
  /** Part de la note telle qu'elle est maintenant : elle a pu changer pendant que l'assistant réfléchissait. */
  const appliquer = (l: { id: string; dossier: string; etiquettes: string[] }[]) => lancer(async () => {
    const ancien: typeof l = []
    try {
      for (const x of l) {
        const n = base.notes.find((y) => y.id === x.id)
        if (!n || n.supprimeeLe) continue
        ancien.push({ id: n.id, dossier: n.dossier ?? '', etiquettes: n.etiquettes })
        await deplacerNote(session, base, n, x.dossier, x.etiquettes)
      }
    } finally {
      await onChange()
    }
    setPropositions(null)
    setAvant(avant ? null : ancien)
  })
  const gardees = propositions?.filter((p) => !refusees.has(p.note.id)) ?? []
  return (
    <section>
      <h2>Ranger avec {nom}</h2>
      {propositions ? (
        <>
          <p>{propositions.length ? 'Décoche ce qui ne te va pas. Rien ne bouge avant que tu valides.' : 'Tout est déjà bien rangé.'}</p>
          <ul className="mm-propositions">
            {propositions.map(({ note, dossier, etiquettes }) => (
              <li key={note.id}><label>
                <input type="checkbox" checked={!refusees.has(note.id)} disabled={occupe} onChange={() => setRefusees((r) => { const s = new Set(r); if (!s.delete(note.id)) s.add(note.id); return s })} />
                <span><b>{note.titre || 'Sans titre'}</b><small>{dossier.replaceAll('/', ' › ')}{etiquettes !== note.etiquettes && ` · ${etiquettes.join(', ')}`}</small></span>
              </label></li>
            ))}
          </ul>
          {gardees.length > 0 && <button type="button" className="mm-bouton" disabled={occupe} onClick={() => void appliquer(gardees.map((p) => ({ id: p.note.id, dossier: p.dossier, etiquettes: p.etiquettes })))}>Ranger {pluriel(gardees.length, 'note')}</button>}
          <button type="button" className="mm-lien" disabled={occupe} onClick={() => setPropositions(null)}>{propositions.length ? 'Ne rien changer' : 'Fermer'}</button>
        </>
      ) : (
        <>
          <p>{nom} propose un dossier et des étiquettes, tu valides. Ton IA reçoit le titre, le début et les étiquettes de chaque note, et le nom des documents. Jamais tes notes privées.</p>
          <div className="mm-bases" role="group" aria-label="Notes à ranger">
            <button type="button" aria-pressed={!toutes} onClick={() => setToutes(false)}>Sans dossier ({libres})</button>
            <button type="button" aria-pressed={toutes} onClick={() => setToutes(true)}>Toutes</button>
          </div>
          <button type="button" className="mm-bouton" disabled={occupe || !notes.length} onClick={() => void demander()}>{occupe ? (notes.length > 40 ? `${nom} range… ${faites} sur ${notes.length}` : `${nom} réfléchit…`) : `Demander à ${nom}`}</button>
          {avant && avant.length > 0 && <p className="mm-etat" role="status">{pluriel(avant.length, 'note rangée', 'notes rangées')}. <button type="button" className="mm-lien" disabled={occupe} onClick={() => void appliquer(avant)}>Tout remettre comme avant</button></p>}
        </>
      )}
      {erreur && <Erreur texte={erreur} />}
    </section>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { classer as classerInconnu, cleArticle, corriger, ORDRE_RAYONS, rayon, type Connu, type Rayon } from '../lib/catalogue'
import type { Etat } from '../lib/depot'
import type { SourceIa } from '../lib/ia'
import { articles, dejaLa, finDesCourses, MAX_ARTICLES, recettesDe, texteListe, type Article, type Fiche, type Groupe, type Liste, type Op } from '../lib/liste'
import { apprendreOrdre, ordreComplet, type Memoire, type OpMemoire } from '../lib/memoire'
import { corrigerParIa } from '../lib/orthographe'
import type { Saisi } from '../lib/saisie'
import { BarreAjout } from './BarreAjout'
import { FeuilleArticle } from './FeuilleArticle'
import { FeuilleRecettes } from './FeuilleRecettes'
import { FeuilleReglages } from './FeuilleReglages'
import { Idees } from './Idees'
import { Ligne } from './Ligne'
import { Tuile } from './Tuile'

type Props = {
  liste: Etat<Liste, Op>
  memoire: Etat<Memoire, OpMemoire>
  fiches: Fiche[]
  source: SourceIa | null
  iaLue: boolean
  groupe: Groupe | null
  groupes: Groupe[]
  choisir: (id: string) => void
}
type Message = { texte: string; annuler?: () => void }
const SANS_IA = 'nido.courses.sans-ia'

/** Garde l'écran allumé pendant les courses (si le navigateur le permet). */
function useEcranAllume(actif: boolean) {
  useEffect(() => {
    if (!actif || !('wakeLock' in navigator)) return
    let verrou: WakeLockSentinel | null = null
    let fini = false
    const prendre = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((v) => { if (fini) void v.release(); else verrou = v }, () => {})
    }
    prendre()
    document.addEventListener('visibilitychange', prendre)
    return () => { fini = true; document.removeEventListener('visibilitychange', prendre); void verrou?.release() }
  }, [actif])
}

export function Ecran({ liste, memoire, fiches, source, iaLue, groupe, groupes, choisir }: Props) {
  const [enMagasin, setEnMagasin] = useState(false)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const [reglages, setReglages] = useState(false)
  const [voirRecettes, setVoirRecettes] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const [enCorrection, setEnCorrection] = useState<string[]>([])
  const [sansIa, setSansIa] = useState(() => localStorage.getItem(SANS_IA) === '1')
  const [parcours, setParcours] = useState<Rayon[]>([])
  const [ordreAppris, setOrdreAppris] = useState<Rayon[] | null>(null)
  useEcranAllume(enMagasin)
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 7000)
    return () => clearTimeout(t)
  }, [message])

  const lecteur = !!groupe?.lecteur
  const l = liste.etat
  const m = memoire.etat
  const magasin = m.magasins.find((x) => x.id === m.actif) ?? null
  const tout = articles(l, fiches)
  const courant = useRef({ l, tout })
  courant.current = { l, tout }

  const ordre = useMemo(() => (magasin ? ordreComplet(magasin.rayons) : ORDRE_RAYONS).map(rayon), [magasin])
  const place = (a: { nom: string }) => magasin?.places[cleArticle(a.nom)] ?? ''
  const aPrendre = tout.filter((a) => !a.coche)
  const pris = tout.filter((a) => a.coche)
  const parRayon = ordre
    .map((r) => ({
      r,
      l: aPrendre.filter((a) => a.rayon === r.id)
        // Ceux dont on connaît l'emplacement d'abord, dans l'ordre des allées.
        .sort((a, b) => Number(!place(a)) - Number(!place(b)) || place(a).localeCompare(place(b), 'fr', { numeric: true }) || a.nom.localeCompare(b.nom, 'fr')),
    }))
    .filter((x) => x.l.length)
  const recettes = recettesDe(l, fiches)
  const dansListe = new Map(tout.map((a) => [cleArticle(a.nom), a]))
  const habituels = [...m.habituels].filter((h) => !dansListe.has(h.cle)).sort((a, b) => b.fois - a.fois || b.vu - a.vu)

  const retenir = (p: { nom: string; emoji: string; rayon: Rayon }, compter = true) =>
    memoire.faire({ t: 'vu', nom: p.nom, emoji: p.emoji, rayon: p.rayon, quand: Date.now(), compter })

  async function parIa(id: string, tape: Saisi, defaut: { emoji: string; rayon: Rayon }) {
    if (!source) return
    setEnCorrection((x) => [...x, id])
    try {
      const r = await corrigerParIa(source, [tape.quantite, tape.nom].filter(Boolean).join(' '))
      // Retiré, renommé ou précisé pendant que l'IA réfléchissait : on n'y touche plus.
      const a = courant.current.l.ajouts.find((x) => x.id === id)
      if (!a || a.texte !== tape.nom) return
      if (!r) throw new Error('réponse illisible')
      if (r.length > 1) {
        liste.faire({ t: 'remplacer', id, par: r.map((x, i) => ({ id: i ? crypto.randomUUID() : id, texte: x.nom, quantite: x.quantite, rayon: x.rayon, emoji: x.emoji, coche: false })) })
        r.forEach((x) => retenir(x))
        setMessage({ texte: `${r.length} articles séparés : ${r.map((x) => x.nom).join(', ')}` })
        return
      }
      const [c] = r
      const double = courant.current.tout.find((x) => !x.ids.includes(id) && cleArticle(x.nom) === cleArticle(c.nom))
      if (double) {
        liste.faire({ t: 'retirer', ids: [id] }, ...(double.coche ? [{ t: 'cocher', ids: double.ids, cle: double.cleRecette, valeur: false } as const] : []))
        setMessage({ texte: `${double.nom} est déjà dans la liste.` })
        return
      }
      const avant = { texte: a.texte, quantite: a.quantite, rayon: a.rayon, emoji: a.emoji }
      liste.faire({ t: 'modifier', id, champs: { texte: c.nom, quantite: a.quantite || c.quantite, rayon: c.rayon, emoji: c.emoji } })
      retenir(c)
      if (c.nom.toLowerCase() !== tape.nom.toLowerCase()) {
        setMessage({
          texte: `« ${tape.nom} » corrigé en « ${c.nom} »`,
          annuler: () => {
            liste.faire({ t: 'modifier', id, champs: avant })
            memoire.faire({ t: 'oublier', cle: cleArticle(c.nom) }, { t: 'vu', nom: tape.nom, ...defaut, quand: Date.now(), compter: true })
          },
        })
      }
    } catch (e) {
      console.warn('[courses] correction par IA impossible', e)
      retenir({ nom: tape.nom, ...defaut })
      setMessage({ texte: `L'IA n'a pas répondu : « ${tape.nom} » est gardé tel quel.` })
    } finally {
      setEnCorrection((x) => x.filter((y) => y !== id))
    }
  }

  function ajouter(saisis: Saisi[]) {
    if (lecteur) return
    const faits = new Set<string>()
    for (const s of saisis) {
      const c = corriger(s.nom, m.habituels)
      const connu: Connu | null = c?.sur ? c.produit : null
      const nom = connu?.nom ?? s.nom
      const cle = cleArticle(nom)
      if (faits.has(cle)) continue
      faits.add(cle)
      const deja = dejaLa(tout, nom)
      if (deja) {
        const ops: Op[] = []
        if (deja.coche) ops.push({ t: 'cocher', ids: deja.ids, cle: deja.cleRecette, valeur: false })
        if (s.quantite && deja.ids[0]) ops.push({ t: 'modifier', id: deja.ids[0], champs: { quantite: s.quantite } })
        liste.faire(...ops)
        if (!ops.length) setMessage({ texte: `${deja.nom} est déjà dans la liste.` })
        continue
      }
      if (l.ajouts.length + faits.size > MAX_ARTICLES) {
        setMessage({ texte: `La liste est pleine (${MAX_ARTICLES} articles).` })
        return
      }
      const id = crypto.randomUUID()
      const p = connu ?? classerInconnu(s.nom)
      liste.faire({ t: 'ajouter', article: { id, texte: nom, coche: false, quantite: s.quantite, rayon: p.rayon, emoji: p.emoji } })
      if (connu) {
        retenir(connu)
        if (cleArticle(s.nom) !== connu.cle) {
          setMessage({
            texte: `« ${s.nom} » corrigé en « ${connu.nom} »`,
            annuler: () => {
              const x = classerInconnu(s.nom)
              liste.faire({ t: 'modifier', id, champs: { texte: s.nom, rayon: x.rayon, emoji: x.emoji } })
              memoire.faire({ t: 'vu', nom: s.nom, rayon: x.rayon, emoji: x.emoji, quand: Date.now(), compter: true })
            },
          })
        }
      } else if (source && !sansIa) void parIa(id, s, p)
      else retenir({ nom, rayon: p.rayon, emoji: p.emoji })
    }
  }

  /** Tuile des idées : une touche l'ajoute, une autre l'enlève. */
  function basculer(p: Connu) {
    const a = dansListe.get(p.cle)
    if (a && !a.coche) {
      if (a.cleRecette) setMessage({ texte: `${a.nom} vient d'une recette : retire la recette pour l'enlever.` })
      else liste.faire({ t: 'retirer', ids: a.ids })
    } else ajouter([{ nom: p.nom, quantite: '' }])
  }

  function cocher(a: Article) {
    if (lecteur) return
    if (enMagasin && !a.coche) setParcours((x) => (x.includes(a.rayon) ? x : [...x, a.rayon]))
    liste.faire({ t: 'cocher', ids: a.ids, cle: a.cleRecette, valeur: !a.coche })
  }

  function terminer() {
    liste.faire(finDesCourses(l, tout, fiches))
    if (magasin && parcours.length >= 3) {
      const appris = apprendreOrdre(magasin.rayons, parcours)
      if (appris.join() !== ordreComplet(magasin.rayons).join()) setOrdreAppris(appris)
    }
    setParcours([])
    setEnMagasin(false)
    const reste = aPrendre.length
    setMessage({ texte: reste ? `Courses terminées. ${reste} article${reste > 1 ? 's restent' : ' reste'} dans la liste.` : 'Courses terminées, la liste est vide 🎉' })
  }

  async function partager() {
    const texte = texteListe(tout, ordre)
    try {
      if (navigator.share) await navigator.share({ title: 'Liste de courses', text: texte })
      else {
        await navigator.clipboard.writeText(texte)
        setMessage({ texte: 'Liste copiée.' })
      }
    } catch { /* partage annulé */ }
  }

  const quitter = () => { setParcours([]); setEnMagasin(false) }
  const article = tout.find((a) => a.cle === ouvert) ?? null
  const detail = (a: Article) => [a.quantite, a.note].filter(Boolean).join(' · ')
  const enAttente = (a: Article) => a.ids.some((i) => enCorrection.includes(i))
  const ligne = (a: Article) => (
    <Ligne key={a.cle} emoji={a.emoji} nom={a.nom} detail={detail(a)} place={place(a)} pris={a.coche} attente={enAttente(a)} bloque={lecteur} onClick={() => cocher(a)} onPlus={() => setOuvert(a.cle)} />
  )
  const combien = !liste.pret && !tout.length ? 'Chargement…' : aPrendre.length ? `${aPrendre.length} article${aPrendre.length > 1 ? 's' : ''} à prendre` : pris.length ? 'Tout est dans le chariot' : 'Rien à acheter pour le moment'

  return (
    <div className={`appli${enMagasin ? ' en-magasin' : ''}`}>
      <header className="tete">
        <div className="titre">
          <div className="mots-titre">
            <h1>{enMagasin ? magasin?.nom ?? 'Au magasin' : 'Courses'}</h1>
            <p className="discret">{enMagasin ? `${pris.length} sur ${tout.length} dans le chariot` : combien}</p>
          </div>
          {enMagasin
            ? <button className="doux" onClick={quitter}>Quitter</button>
            : <button className="rond" onClick={() => setReglages(true)} aria-label="Réglages : magasin, partage, orthographe"><IconeReglages /></button>}
        </div>
        {enMagasin && tout.length > 0 && (
          <div className="avance" role="progressbar" aria-valuemin={0} aria-valuemax={tout.length} aria-valuenow={pris.length} aria-label="Articles pris">
            <i style={{ width: `${(100 * pris.length) / tout.length}%` }} />
          </div>
        )}
        {!enMagasin && groupes.length > 0 && (
          <div className="listes" role="radiogroup" aria-label="Quelle liste">
            <button role="radio" aria-checked={!groupe} onClick={() => choisir('perso')}>Ma liste</button>
            {groupes.map((g) => <button key={g.id} role="radio" aria-checked={groupe?.id === g.id} onClick={() => choisir(g.id)}>{g.nom}</button>)}
          </div>
        )}
      </header>

      {!enMagasin && !lecteur && <BarreAjout habituels={m.habituels} dansListe={dansListe} ajouter={ajouter} />}

      {lecteur && <p className="info">Tu peux lire cette liste, pas la modifier (rôle « lecteur » dans le groupe).</p>}
      {(liste.horsLigne || memoire.horsLigne) && (
        <p className="info">
          Pas de réseau. {liste.enAttente ? 'Tes changements sont gardés et partiront tout seuls.' : 'Tu vois la dernière version connue.'}
        </p>
      )}
      {(liste.erreur || memoire.erreur) && <p className="info erreur" role="alert">{liste.erreur || memoire.erreur}</p>}
      {ordreAppris && magasin && (
        <div className="info question">
          <span>Garder ton trajet d'aujourd'hui comme ordre des rayons à {magasin.nom} ?</span>
          <button className="principal" onClick={() => { memoire.faire({ t: 'ordre', id: magasin.id, rayons: ordreAppris }); setOrdreAppris(null) }}>Garder</button>
          <button className="doux" onClick={() => setOrdreAppris(null)}>Non</button>
        </div>
      )}

      {/* À la maison : des tuiles, une couleur par rayon. Une touche ouvre le produit (quantité, retirer). */}
      {!enMagasin && (
        <section className="bloc" aria-label="À prendre">
          {liste.pret && !tout.length && (
            <div className="vide">
              <span aria-hidden>🧺</span>
              <b>Ta liste est vide</b>
              {!lecteur && <p className="discret">Écris un produit au-dessus, ou touche une idée juste en dessous.</p>}
            </div>
          )}
          {aPrendre.length > 0 && (
            <div className="tuiles">
              {parRayon.flatMap((x) => x.l).map((a) => (
                <Tuile key={a.cle} emoji={a.emoji} nom={a.nom} detail={detail(a)} teinte={rayon(a.rayon).teinte} etat="liste" attente={enAttente(a)} action="ouvrir" onClick={() => setOuvert(a.cle)} />
              ))}
            </div>
          )}
          {!lecteur && (recettes.length ? (
            <button className="recettes" onClick={() => setVoirRecettes(true)}>
              <span aria-hidden>🍳</span>
              <span>Pour {recettes.map((r) => `${r.titre} (${r.personnes} pers.)`).join(', ')}</span>
              <span aria-hidden>›</span>
            </button>
          ) : liste.pret && (
            <a className="recettes" href="/recettes/#mes-recettes">
              <span aria-hidden>🍳</span>
              <span>Ajouter les ingrédients d'une recette</span>
              <span aria-hidden>›</span>
            </a>
          ))}
        </section>
      )}

      {/* Au magasin : de grandes lignes à cocher, rayon par rayon, dans l'ordre du trajet. */}
      {enMagasin && parRayon.map(({ r, l: ici }) => (
        <section key={r.id} className="rayon">
          <h2>{r.nom}</h2>
          <div className="carte">{ici.map(ligne)}</div>
        </section>
      ))}
      {enMagasin && !aPrendre.length && <div className="vide"><span aria-hidden>🎉</span><b>Tu as tout !</b></div>}

      {pris.length > 0 && (
        <details className="chariot" key={String(enMagasin)}>
          <summary>Dans le chariot <span className="compte">{pris.length}</span></summary>
          <div className="carte">{pris.map(ligne)}</div>
          {!enMagasin && !lecteur && <button className="doux" onClick={terminer}>Terminer les courses</button>}
        </details>
      )}

      {!enMagasin && !lecteur && <Idees habituels={habituels} dansListe={dansListe} basculer={basculer} oublier={(cle) => memoire.faire({ t: 'oublier', cle })} />}

      <div className="bas">
        <div aria-live="polite">
          {message && (
            <div className="message">
              <span>{message.texte}</span>
              {message.annuler && <button onClick={() => { message.annuler!(); setMessage(null) }}>Annuler</button>}
            </div>
          )}
        </div>
        {!lecteur && !enMagasin && aPrendre.length > 0 && <button className="principal grand" onClick={() => { setParcours([]); setEnMagasin(true); scrollTo(0, 0) }}>Faire les courses</button>}
        {!lecteur && enMagasin && pris.length > 0 && <button className="principal grand" onClick={terminer}>Terminer les courses</button>}
      </div>

      {article && (
        <FeuilleArticle
          key={article.cle} article={article} ajout={l.ajouts.find((a) => a.id === article.ids[0]) ?? null} magasin={magasin} place={place(article)} lecteur={lecteur}
          fermer={() => setOuvert(null)} liste={liste.faire} memoire={memoire.faire} choisirMagasin={() => { setOuvert(null); setReglages(true) }} voirRecettes={() => { setOuvert(null); setVoirRecettes(true) }}
        />
      )}
      {voirRecettes && <FeuilleRecettes recettes={recettes} faire={liste.faire} fermer={() => setVoirRecettes(false)} />}
      {reglages && (
        <FeuilleReglages
          memoire={m} faire={memoire.faire} fermer={() => setReglages(false)} lecteur={lecteur} source={source} iaLue={iaLue} sansIa={sansIa}
          partager={aPrendre.length ? () => { setReglages(false); void partager() } : null}
          changerIa={(sans) => { localStorage.setItem(SANS_IA, sans ? '1' : '0'); setSansIa(sans) }}
        />
      )}
    </div>
  )
}

const IconeReglages = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" />
  </svg>
)

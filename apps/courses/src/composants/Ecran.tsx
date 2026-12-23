import { useEffect, useMemo, useRef, useState } from 'react'
import { CATALOGUE, classer as classerInconnu, cleArticle, corriger, ORDRE_RAYONS, RAYONS, rayon, type Connu, type Rayon } from '../lib/catalogue'
import type { Etat } from '../lib/depot'
import type { SourceIa } from '../lib/ia'
import { articles, dejaLa, finDesCourses, MAX_ARTICLES, recettesDe, texteListe, type Article, type Fiche, type Groupe, type Liste, type Op } from '../lib/liste'
import { apprendreOrdre, ordreComplet, type Memoire, type OpMemoire } from '../lib/memoire'
import { corrigerParIa } from '../lib/orthographe'
import type { Saisi } from '../lib/saisie'
import { BarreAjout } from './BarreAjout'
import { FeuilleArticle } from './FeuilleArticle'
import { FeuilleMagasin } from './FeuilleMagasin'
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
  const [message, setMessage] = useState<Message | null>(null)
  const [enCorrection, setEnCorrection] = useState<string[]>([])
  const [sansIa, setSansIa] = useState(() => localStorage.getItem(SANS_IA) === '1')
  const [tousHabituels, setTousHabituels] = useState(false)
  const [rayonOuvert, setRayonOuvert] = useState<Rayon | null>(null)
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

  /** Tuile des habituels ou du catalogue : une touche l'ajoute, une autre l'enlève. */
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

  const article = tout.find((a) => a.cle === ouvert) ?? null
  const tuile = (a: Article) => (
    <Tuile
      key={a.cle} emoji={a.emoji} nom={a.nom} detail={[a.quantite, a.note].filter(Boolean).join(' · ')} teinte={rayon(a.rayon).teinte}
      etat={a.coche ? 'pris' : 'liste'} ligne={enMagasin} place={place(a)} recette={a.recettes.join(', ')} attente={a.ids.some((i) => enCorrection.includes(i))}
      bloque={lecteur} onClick={() => cocher(a)} onPlus={() => setOuvert(a.cle)}
    />
  )

  return (
    <div className={`appli${enMagasin ? ' en-magasin' : ''}`}>
      <header className="tete">
        <div className="listes" role="radiogroup" aria-label="Quelle liste">
          <button role="radio" aria-checked={!groupe} className={!groupe ? 'on' : ''} onClick={() => choisir('perso')}>👤 Ma liste</button>
          {groupes.map((g) => (
            <button key={g.id} role="radio" aria-checked={groupe?.id === g.id} className={groupe?.id === g.id ? 'on' : ''} onClick={() => choisir(g.id)}>🏠 {g.nom}</button>
          ))}
        </div>
        <button className="pastille-magasin" onClick={() => setReglages(true)}>
          <span aria-hidden>🏪</span> <span className="coupe">{magasin?.nom ?? 'Mon magasin'}</span>
        </button>
      </header>

      {!enMagasin && !lecteur && <BarreAjout habituels={m.habituels} dansListe={dansListe} ajouter={ajouter} />}

      {lecteur && <p className="info">Tu peux lire cette liste, pas la modifier (rôle « lecteur » dans le groupe).</p>}
      {(liste.horsLigne || memoire.horsLigne) && (
        <p className="info">
          📴 Pas de contact avec le serveur : {liste.enAttente ? 'tes changements sont gardés sur cet appareil et partiront tout seuls.' : 'tu vois la dernière version connue.'}
        </p>
      )}
      {(liste.erreur || memoire.erreur) && <p className="info erreur" role="alert">{liste.erreur || memoire.erreur}</p>}
      {ordreAppris && magasin && (
        <div className="info question">
          <span>Garder l'ordre dans lequel tu viens de parcourir les rayons de {magasin.nom} ?</span>
          <button className="principal" onClick={() => { memoire.faire({ t: 'ordre', id: magasin.id, rayons: ordreAppris }); setOrdreAppris(null) }}>Garder</button>
          <button onClick={() => setOrdreAppris(null)}>Non</button>
        </div>
      )}

      <section className="bloc" aria-label="À prendre">
        <div className="titre">
          <h1>{aPrendre.length ? `${aPrendre.length} à prendre` : 'Liste vide'}</h1>
          <div className="gestes">
            {aPrendre.length > 0 && !enMagasin && <button onClick={() => void partager()} aria-label="Partager la liste">📤</button>}
            {tout.length > 0 && !lecteur && (
              <button className={enMagasin ? '' : 'principal'} aria-pressed={enMagasin} onClick={() => { setParcours([]); setEnMagasin(!enMagasin) }}>
                {enMagasin ? '✕ Quitter' : '🛒 Au magasin'}
              </button>
            )}
          </div>
        </div>
        {enMagasin && tout.length > 0 && (
          <div className="avance" role="progressbar" aria-valuemin={0} aria-valuemax={tout.length} aria-valuenow={pris.length} aria-label="Articles pris">
            <i style={{ width: `${(100 * pris.length) / tout.length}%` }} />
          </div>
        )}
        {recettes.length > 0 && !enMagasin && (
          <p className="recettes">
            {recettes.map((r) => <span key={r.fiche}>🍳 {r.titre} · {r.personnes} pers.</span>)}
            <a href="/recettes/#courses">Choisir les recettes</a>
          </p>
        )}
        {!liste.pret && !tout.length && <p className="discret">Chargement…</p>}
        {liste.pret && !aPrendre.length && !pris.length && (
          <p className="discret">Écris ce qu'il te faut juste au-dessus, ou touche un produit plus bas.</p>
        )}
        {/* À la maison : des tuiles serrées, une couleur par rayon. Au magasin : rayon par rayon, dans l'ordre du trajet. */}
        {!enMagasin && aPrendre.length > 0 && <div className="tuiles">{parRayon.flatMap((x) => x.l).map(tuile)}</div>}
        {enMagasin && parRayon.map(({ r, l: ici }) => (
          <div key={r.id} className="rayon">
            <h2><span aria-hidden>{r.emoji}</span> {r.nom}</h2>
            <div className="lignes">{ici.map(tuile)}</div>
          </div>
        ))}
      </section>

      {pris.length > 0 && (
        <section className="bloc" aria-label="Déjà pris">
          <div className="titre">
            <h2>✓ Dans le chariot <small>{pris.length}</small></h2>
            {!lecteur && <button className="principal" onClick={terminer}>Terminer les courses</button>}
          </div>
          <div className={enMagasin ? 'lignes' : 'tuiles'}>{pris.map(tuile)}</div>
        </section>
      )}

      {!enMagasin && !lecteur && (
        <>
          {habituels.length > 0 && (
            <section className="bloc" aria-label="Habituels">
              <div className="titre">
                <h2>Habituels</h2>
                {habituels.length > 12 && <button className="lien" onClick={() => setTousHabituels(!tousHabituels)}>{tousHabituels ? 'Réduire' : `Tout voir (${habituels.length})`}</button>}
              </div>
              <div className="tuiles">
                {habituels.slice(0, tousHabituels ? undefined : 12).map((h) => (
                  <Tuile key={h.cle} emoji={h.emoji} nom={h.nom} teinte={rayon(h.rayon).teinte} etat="dispo" onClick={() => basculer(h)}
                    onPlus={() => memoire.faire({ t: 'oublier', cle: h.cle })} plus="✕" titrePlus={`Oublier ${h.nom}`} />
                ))}
              </div>
            </section>
          )}
          <section className="bloc" aria-label="Tous les produits">
            <div className="titre"><h2>Tous les produits</h2></div>
            {RAYONS.map((r) => (
              <div key={r.id} className="tiroir">
                <button aria-expanded={rayonOuvert === r.id} onClick={() => setRayonOuvert(rayonOuvert === r.id ? null : r.id)}>
                  <span aria-hidden>{r.emoji}</span> {r.nom} <span className="fleche" aria-hidden>›</span>
                </button>
                {rayonOuvert === r.id && (
                  <div className="tuiles">
                    {CATALOGUE.filter((p) => p.rayon === r.id).map((p) => {
                      const a = dansListe.get(p.cle)
                      return <Tuile key={p.cle} emoji={p.emoji} nom={p.nom} teinte={r.teinte} etat={a && !a.coche ? 'liste' : 'dispo'} onClick={() => basculer(p)} />
                    })}
                  </div>
                )}
              </div>
            ))}
          </section>
          {iaLue && !source && (
            <p className="discret pied">
              La correction de base marche sans IA. Pour les mots que le catalogue ne connaît pas, <a href="/#ia">branche une IA dans Nido</a>.
            </p>
          )}
        </>
      )}

      {article && (
        <FeuilleArticle
          key={article.cle} article={article} ajout={l.ajouts.find((a) => a.id === article.ids[0]) ?? null} magasin={magasin} place={place(article)} lecteur={lecteur}
          fermer={() => setOuvert(null)} liste={liste.faire} memoire={memoire.faire} choisirMagasin={() => { setOuvert(null); setReglages(true) }}
        />
      )}
      {reglages && (
        <FeuilleMagasin
          memoire={m} faire={memoire.faire} fermer={() => setReglages(false)} lecteur={lecteur} partage={!!groupe} source={source} sansIa={sansIa}
          changerIa={(sans) => { localStorage.setItem(SANS_IA, sans ? '1' : '0'); setSansIa(sans) }}
        />
      )}
      <div className="messages" aria-live="polite">
        {message && (
          <div className="message">
            <span>{message.texte}</span>
            {message.annuler && <button onClick={() => { message.annuler!(); setMessage(null) }}>Annuler</button>}
          </div>
        )}
      </div>
    </div>
  )
}

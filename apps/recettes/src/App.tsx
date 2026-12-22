import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { apresEcriture, useServeur } from './lib/serveur'
import { sourcesDisponibles } from './lib/ia'
import { listerFiches, SUJET } from './lib/fiches'
import { trouverLien } from './lib/tiktok'
import { Analyser } from './composants/Analyser'
import { MesRecettes } from './composants/MesRecettes'
import { Courses } from './composants/Courses'
import { ecrireCourses, lireCourses, SUJET_COURSES, VIDE, type Courses as EtatCourses } from './lib/listeCourses'

type Onglet = 'nouvelle' | 'mes-recettes' | 'courses'
const ONGLETS: Onglet[] = ['nouvelle', 'mes-recettes', 'courses']

/** Lien reçu dans l'adresse : ?url=… (raccourci iOS) ou ?text=… (partage Android), puis retiré de l'adresse. */
function lienDeDepart(): { lien: string; texte: string } {
  const p = new URLSearchParams(location.search)
  const brut = [p.get('url'), p.get('text'), p.get('title')].filter(Boolean).join(' ')
  const lien = trouverLien(brut) ?? ''
  if (brut) history.replaceState(null, '', location.pathname + location.hash)
  return { lien, texte: '' }
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [onglet, setOnglet] = useState<Onglet>(() => ONGLETS.find((o) => o !== 'nouvelle' && location.hash === `#${o}`) ?? 'nouvelle')
  const [, forceRender] = useState(0)
  const depart = useMemo(lienDeDepart, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => forceRender((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])
  useEffect(() => {
    history.replaceState(null, '', onglet === 'nouvelle' ? location.pathname + location.search : `#${onglet}`)
  }, [onglet])

  const uid = session?.user.id ?? null
  const ia = useServeur(uid && `ia:${uid}`, sourcesDisponibles)
  const fiches = useServeur(uid && `fiches:${uid}`, listerFiches, { sujets: [SUJET] })
  const courses = useServeur(uid && `courses:${uid}`, lireCourses, { sujets: [SUJET_COURSES] })
  // Affichage tout de suite, écriture sur le serveur, puis relecture (le serveur a raison).
  const modifierCourses = (f: (c: EtatCourses) => EtatCourses) => {
    const avant = courses.donnees ?? VIDE
    const apres = { ...f(avant), surAppareil: avant.surAppareil }
    courses.remplacer(() => apres)
    void apresEcriture(() => ecrireCourses(apres), SUJET_COURSES).catch((e) => console.warn('[recettes] liste non enregistrée', e))
  }
  const dansCourses = (id: string | null) => (id ? courses.donnees?.selection.find((s) => s.fiche === id)?.personnes ?? null : null)
  const ajouterAuxCourses = (fiche: string, personnes: number) =>
    modifierCourses((c) => ({
      ...c,
      selection: c.selection.some((s) => s.fiche === fiche)
        ? c.selection.map((s) => (s.fiche === fiche ? { ...s, personnes } : s))
        : [...c.selection, { fiche, personnes }],
    }))
  const auxCourses = { dansCourses, ajouterAuxCourses }
  const nbCourses = courses.donnees?.selection.filter((s) => fiches.donnees?.some((f) => f.id === s.fiche)).length ?? 0

  if (session === undefined) return <p className="attente">Chargement…</p>
  if (session === null) {
    kit()?.login()
    return <p className="attente">Connexion via Nido…</p>
  }

  return (
    <div className="appli">
      <nav className="onglets" role="tablist">
        <button role="tab" aria-selected={onglet === 'nouvelle'} className={onglet === 'nouvelle' ? 'on' : ''} onClick={() => setOnglet('nouvelle')}>
          ✨ Nouvelle recette
        </button>
        <button role="tab" aria-selected={onglet === 'mes-recettes'} className={onglet === 'mes-recettes' ? 'on' : ''} onClick={() => setOnglet('mes-recettes')}>
          📖 Mes recettes{fiches.donnees?.length ? <span className="compte">{fiches.donnees.length}</span> : null}
        </button>
        <button role="tab" aria-selected={onglet === 'courses'} className={onglet === 'courses' ? 'on' : ''} onClick={() => setOnglet('courses')}>
          🛒 Courses{nbCourses ? <span className="compte">{nbCourses}</span> : null}
        </button>
      </nav>
      <main className="contenu">
        {/* Les onglets restent montés : une analyse en cours n'est pas perdue en changeant d'onglet. */}
        <div hidden={onglet !== 'nouvelle'}>
          <Analyser sources={ia.donnees} erreurSources={ia.erreur} depart={depart} {...auxCourses} />
        </div>
        <div hidden={onglet !== 'mes-recettes'}>
          <MesRecettes fiches={fiches.donnees} erreur={fiches.erreur} pret={fiches.pret} {...auxCourses} />
        </div>
        <div hidden={onglet !== 'courses'}>
          <Courses fiches={fiches.donnees} courses={courses.donnees} modifier={modifierCourses} allerAuxRecettes={() => setOnglet('nouvelle')} />
        </div>
      </main>
    </div>
  )
}

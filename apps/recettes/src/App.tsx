import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { apresEcriture, useServeur } from './lib/serveur'
import { sourcesDisponibles } from './lib/ia'
import { listerFiches, SUJET } from './lib/fiches'
import { trouverLien } from './lib/lecture'
import { Analyser } from './composants/Analyser'
import { MesRecettes } from './composants/MesRecettes'
import { Courses } from './composants/Courses'
import {
  choisirListe, copieRecette, ecrireCourses, ecrireCoursesGroupe, listeChoisie, listerGroupes, lireCourses, lireCoursesGroupe, SUJET_COURSES, VIDE,
  type ChoixRecette, type Courses as EtatCourses,
} from './lib/listeCourses'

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
  const groupes = useServeur(uid && `groupes:${uid}`, listerGroupes)
  const [liste, setListe] = useState(listeChoisie)
  // Liste choisie qui n'existe plus (groupe quitté) : retour à la liste perso.
  const listeOk = liste === 'perso' || !groupes.pret || !!groupes.donnees?.some((g) => g.id === liste) ? liste : 'perso'
  const groupe = listeOk === 'perso' ? null : listeOk
  const courses = useServeur(
    uid && `courses:${uid}:${listeOk}`,
    () => (groupe ? lireCoursesGroupe(groupe) : lireCourses()),
    { sujets: [SUJET_COURSES], client: supabase, ecoutes: groupe ? [{ table: 'recettes_courses_groupe', filtre: `groupe_id=eq.${groupe}` }] : [] },
  )
  const changerListe = (l: string) => {
    choisirListe(l)
    setListe(l)
  }
  // Affichage tout de suite, écriture sur le serveur, puis relecture (le serveur a raison).
  const modifierCourses = (f: (c: EtatCourses) => EtatCourses) => {
    const avant = courses.donnees ?? VIDE
    if (avant.indisponible) return
    const apres = { ...f(avant), surAppareil: avant.surAppareil, version: avant.version }
    courses.remplacer(() => apres)
    const ecriture = async (): Promise<void> => { if (groupe) await ecrireCoursesGroupe(groupe, f, avant); else await ecrireCourses(apres) }
    void apresEcriture(ecriture, SUJET_COURSES).catch((e) => {
      console.warn('[recettes] liste non enregistrée', e)
      void courses.recharger()
    })
  }
  const dansCourses = (id: string | null) => (id ? courses.donnees?.selection.find((s) => s.fiche === id)?.personnes ?? null : null)
  /** Ajoute une recette à la liste affichée (avec la copie de ses ingrédients si la liste est partagée). */
  const ajouterAuxCourses = (fiche: string, personnes: number) => {
    const f = fiches.donnees?.find((x) => x.id === fiche)
    if (!f) return
    const choix: ChoixRecette = groupe ? copieRecette(f, personnes) : { fiche, personnes }
    modifierCourses((c) => ({
      ...c,
      selection: c.selection.some((s) => s.fiche === fiche)
        ? c.selection.map((s) => (s.fiche === fiche ? { ...s, ...choix } : s))
        : [...c.selection, choix],
    }))
  }
  const auxCourses = { dansCourses, ajouterAuxCourses }
  const nbCourses = courses.donnees?.selection.filter((s) => s.ingredients || fiches.donnees?.some((f) => f.id === s.fiche)).length ?? 0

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
          <Courses
            fiches={fiches.donnees}
            courses={courses.donnees}
            modifier={modifierCourses}
            ajouter={(id) => {
              const f = fiches.donnees?.find((x) => x.id === id)
              if (f) ajouterAuxCourses(id, courses.donnees?.selection.find((s) => s.fiche === id)?.personnes ?? f.contenu.personnes ?? 2)
            }}
            groupes={groupes.donnees ?? []}
            liste={listeOk}
            changerListe={changerListe}
            allerAuxRecettes={() => setOnglet('nouvelle')}
          />
        </div>
      </main>
    </div>
  )
}

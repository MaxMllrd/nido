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
import type { PontCourses } from './composants/VersCourses'
import {
  avecRecette, lireListe, listerGroupes, listeRetenue, listeVisee, modifierListe, PERSO, retenirListe, sansRecette, SUJET_COURSES, type Liste,
} from './lib/versCourses'

type Onglet = 'nouvelle' | 'mes-recettes'

// L'ancien onglet Courses est devenu une appli : les liens et raccourcis gardés y mènent.
if (location.hash === '#courses') location.replace('/courses/')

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
  const [onglet, setOnglet] = useState<Onglet>(() => location.hash === '#mes-recettes' ? 'mes-recettes' : 'nouvelle')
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
  const groupes = useServeur(uid && `groupes:${uid}`, () => listerGroupes(uid!))
  const [choix, setChoix] = useState(listeRetenue)
  const liste = listeVisee(choix, groupes.donnees ?? [])
  const partagee = liste !== PERSO
  const courses = useServeur(uid && groupes.donnees ? `courses:${uid}:${liste}` : null, () => lireListe(uid!, liste), {
    sujets: [SUJET_COURSES], client: supabase, ecoutes: partagee ? [{ table: 'recettes_courses_groupe', filtre: `groupe_id=eq.${liste}` }] : [],
  })
  const changer = (f: (l: Liste) => Liste) => apresEcriture(() => modifierListe(uid!, liste, f), SUJET_COURSES)
  const pont: PontCourses = {
    // Sans les groupes, on ne sait pas quelle liste viser : mieux vaut attendre que d'écrire dans la mauvaise.
    pret: !!groupes.donnees && !!courses.donnees,
    injoignable: !!(groupes.erreur && !groupes.donnees) || !!(courses.erreur && !courses.donnees),
    listes: [{ id: PERSO, nom: 'Ma liste' }, ...(groupes.donnees ?? [])],
    liste,
    choisirListe: (id) => { retenirListe(id); setChoix(id) },
    personnes: (fiche) => courses.donnees?.selection.find((s) => s.fiche === fiche)?.personnes ?? null,
    envoyer: (fiche, personnes) => changer((l) => avecRecette(l, fiche, personnes, partagee)),
    retirer: (fiche) => changer((l) => sansRecette(l, fiche)),
  }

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
      </nav>
      <main className="contenu">
        {/* Les onglets restent montés : une analyse en cours n'est pas perdue en changeant d'onglet. */}
        <div hidden={onglet !== 'nouvelle'}>
          <Analyser sources={ia.donnees} erreurSources={ia.erreur} depart={depart} pont={pont} />
        </div>
        <div hidden={onglet !== 'mes-recettes'}>
          <MesRecettes fiches={fiches.donnees} erreur={fiches.erreur} pret={fiches.pret} pont={pont} />
        </div>
      </main>
    </div>
  )
}

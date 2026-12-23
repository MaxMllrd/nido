import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { useServeur } from './lib/serveur'
import { sourcesDisponibles } from './lib/ia'
import { useDepot } from './lib/depot'
import { appliquer, lireFiches, listerGroupes, sourceListe, SUJET_COURSES, VIDE, type Fiche, type Groupe, type Liste, type Op } from './lib/liste'
import { appliquerMemoire, MEMOIRE_VIDE, sourceMemoire, SUJET_MEMOIRE, type Memoire, type OpMemoire } from './lib/memoire'
import { Ecran } from './composants/Ecran'

const CHOIX = 'nido.courses.liste'

/** Dernière lecture gardée sur l'appareil, affichée tout de suite en attendant le serveur. */
function copie<T>(cle: string): T | undefined {
  try { return (JSON.parse(localStorage.getItem(cle) ?? 'null') as T | null) ?? undefined } catch { return undefined }
}

/** Lecture gardée sur l'appareil : sans réseau, on repart de la dernière connue. */
async function avecCopie<T>(cle: string, lire: () => Promise<T>): Promise<T> {
  try {
    const d = await lire()
    try { localStorage.setItem(cle, JSON.stringify(d)) } catch { /* stockage plein */ }
    return d
  } catch (e) {
    const connue = copie<T>(cle)
    if (connue) return connue
    throw e
  }
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [, redessiner] = useState(0)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => redessiner((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])

  if (session === undefined) return <p className="attente">Chargement…</p>
  if (session === null) {
    kit()?.login()
    return <p className="attente">Connexion via Nido…</p>
  }
  return <Connecte key={session.user.id} uid={session.user.id} />
}

function Connecte({ uid }: { uid: string }) {
  const groupes = useServeur(`groupes:${uid}`, () => avecCopie<Groupe[]>(`nido.courses.${uid}.groupes`, () => listerGroupes(uid)))
  const [choix, setChoix] = useState(() => localStorage.getItem(CHOIX))
  const connus = groupes.donnees ?? copie<Groupe[]>(`nido.courses.${uid}.groupes`)
  if (!connus && !groupes.pret) return <p className="attente">Chargement…</p>
  const liste = connus ?? []
  // Première visite : la liste du foyer (groupe couple ou famille) s'il y en a un, sinon la liste perso. Groupe quitté : retour à la liste perso.
  const groupe = choix === 'perso' ? null : liste.find((g) => g.id === choix) ?? (choix === null ? liste.find((g) => g.foyer) : null) ?? null
  const choisir = (id: string) => {
    localStorage.setItem(CHOIX, id)
    setChoix(id)
  }
  return <UneListe key={groupe?.id ?? 'perso'} uid={uid} groupe={groupe} groupes={liste} choisir={choisir} />
}

function UneListe({ uid, groupe, groupes, choisir }: { uid: string; groupe: Groupe | null; groupes: Groupe[]; choisir: (id: string) => void }) {
  const id = groupe?.id ?? null
  const cle = `nido.courses.${uid}.${id ?? 'perso'}`
  const direct = (table: string) => (id ? { client: supabase, ecoutes: [{ table, filtre: `groupe_id=eq.${id}` }] } : {})
  const liste = useDepot<Liste, Op>(`${cle}.liste`, useMemo(() => sourceListe(uid, id), [uid, id]), appliquer, VIDE, SUJET_COURSES, direct('recettes_courses_groupe'))
  const memoire = useDepot<Memoire, OpMemoire>(`${cle}.memoire`, useMemo(() => sourceMemoire(uid, id), [uid, id]), appliquerMemoire, MEMOIRE_VIDE, SUJET_MEMOIRE, direct('courses_memoire'))

  const ids = liste.etat.selection.filter((s) => !s.ingredients).map((s) => s.fiche).sort()
  const fiches = useServeur(`fiches:${cle}`, () => avecCopie<Fiche[]>(`${cle}.fiches`, () => lireFiches(ids)), { sujets: ['recettes-fiches'] })
  const quelles = ids.join(',')
  const { recharger } = fiches
  useEffect(() => { if (quelles) void recharger() }, [quelles, recharger])
  const ia = useServeur(`ia:${uid}`, sourcesDisponibles)

  return (
    <Ecran
      liste={liste} memoire={memoire} fiches={fiches.donnees ?? copie<Fiche[]>(`${cle}.fiches`) ?? []} source={ia.donnees?.[0] ?? null} iaLue={ia.pret}
      groupe={groupe} groupes={groupes} choisir={choisir}
    />
  )
}

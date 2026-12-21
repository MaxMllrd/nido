import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { kit } from './lib/nido'
import { useServeur } from './lib/serveur'
import { sourcesDisponibles } from './lib/ia'
import { listerFiches, SUJET } from './lib/fiches'
import { trouverLien } from './lib/tiktok'
import { Analyser } from './composants/Analyser'
import { MesRecettes } from './composants/MesRecettes'

type Onglet = 'nouvelle' | 'mes-recettes'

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
  const [onglet, setOnglet] = useState<Onglet>(() => (location.hash === '#mes-recettes' ? 'mes-recettes' : 'nouvelle'))
  const [, forceRender] = useState(0)
  const depart = useMemo(lienDeDepart, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const stop = kit()?.onChange(() => forceRender((n) => n + 1))
    return () => { data.subscription.unsubscribe(); stop?.() }
  }, [])
  useEffect(() => {
    history.replaceState(null, '', onglet === 'mes-recettes' ? '#mes-recettes' : location.pathname + location.search)
  }, [onglet])

  const uid = session?.user.id ?? null
  const ia = useServeur(uid && `ia:${uid}`, sourcesDisponibles)
  const fiches = useServeur(uid && `fiches:${uid}`, listerFiches, { sujets: [SUJET] })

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
        {/* Les deux onglets restent montés : une analyse en cours n'est pas perdue en changeant d'onglet. */}
        <div hidden={onglet !== 'nouvelle'}>
          <Analyser sources={ia.donnees} erreurSources={ia.erreur} depart={depart} />
        </div>
        <div hidden={onglet !== 'mes-recettes'}>
          <MesRecettes fiches={fiches.donnees} erreur={fiches.erreur} pret={fiches.pret} />
        </div>
      </main>
    </div>
  )
}

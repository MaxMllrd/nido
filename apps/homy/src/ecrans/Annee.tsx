import { useEffect, useState } from 'react'
import { annee, euros, mois as moisDe, type Depense, type Portee, type Reel } from '../lib/budget'
import { chargerAnnee, type Etat } from '../lib/donnees'
import { theme } from '../themes'
import { NOMS_MOIS } from '../contexte'
import { Montant } from '../Montant'

// Nuances de vert, de la plus foncée (plus grosse part) à la plus claire.
const vert = (i: number) => `var(--vert-${(i % 7) + 1})`

type Annuel = { depenses: Depense[]; reels: Reel[] }

// Camembert : une part par thème, proportionnelle au budget annuel prévu.
function Camembert({ parts, total, choisi, survoler }: { parts: { theme: string; prevu: number }[]; total: number; choisi: string | null; survoler(t: string | null): void }) {
  let debut = 0
  const p = parts.find((x) => x.theme === choisi)
  return (
    <svg viewBox="0 0 42 42" className="camembert" onMouseLeave={() => survoler(null)} role="img" aria-label={`Répartition du budget annuel de ${euros(total)}`}>
      {parts.map((p, i) => {
        const part = (p.prevu / total) * 100
        // Un petit espace entre les parts ; circonférence de 100 grâce au rayon 15,915.
        const trait = Math.max(part - 0.6, 0.1)
        const el = (
          <circle key={p.theme} cx="21" cy="21" r="15.915" fill="none" className={`part${p.theme === choisi ? ' choisie' : ''}`}
            stroke={vert(i)} strokeWidth="7" strokeDasharray={`${trait} ${100 - trait}`} strokeDashoffset={25 - debut}
            onMouseEnter={() => survoler(p.theme)} onClick={() => survoler(p.theme === choisi ? null : p.theme)} />
        )
        debut += part
        return el
      })}
      <text x="21" y="20.5" textAnchor="middle" className="camembert-total">{euros(p ? p.prevu : total / 12)}</text>
      <text x="21" y="25" textAnchor="middle" className="camembert-sous">{p ? theme(p.theme).nom : 'par mois'}</text>
    </svg>
  )
}

// Le budget de l'année : répartition par thème, prévu lissé, réel à date et mois par mois.
// `donnees` permet à la démo locale de fournir l'année sans Supabase.
export function SectionAnnee({ etat, portee, an, donnees }: { etat: Etat; portee: Portee; an: number; donnees?: Annuel }) {
  const auj = new Date()
  const [annuel, setAnnuel] = useState<Annuel | null>(donnees ?? null)
  const [erreur, setErreur] = useState('')
  const [choisi, setChoisi] = useState<string | null>(null)

  useEffect(() => {
    if (donnees) return
    chargerAnnee(etat.foyer.id, an).then(setAnnuel).catch((e) => setErreur((e as Error).message))
  }, [etat, an, donnees])

  if (erreur) return <p className="erreur">{erreur}</p>
  if (!annuel) return <p className="muted">Chargement de l'année…</p>
  const a = annee(etat.categories, annuel.depenses, annuel.reels, portee, an, auj)
  const parts = a.themes.filter((t) => t.prevu > 0)
  const max = Math.max(a.lisse, ...a.mensuel.map((x) => x.reel), 1)
  const ecart = a.reelADate - a.prevuADate

  return (
    <section className="pile">
      {a.prevu === 0 ? (
        <>
        <h2 className="h2">Ce qu'on prévoit en {an}</h2>
        <p className="muted">Fixe les montants de tes catégories pour voir la répartition de l'année.</p>
        </>
      ) : (
        <div className="annuel">
          <div className="vedette pale">
            <span className="etiquette-vedette">Prévu en {an}</span>
            <Montant v={a.prevu} className="grand-chiffre" />
            <Camembert parts={parts} total={a.prevu} choisi={choisi} survoler={setChoisi} />
          </div>
          <div className="liste groupe">
            {parts.map((t, i) => (
              <div key={t.theme} className={`item${choisi === t.theme ? ' survol' : ''}`}
                onMouseEnter={() => setChoisi(t.theme)} onMouseLeave={() => setChoisi(null)}>
                <span className="av pastille" style={{ background: vert(i) }} />
                <span className="nom">{theme(t.theme).nom}<br />
                  <span className="sous">{euros(t.reel)} dépensés</span>
                </span>
                <span className="droite">{euros(t.prevu)}<br /><span className="sous">{Math.round((t.prevu / a.prevu) * 100)} %</span></span>
              </div>
            ))}
          </div>
        </div>
      )}

      {a.prevu > 0 && (
        <>
          <div className="vide bilan">
            <div className="ligne"><span className="muted">Lissé sur l'année</span><span>{euros(a.lisse)} / mois</span></div>
            <div className="ligne"><span className="muted">Réel à ce jour</span><span>{euros(a.reelADate)}</span></div>
            <div className="ligne"><span className="muted">Prévu à ce jour</span><span>{euros(a.prevuADate)}</span></div>
            <div className="ligne" style={{ color: ecart > 0 ? 'var(--h-danger)' : undefined }}>
              <span>{ecart > 0 ? 'Au-dessus du prévu' : 'Sous le prévu'}</span><span>{euros(Math.abs(ecart))}</span>
            </div>
          </div>
          <div className="graphe" role="img" aria-label={`Réel par mois comparé au prévu lissé de ${euros(a.lisse)}`}>
            <span className="ligne-lisse" style={{ bottom: `calc(20px + ${(a.lisse / max) * 140}px)` }} />
            {a.mensuel.map((x) => (
              <div key={x.m} className="colonne" title={`${NOMS_MOIS[x.m % 12]} : ${x.futur ? 'à venir' : euros(x.reel)}`}>
                <span className={x.futur ? 'baton futur' : `baton${x.reel > a.lisse ? ' depasse' : ''}`}
                  style={{ height: `${((x.futur ? a.lisse : x.reel) / max) * 100}%` }} />
                <small className={x.m === moisDe(auj) ? 'courant' : undefined}>{NOMS_MOIS[x.m % 12].slice(0, 1)}</small>
              </div>
            ))}
          </div>
          <div className="muted" style={{ fontSize: 13 }}>Barres : réel de chaque mois. Pointillés : prévu lissé ({euros(a.lisse)}).</div>
        </>
      )}
    </section>
  )
}

import { useEffect, useState } from 'react'
import { IconArrowLeft } from '@tabler/icons-react'
import { budgetMensuel, debutMois, euros, lireMontant, moisDe, type Reel } from '../lib/budget'
import { chargerAnnee, enregistrerReel } from '../lib/donnees'
import { NOMS_MOIS, type Ctx } from '../contexte'

// Les 12 mois d'une charge fixe : un champ par mois, vide = on garde l'estimation.
export function Reels({ etat, aller, recharger, id, an, donnees }: Ctx & { id: string; an: number; donnees?: Reel[] }) {
  const c = etat.categories.find((x) => x.id === id)
  const [reels, setReels] = useState<Reel[] | null>(donnees ?? null)
  const [valeurs, setValeurs] = useState<Record<number, string>>({})
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (donnees) return
    chargerAnnee(etat.foyer.id, an).then((a) => setReels(a.reels.filter((r) => r.categorie_id === id))).catch((e) => setMessage((e as Error).message))
  }, [etat, an, id, donnees]) // relu à chaque mise à jour du budget : on affiche toujours la valeur du serveur

  if (!c) return <p className="page muted">Cette catégorie n'existe plus.</p>
  const estime = c.periodicite === 'annuel' ? `${euros(c.montant)} / an` : euros(budgetMensuel(c))

  const enregistrer = async (m: number) => {
    const brut = (valeurs[m] ?? '').trim()
    const n = brut === '' ? null : brut === '0' ? 0 : lireMontant(brut)
    if (brut !== '' && n === null) return setMessage(`${NOMS_MOIS[m % 12]} : montant invalide, par exemple 92,40.`)
    try {
      await enregistrerReel(etat.foyer.id, c.id, m, n)
      setReels((l) => [...(l ?? []).filter((r) => moisDe(r.mois) !== m), ...(n === null ? [] : [{ categorie_id: c.id, mois: debutMois(m), montant: n }])])
      setMessage(`${NOMS_MOIS[m % 12]} enregistré`)
      await recharger()
    } catch (e) { setMessage((e as Error).message) }
  }

  return (
    <main className="page etroite">
      <div className="ligne">
        <button className="retour" aria-label="Retour" onClick={() => aller({ nom: 'budget' })}><IconArrowLeft size={18} /></button>
        <span className="muted">Vrais montants de {an}</span>
        <span style={{ width: 40 }} />
      </div>
      <h1 className="titre" style={{ fontSize: 'clamp(34px, 9vw, 46px)' }}>{c.nom}</h1>
      <p className="muted" style={{ margin: 0 }}>
        Estimation : {estime}. Laisse vide pour garder l'estimation.
        {c.periodicite === 'annuel' && ' Dès qu’un vrai montant est saisi, seuls les vrais montants comptent pour l’année.'}
      </p>
      {!reels && <p className="muted">Chargement…</p>}
      {reels && (
        <div className="liste">
          {Array.from({ length: 12 }, (_, i) => an * 12 + i).map((m) => {
            const r = reels.find((x) => moisDe(x.mois) === m)
            return (
              <label key={m} className="item" style={{ cursor: 'text' }}>
                <span style={{ width: 90 }}>{NOMS_MOIS[m % 12]}</span>
                <input inputMode="decimal" aria-label={`Vrai montant de ${NOMS_MOIS[m % 12]}`}
                  placeholder={c.periodicite === 'annuel' ? '—' : String(budgetMensuel(c)).replace('.', ',')}
                  value={valeurs[m] ?? (r ? String(r.montant).replace('.', ',') : '')}
                  onChange={(e) => setValeurs({ ...valeurs, [m]: e.target.value })}
                  onBlur={() => valeurs[m] !== undefined && enregistrer(m)}
                  style={{ marginLeft: 'auto', width: 110, textAlign: 'right', border: '1px solid var(--h-line)', borderRadius: 12, padding: '8px 10px', background: 'var(--h-surface)' }} />
                <span className="muted">€</span>
              </label>
            )
          })}
        </div>
      )}
      {message && <p className="muted" role="status">{message}</p>}
      <button className="bouton" style={{ background: 'none', color: 'var(--h-ink)', border: '1px solid var(--h-line)' }}
        onClick={() => aller({ nom: 'editer', id: c.id, portee: c.personne ?? 'commun' })}>Modifier la charge</button>
    </main>
  )
}

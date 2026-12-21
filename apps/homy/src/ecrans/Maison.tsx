import { IconArrowUpRight, IconBasket, IconBook2, IconBucketDroplet, IconHammer, IconSofa, IconToolsKitchen2, IconWallet, IconWashMachine } from '@tabler/icons-react'
import { euros, mois as moisDe, resume } from '../lib/budget'
import { nomMois, type Ctx } from '../contexte'
import { Montant } from '../Montant'

// Les rubriques de la maison ; seules celles qui ont un écran s'ouvrent, les autres arrivent une à une.
const BIENTOT = [
  { nom: 'Courses', Icone: IconBasket, couleur: 'menthe' },
  { nom: 'Repas', Icone: IconToolsKitchen2, couleur: 'glacier' },
  { nom: 'Recettes', Icone: IconBook2, couleur: 'rose' },
  { nom: 'Lessives', Icone: IconWashMachine, couleur: 'lilas' },
  { nom: 'Ménage', Icone: IconBucketDroplet, couleur: 'citron' },
  { nom: 'Travaux', Icone: IconHammer, couleur: 'sable' },
  { nom: 'Rangement', Icone: IconSofa, couleur: 'sauge' },
]

export function Maison({ etat, moi, aller }: Ctx) {
  const auj = new Date()
  const m = moisDe(auj)
  const r = resume(etat.categories, etat.depenses, 'commun', m, auj, etat.reels)

  return (
    <main className="page">
      <div className="muted" style={{ marginTop: 8 }}>Bonjour {moi.nom}</div>
      <h1 className="titre">{etat.foyer.nom}</h1>

      <div className="blocs">
      <button className="bloc grand vedette vert" onClick={() => aller({ nom: 'budget' })}>
        <span className="ligne"><span className="rond"><IconWallet size={18} stroke={1.6} /></span>
          <span className="fleche"><IconArrowUpRight size={20} stroke={1.4} /></span></span>
        <span className="nom">Budget</span>
        <span className="muted">{nomMois(m)}, budget commun</span>
        <span><Montant v={r.depense} className="grand-chiffre" /><span className="sur"> / {euros(r.budget)}</span></span>
        {r.budget > 0 && <span className={`barre${r.reste < 0 ? ' depasse' : ''}`}><i style={{ width: `${Math.min(100, (r.depense / r.budget) * 100)}%` }} /></span>}
        <small>{r.budget === 0 ? 'Fixe tes budgets pour commencer' : r.reste >= 0 ? `Il reste ${euros(r.reste)}` : `Dépassé de ${euros(-r.reste)}`}</small>
      </button>
        {BIENTOT.map(({ nom, Icone, couleur }) => (
          <div key={nom} className="bloc bientot" aria-label={`${nom}, bientôt`}>
            <span className={`rond c-${couleur}`}><Icone size={18} stroke={1.6} /></span>
            <span className="nom">{nom}</span>
            <small className="etiquette">Bientôt</small>
          </div>
        ))}
      </div>
    </main>
  )
}

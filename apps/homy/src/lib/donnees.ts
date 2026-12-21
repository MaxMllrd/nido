// Lecture et écriture dans Supabase (tables homy_*, protégées par RLS ; voir la migration homy_budget).
import { supabase } from './supabase'
import { debutMois, type Categorie, type Depense, type Reel } from './budget'

export type Foyer = { id: string; user_id: string; nom: string }
export type Membre = { user_id: string; nom: string }
export type Groupe = { id: string; nom: string }

export type Etat = {
  foyer: Foyer
  categories: Categorie[]
  depenses: Depense[] // mois affiché et mois précédent
  cagnottes: Record<string, number> // total versé par cagnotte, depuis le début
  reels: Reel[] // vrais montants des charges fixes, depuis janvier de l'année du mois précédent
  membres: Membre[]
  partageGroupe: string | null
}

const ok = <T,>({ data, error }: { data: T | null; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message)
  return data as T
}
const nombres = <T extends { montant: unknown }>(l: T[]) => l.map((x) => ({ ...x, montant: Number(x.montant) }))

// shortcut: on prend le plus ancien foyer visible (le sien ou celui partagé) ; un choix de foyer viendra si besoin.
export async function chargerFoyer(): Promise<Foyer | null> {
  const l = ok(await supabase.from('homy_foyers').select('id,user_id,nom').order('cree_le').limit(1))
  return l[0] ?? null
}

export async function charger(foyer: Foyer, m: number, moi: Membre): Promise<Etat> {
  const [cats, deps, partages, reels] = await Promise.all([
    supabase.from('homy_categories').select('*').eq('foyer_id', foyer.id).order('ordre'),
    supabase.from('homy_depenses').select('id,foyer_id,categorie_id,montant,le,paye_par,note').eq('foyer_id', foyer.id)
      .gte('le', debutMois(m - 1)).lt('le', debutMois(m + 1)).order('le', { ascending: false }).order('cree_le', { ascending: false }),
    supabase.from('core_partages').select('groupe_id').eq('ressource_type', 'homy_foyer').eq('ressource_id', foyer.id)
      .not('groupe_id', 'is', null).limit(1),
    supabase.from('homy_reels').select('categorie_id,mois,montant').eq('foyer_id', foyer.id)
      .gte('mois', debutMois(Math.floor((m - 1) / 12) * 12)).lt('mois', debutMois(m + 1)),
  ])
  const categories = nombres(ok(cats)) as Categorie[]
  const ids = categories.filter((c) => c.genre === 'cagnotte').map((c) => c.id)
  const verse = ids.length
    ? ok(await supabase.from('homy_depenses').select('categorie_id,montant').in('categorie_id', ids))
    : []
  const cagnottes: Record<string, number> = {}
  for (const v of verse as { categorie_id: string; montant: number }[]) cagnottes[v.categorie_id] = (cagnottes[v.categorie_id] ?? 0) + Number(v.montant)

  const partageGroupe = (ok(partages) as { groupe_id: string }[])[0]?.groupe_id ?? null
  let membres: Membre[] = [moi]
  if (partageGroupe) {
    const l = ok(await supabase.rpc('core_membres_du_groupe', { p_groupe: partageGroupe })) as Membre[]
    if (l.length) membres = l.map((x) => (x.user_id === moi.user_id ? moi : { user_id: x.user_id, nom: x.nom }))
  }
  // La propriétaire du foyer reste dans la liste même si elle a quitté le groupe.
  if (!membres.some((x) => x.user_id === foyer.user_id)) membres.unshift({ user_id: foyer.user_id, nom: 'Propriétaire' })
  return { foyer, categories, depenses: nombres(ok(deps)) as Depense[], cagnottes, reels: nombres(ok(reels)) as Reel[], membres, partageGroupe }
}

type NouvelleCategorie = Omit<Categorie, 'id' | 'foyer_id' | 'archivee' | 'ordre'>

const commun = (nom: string, genre: Categorie['genre'], icone: string, couleur: string, theme: string, extra: Partial<Categorie> = {}) =>
  ({ nom, genre, icone, couleur, theme, portee: 'commun', personne: null, montant: 0, periodicite: 'mensuel', jour: null, ...extra }) as NouvelleCategorie

// Les listes de départ ; chacun ajoute, renomme ou archive ensuite dans les réglages.
export const CATEGORIES_COMMUNES: NouvelleCategorie[] = [
  commun('Courses', 'variable', 'shopping-bag', 'peche', 'alimentation'),
  commun('Eau', 'fixe', 'droplet', 'glacier', 'energie', { jour: 10 }),
  commun('Électricité', 'fixe', 'bolt', 'citron', 'energie', { jour: 12 }),
  commun('Internet', 'fixe', 'wifi', 'glacier', 'abonnements', { jour: 5 }),
  commun('Frais bancaires Boursorama', 'fixe', 'building-bank', 'sable', 'banque', { jour: 1 }),
  commun('Nourriture chat', 'variable', 'cat', 'menthe', 'animaux'),
  commun('Litière chat', 'variable', 'cat', 'menthe', 'animaux'),
  commun('Spotify', 'fixe', 'music', 'sauge', 'abonnements', { jour: 1 }),
  commun('IPTV', 'fixe', 'device-tv', 'lilas', 'abonnements', { jour: 1 }),
  commun('Assurance habitation', 'fixe', 'home-shield', 'sable', 'logement', { jour: 5 }),
  commun('Taxe foncière', 'fixe', 'home', 'sable', 'logement', { periodicite: 'annuel' }),
  commun('Amazon Prime', 'fixe', 'package', 'peche', 'abonnements', { jour: 1 }),
  commun('Crédit', 'fixe', 'key', 'sable', 'banque', { jour: 5 }),
  commun('Épargne fonds d’urgence', 'cagnotte', 'pig-money', 'sauge', 'epargne'),
  commun('Vacances', 'cagnotte', 'beach', 'glacier', 'loisirs'),
  commun('Sorties', 'variable', 'glass-full', 'lilas', 'loisirs'),
  commun('Autres', 'variable', 'dots', 'sable', 'autres'),
]

const perso = (nom: string, genre: Categorie['genre'], icone: string, couleur: string, theme: string, jour: number | null = null) =>
  ({ ...commun(nom, genre, icone, couleur, theme, { jour }), portee: 'perso' }) as NouvelleCategorie

export const CATEGORIES_PERSO: NouvelleCategorie[] = [
  perso('Assurance voiture', 'fixe', 'car', 'glacier', 'transport', 5),
  perso('Essence', 'variable', 'gas-station', 'peche', 'transport'),
  perso('Téléphone', 'fixe', 'device-mobile', 'lilas', 'abonnements', 5),
  perso('Transports', 'variable', 'bus', 'glacier', 'transport'),
  perso('Frais bancaires', 'fixe', 'building-bank', 'sable', 'banque', 1),
  perso('Sport', 'fixe', 'barbell', 'menthe', 'loisirs', 1),
  perso('Abonnement PS Store', 'fixe', 'device-gamepad-2', 'lilas', 'abonnements', 1),
  perso('Abonnement autre', 'fixe', 'repeat', 'sauge', 'abonnements', 1),
  perso('Cigarettes', 'variable', 'smoking', 'rose', 'autres'),
  perso('Crédit', 'fixe', 'key', 'sable', 'banque', 5),
]

export async function ajouterCategories(foyer: string, l: NouvelleCategorie[], personne: string | null, depart = 0) {
  const lignes = l.map((c, i) => ({ ...c, foyer_id: foyer, personne: c.portee === 'perso' ? personne : null, ordre: depart + i }))
  ok(await supabase.from('homy_categories').insert(lignes))
}

export async function creerFoyer(moi: string) {
  const f = ok(await supabase.from('homy_foyers').insert({ nom: 'Notre foyer' }).select('id').single()) as { id: string }
  await ajouterCategories(f.id, CATEGORIES_COMMUNES, null)
  await ajouterCategories(f.id, CATEGORIES_PERSO, moi, 100)
}

export async function enregistrerCategorie(c: Partial<Categorie> & { foyer_id: string }) {
  const { id, foyer_id, ...champs } = c
  if (id) ok(await supabase.from('homy_categories').update(champs).eq('id', id))
  else ok(await supabase.from('homy_categories').insert({ foyer_id, ...champs }))
}

export async function enregistrerDepense(d: Omit<Depense, 'id'> & { id?: string }) {
  const { id, foyer_id, ...champs } = d
  if (id) ok(await supabase.from('homy_depenses').update(champs).eq('id', id))
  else ok(await supabase.from('homy_depenses').insert({ foyer_id, ...champs }))
}

export async function supprimerDepense(id: string) {
  ok(await supabase.from('homy_depenses').delete().eq('id', id))
}

export async function renommerFoyer(id: string, nom: string) {
  ok(await supabase.from('homy_foyers').update({ nom }).eq('id', id))
}

export async function mesGroupes(): Promise<Groupe[]> {
  return ok(await supabase.from('core_groupes').select('id,nom').order('cree_le')) as Groupe[]
}

export async function partager(foyer: string, groupe: string) {
  ok(await supabase.rpc('core_partager', { p_type: 'homy_foyer', p_id: foyer, p_groupe: groupe, p_droit: 'ecriture' }))
}

// Toute l'année civile, pour le tableau de bord.
export async function chargerAnnee(foyer: string, an: number) {
  const [deps, reels] = await Promise.all([
    supabase.from('homy_depenses').select('id,foyer_id,categorie_id,montant,le,paye_par,note').eq('foyer_id', foyer)
      .gte('le', debutMois(an * 12)).lt('le', debutMois(an * 12 + 12)),
    supabase.from('homy_reels').select('categorie_id,mois,montant').eq('foyer_id', foyer)
      .gte('mois', debutMois(an * 12)).lt('mois', debutMois(an * 12 + 12)),
  ])
  return { depenses: nombres(ok(deps)) as Depense[], reels: nombres(ok(reels)) as Reel[] }
}

// Vrai montant d'une charge pour un mois ; null l'efface (on revient à l'estimation).
export async function enregistrerReel(foyer: string, categorie: string, m: number, montant: number | null) {
  const mois = debutMois(m)
  if (montant === null) ok(await supabase.from('homy_reels').delete().eq('categorie_id', categorie).eq('mois', mois))
  else ok(await supabase.from('homy_reels').upsert({ foyer_id: foyer, categorie_id: categorie, mois, montant }, { onConflict: 'categorie_id,mois' }))
}

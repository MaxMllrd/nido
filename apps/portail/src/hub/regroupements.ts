import type { App } from './portail';

/**
 * Regroupements de l'accueil (demande de Max, 23/12) : pour alléger « Mes applis », certaines applis sont
 * présentées ensemble sous une seule vignette. Les applis elles-mêmes ne changent pas : la vignette ouvre
 * chacune à son adresse habituelle (tous les anciens liens marchent). Homy et Banque restent seules.
 */
export type Regroupement = {
  id: string;
  nom: string;
  icone: string;
  description: string;
  categorie: string;
  couleur: string;
  couleurClaire: string;
  /** Applis du regroupement, dans l'ordre des onglets, avec le nom court de chaque onglet. */
  membres: { id: string; onglet: string }[];
};

export const REGROUPEMENTS: Regroupement[] = [
  {
    id: 'atelier',
    nom: 'Atelier',
    icone: '🛠️',
    description: 'Menuiserie et garage : tes meubles avec dIAy, ta voiture ou ta moto avec Auto dIAg.',
    categorie: 'bricolage',
    couleur: '#9a5b1f',
    couleurClaire: '#f6ead9',
    membres: [
      { id: 'menuiserie', onglet: 'Menuiserie' },
      { id: 'mecanique', onglet: 'Garage' },
    ],
  },
  {
    id: 'detente',
    nom: 'Détente',
    icone: '🎲',
    description: 'Jouer à deux, progresser en anglais en s’amusant, préparer une balade.',
    categorie: 'loisirs',
    couleur: '#6d4bd8',
    couleurClaire: '#efeafd',
    membres: [
      { id: 'jeux', onglet: 'Jouer' },
      { id: 'anglais', onglet: 'Anglais' },
      { id: 'loisirs', onglet: 'Balades' },
    ],
  },
  {
    id: 'cuisine',
    nom: 'Cuisine',
    icone: '🍳',
    description: 'Tes recettes, de la vidéo à l’assiette, et la liste de courses du foyer.',
    categorie: 'maison',
    couleur: '#d9480f',
    couleurClaire: '#fdeee6',
    membres: [
      { id: 'recettes', onglet: 'Recettes' },
      { id: 'courses', onglet: 'Courses' },
    ],
  },
];

export type Vignette<T> = { type: 'app'; app: T } | { type: 'groupe'; groupe: Regroupement; apps: T[] };

/**
 * Remplace les applis d'un regroupement par une seule vignette, placée là où était la première d'entre elles.
 * Seules les applis visibles comptent : un regroupement dont toutes les applis sont masquées disparaît.
 */
export function regrouper<T extends Pick<App, 'id'>>(apps: T[], groupes: Regroupement[] = REGROUPEMENTS): Vignette<T>[] {
  const groupeDe = new Map(groupes.flatMap((g) => g.membres.map((m) => [m.id, g] as const)));
  const sortie: Vignette<T>[] = [];
  const places = new Map<string, Vignette<T> & { type: 'groupe' }>();
  for (const app of apps) {
    const g = groupeDe.get(app.id);
    if (!g) {
      sortie.push({ type: 'app', app });
      continue;
    }
    let v = places.get(g.id);
    if (!v) {
      v = { type: 'groupe', groupe: g, apps: [] };
      places.set(g.id, v);
      sortie.push(v);
    }
    v.apps.push(app);
  }
  // Onglets dans l'ordre voulu par le regroupement.
  for (const v of places.values()) {
    const rang = (id: string) => v.groupe.membres.findIndex((m) => m.id === id);
    v.apps.sort((a, b) => rang(a.id) - rang(b.id));
  }
  return sortie;
}

export const regroupement = (id: string) => REGROUPEMENTS.find((g) => g.id === id);
export const ongletDe = (g: Regroupement, appId: string) => g.membres.find((m) => m.id === appId)?.onglet ?? appId;

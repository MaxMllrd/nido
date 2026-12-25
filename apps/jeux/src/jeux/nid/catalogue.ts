/** Tout ce qui existe dans Notre nid : besoins, compétences, métiers, caractères, meubles et ce qu'on peut en faire. */

export const FAIM = 0, ENERGIE = 1, HYGIENE = 2, VESSIE = 3, FUN = 4, SOCIAL = 5
export const BESOINS = [
  { nom: 'Faim', emoji: '🍽️', baisse: 0.12 },
  { nom: 'Énergie', emoji: '😴', baisse: 0.085 },
  { nom: 'Hygiène', emoji: '🫧', baisse: 0.075 },
  { nom: 'Vessie', emoji: '🚽', baisse: 0.16 },
  { nom: 'Fun', emoji: '🎈', baisse: 0.1 },
  { nom: 'Social', emoji: '💬', baisse: 0.07 },
]

export const CUISINE = 0, FORME = 1, LOGIQUE = 2, CREATIVITE = 3, CHARISME = 4, BRICOLAGE = 5
export const COMPETENCES = [
  { nom: 'Cuisine', emoji: '🍳' }, { nom: 'Forme', emoji: '💪' }, { nom: 'Logique', emoji: '🧠' },
  { nom: 'Créativité', emoji: '🎨' }, { nom: 'Charisme', emoji: '✨' }, { nom: 'Bricolage', emoji: '🔧' },
]
export const NIVEAU_MAX = 10
/** Il faut 80, puis 160, puis 240… points pour passer au niveau suivant. */
export const niveauDe = (xp: number) => Math.min(NIVEAU_MAX, Math.floor((Math.sqrt(1 + xp / 10) - 1) / 2))
export const xpPour = (n: number) => 40 * n * (n + 1)

/* ---------- Caractères : chacun en choisit deux ---------- */
export type Trait = { id: string; nom: string; emoji: string; effet: string; baisse?: Partial<Record<number, number>>; xp?: Partial<Record<number, number>>; tendre?: number; fun?: number }
export const TRAITS: Trait[] = [
  { id: 'gourmand', nom: 'Gourmandise', emoji: '🧁', effet: 'La faim vient vite, mais la cuisine s’apprend mieux.', baisse: { [FAIM]: 1.25 }, xp: { [CUISINE]: 1.5 } },
  { id: 'sport', nom: 'Énergie à revendre', emoji: '⚡', effet: 'Se fatigue moins, progresse en forme.', baisse: { [ENERGIE]: 0.8 }, xp: { [FORME]: 1.5 } },
  { id: 'curieux', nom: 'Curiosité', emoji: '🔭', effet: 'Progresse vite en logique.', xp: { [LOGIQUE]: 1.6 } },
  { id: 'artiste', nom: 'Âme d’artiste', emoji: '🎨', effet: 'Progresse vite en créativité.', xp: { [CREATIVITE]: 1.6 } },
  { id: 'bricoleur', nom: 'Mains en or', emoji: '🛠️', effet: 'Progresse vite en bricolage.', xp: { [BRICOLAGE]: 1.6 } },
  { id: 'social', nom: 'Contact facile', emoji: '🗣️', effet: 'Progresse en charisme, mais supporte mal la solitude.', baisse: { [SOCIAL]: 1.3 }, xp: { [CHARISME]: 1.6 } },
  { id: 'tendre', nom: 'Cœur tendre', emoji: '💗', effet: 'Les moments tendres comptent davantage.', tendre: 1.5 },
  { id: 'soigne', nom: 'Soin de soi', emoji: '🧼', effet: 'Reste propre plus longtemps.', baisse: { [HYGIENE]: 0.65 } },
  { id: 'zen', nom: 'Calme', emoji: '🍃', effet: 'S’ennuie moins vite.', baisse: { [FUN]: 0.7 } },
  { id: 'solitaire', nom: 'Jardin secret', emoji: '🌙', effet: 'A peu besoin de compagnie.', baisse: { [SOCIAL]: 0.5 } },
]
export const TRAIT = Object.fromEntries(TRAITS.map((t) => [t.id, t]))

/* ---------- Métiers ---------- */
export type Piste = { id: string; nom: string; emoji: string; comp: number; debut: number; fin: number; postes: [nom: string, salaire: number][] }
export const PISTES: Piste[] = [
  { id: 'resto', nom: 'Restauration', emoji: '🧑‍🍳', comp: CUISINE, debut: 10, fin: 17, postes: [['À la plonge', 90], ['Aide en cuisine', 130], ['Second de cuisine', 190], ['Chef de cuisine', 270], ['Table étoilée', 390], ['Légende des fourneaux', 560]] },
  { id: 'labo', nom: 'Laboratoire', emoji: '🔬', comp: LOGIQUE, debut: 9, fin: 16, postes: [['Lavage d’éprouvettes', 95], ['Assistance de labo', 140], ['Recherche', 205], ['Direction de recherche', 290], ['Grande découverte', 410], ['Prix de la science', 580]] },
  { id: 'art', nom: 'Atelier d’art', emoji: '🖼️', comp: CREATIVITE, debut: 11, fin: 17, postes: [['Mélange de peintures', 85], ['Illustration', 130], ['Première exposition', 200], ['Artiste en vue', 285], ['Galerie à son nom', 400], ['Au musée', 570]] },
  { id: 'club', nom: 'Club de sport', emoji: '🏅', comp: FORME, debut: 8, fin: 14, postes: [['Gonflage des ballons', 90], ['Accueil du club', 130], ['Coaching', 190], ['Équipe régionale', 280], ['Équipe nationale', 400], ['Médaille d’or', 565]] },
  { id: 'scene', nom: 'Spectacle', emoji: '🎤', comp: CHARISME, debut: 14, fin: 21, postes: [['Vente de billets', 90], ['Première partie', 135], ['Chronique radio', 200], ['Tête d’affiche', 290], ['Tournée complète', 415], ['Star de la scène', 590]] },
  { id: 'chantier', nom: 'Construction', emoji: '🏗️', comp: BRICOLAGE, debut: 7, fin: 14, postes: [['Tri des vis', 95], ['Aide de chantier', 140], ['Menuiserie', 200], ['Conduite de travaux', 285], ['Architecture', 400], ['Tours et ponts', 570]] },
]
export const PISTE = Object.fromEntries(PISTES.map((p) => [p.id, p]))

/* ---------- Actions ---------- */
export type Pose = 'debout' | 'assis' | 'couche' | 'eau' | 'court'
export type DefAction = {
  nom: string; emoji: string
  /** Durée en minutes du jeu. */
  min: number
  /** Effet par minute sur les besoins. */
  b?: Partial<Record<number, number>>
  xp?: number
  /** S'arrête quand ce besoin est plein. */
  plein?: number
  /** Cherche une place assise à proximité (télé). */
  assise?: boolean
  pose?: Pose
  /** Sans courant, impossible. */
  elec?: boolean
  cout?: number
  /** Niveau de compétence minimum. */
  niveau?: number
  /** Faire cette activité au même endroit rapproche. */
  ensemble?: boolean
  /** L'autonomie n'y pense pas toute seule. */
  jamaisSeul?: boolean
}
export const ACTIONS: Record<string, DefAction> = {
  dormir: { nom: 'Dormir', emoji: '💤', min: 600, plein: ENERGIE, b: { [ENERGIE]: 0.24 }, pose: 'couche', ensemble: true },
  dormirbien: { nom: 'Dormir comme un loir', emoji: '💤', min: 600, plein: ENERGIE, b: { [ENERGIE]: 0.31 }, pose: 'couche', ensemble: true },
  sieste: { nom: 'Faire une sieste', emoji: '😪', min: 90, plein: ENERGIE, b: { [ENERGIE]: 0.2 }, pose: 'couche' },
  grignoter: { nom: 'Grignoter', emoji: '🍪', min: 12, plein: FAIM, b: { [FAIM]: 2.4 }, cout: 4 },
  cuisiner: { nom: 'Cuisiner un bon plat', emoji: '🍳', min: 35, b: { [FUN]: 0.15 }, xp: CUISINE, elec: true, cout: 12 },
  griller: { nom: 'Faire des grillades', emoji: '🍢', min: 30, b: { [FUN]: 0.5 }, xp: CUISINE, cout: 14 },
  manger: { nom: 'Manger', emoji: '🍽️', min: 22, plein: FAIM, b: { [FAIM]: 3.4 }, pose: 'assis', ensemble: true },
  toilettes: { nom: 'Aller aux toilettes', emoji: '🚽', min: 8, plein: VESSIE, b: { [VESSIE]: 14 }, pose: 'assis' },
  douche: { nom: 'Prendre une douche', emoji: '🚿', min: 22, plein: HYGIENE, b: { [HYGIENE]: 4.8 }, pose: 'eau' },
  bain: { nom: 'Prendre un bain moussant', emoji: '🛁', min: 45, b: { [HYGIENE]: 2.6, [FUN]: 0.7, [ENERGIE]: 0.1 }, pose: 'eau' },
  mains: { nom: 'Se débarbouiller', emoji: '🧼', min: 8, plein: HYGIENE, b: { [HYGIENE]: 2.2 } },
  tele: { nom: 'Regarder la télé', emoji: '📺', min: 90, b: { [FUN]: 0.6, [ENERGIE]: 0.04 }, elec: true, assise: true, ensemble: true },
  film: { nom: 'Regarder un film romantique', emoji: '🎬', min: 110, b: { [FUN]: 0.55 }, elec: true, assise: true, ensemble: true },
  asseoir: { nom: 'S’asseoir', emoji: '🪑', min: 40, b: { [ENERGIE]: 0.12, [FUN]: 0.05 }, pose: 'assis', ensemble: true },
  lire: { nom: 'Lire un roman', emoji: '📖', min: 70, b: { [FUN]: 0.45 }, xp: LOGIQUE },
  recettes: { nom: 'Étudier des recettes', emoji: '📗', min: 60, xp: CUISINE },
  manuel: { nom: 'Lire un manuel de bricolage', emoji: '📘', min: 60, xp: BRICOLAGE },
  jouer: { nom: 'Jouer à un jeu vidéo', emoji: '🎮', min: 80, b: { [FUN]: 0.8 }, elec: true, pose: 'assis' },
  programmer: { nom: 'Programmer', emoji: '💻', min: 90, b: { [FUN]: -0.03 }, xp: LOGIQUE, elec: true, pose: 'assis' },
  ecrire: { nom: 'Écrire une nouvelle (à vendre)', emoji: '✍️', min: 180, b: { [FUN]: 0.05 }, xp: CREATIVITE, elec: true, pose: 'assis', niveau: 2, jamaisSeul: true },
  peindre: { nom: 'Peindre un tableau (à vendre)', emoji: '🖌️', min: 120, b: { [FUN]: 0.25 }, xp: CREATIVITE, cout: 10, jamaisSeul: true },
  guitare: { nom: 'Jouer de la guitare', emoji: '🎸', min: 60, b: { [FUN]: 0.5 }, xp: CREATIVITE },
  courir: { nom: 'Courir', emoji: '🏃', min: 60, b: { [ENERGIE]: -0.2, [HYGIENE]: -0.4, [FUN]: 0.2 }, xp: FORME, elec: true, pose: 'court' },
  yoga: { nom: 'Faire du yoga', emoji: '🧘', min: 45, b: { [FUN]: 0.35, [HYGIENE]: -0.1 }, xp: FORME, ensemble: true },
  parler: { nom: 'S’entraîner devant le miroir', emoji: '🪞', min: 50, b: { [FUN]: 0.1 }, xp: CHARISME },
  bricoler: { nom: 'Fabriquer un objet (à vendre)', emoji: '🪚', min: 110, b: { [HYGIENE]: -0.12 }, xp: BRICOLAGE, cout: 10, jamaisSeul: true },
  danser: { nom: 'Danser', emoji: '💃', min: 45, b: { [FUN]: 0.9, [ENERGIE]: -0.08 }, elec: true, pose: 'court', ensemble: true },
  dames: { nom: 'Jouer aux dames', emoji: '♟️', min: 60, b: { [FUN]: 0.45 }, xp: LOGIQUE, pose: 'assis', ensemble: true },
  bulles: { nom: 'Se prélasser dans les bulles', emoji: '🫧', min: 60, b: { [FUN]: 0.9, [HYGIENE]: 0.8, [ENERGIE]: 0.05 }, elec: true, pose: 'eau', ensemble: true },
  arroser: { nom: 'S’occuper du potager', emoji: '🪴', min: 25, b: { [FUN]: 0.4, [HYGIENE]: -0.2 } },
  recolter: { nom: 'Récolter les légumes', emoji: '🥕', min: 15, b: { [FUN]: 0.6 } },
  caresser: { nom: 'Caresser', emoji: '🐾', min: 20, b: { [FUN]: 0.8, [SOCIAL]: 1.2 } },
  gamelle: { nom: 'Remplir la gamelle', emoji: '🥣', min: 6, cout: 5 },
  reparer: { nom: 'Réparer', emoji: '🔧', min: 40, b: { [FUN]: -0.1 }, xp: BRICOLAGE },
  eponger: { nom: 'Éponger', emoji: '🧽', min: 10, b: { [HYGIENE]: -0.1 } },
  jeter: { nom: 'Débarrasser', emoji: '🧹', min: 5 },
}

/** Gestes vers l'autre. `demande` : l'autre accepte ou refuse. Les seuils portent sur la complicité et la tendresse. */
export type DefGeste = { nom: string; emoji: string; min: number; demande?: boolean; ami: number; amour: number; amiMin?: number; amourMin?: number; social: number; fun?: number; energie?: number; xp?: number; pose?: Pose }
export const GESTES: Record<string, DefGeste> = {
  discuter: { nom: 'Discuter', emoji: '💬', min: 20, ami: 3, amour: 0, social: 1.6, xp: CHARISME },
  plaisanter: { nom: 'Raconter une blague', emoji: '😂', min: 10, ami: 3, amour: 0, social: 1.5, fun: 1.5 },
  compliment: { nom: 'Faire un compliment', emoji: '🌟', min: 6, ami: 2, amour: 1.5, social: 2 },
  masser: { nom: 'Masser les épaules', emoji: '💆', min: 20, demande: true, ami: 3, amour: 2, social: 1.5, energie: 0.4, amiMin: 20 },
  calin: { nom: 'Faire un câlin', emoji: '🤗', min: 10, demande: true, ami: 3, amour: 4, social: 3, fun: 0.8, amiMin: 15 },
  flirter: { nom: 'Flirter', emoji: '😏', min: 10, demande: true, ami: 0, amour: 5, social: 2, fun: 1 },
  slow: { nom: 'Danser un slow', emoji: '🕺', min: 30, demande: true, ami: 2, amour: 6, social: 1.5, fun: 1.2, amourMin: 20, pose: 'court' },
  bisou: { nom: 'Embrasser', emoji: '😘', min: 6, demande: true, ami: 1, amour: 6, social: 4, fun: 1.5, amourMin: 25 },
  couple: { nom: 'Proposer de sortir ensemble', emoji: '💘', min: 12, demande: true, ami: 5, amour: 10, social: 3, fun: 2, amourMin: 45 },
  mariage: { nom: 'Demander en mariage', emoji: '💍', min: 20, demande: true, ami: 10, amour: 15, social: 3, fun: 3, amourMin: 80, amiMin: 60 },
  excuses: { nom: 'S’excuser', emoji: '🕊️', min: 10, ami: 2, amour: 0, social: 1 },
}
export const STATUTS = ['Colocs', 'En couple', 'Mariés']

/* ---------- Meubles ---------- */
/** Boîte en cases : x, y, z, largeur, profondeur, hauteur, couleur. « * » = la couleur choisie. */
export type Boite = [x: number, y: number, z: number, l: number, p: number, h: number, c: string]
export type Meuble = {
  id: string; nom: string; prix: number; l: number; p: number; cat: string; emoji: string
  boites: Boite[]
  /** Où se mettent les gens (repère du meuble, tourné vers +y). Vide : on reste debout à côté. */
  places?: [x: number, y: number, z: number][]
  actions: string[]
  /** Points d'ambiance de la maison. */
  deco?: number
  plat?: boolean
  /** Peut tomber en panne. */
  fragile?: boolean
  lumiere?: boolean
  teintes?: string[]
}
const BOIS = '#b07a4a', BOIS2 = '#8a5a34', BLANC = '#f4f1ea', GRIS = '#b8bfca', NOIR = '#2d3140', EAU = '#8fd3f0'
const TISSUS = ['#6f8fd8', '#d9736b', '#6fae7f', '#d8a84e', '#9a7bd0', '#8b8f9c']
export const CATEGORIES = ['Confort', 'Cuisine', 'Salle de bain', 'Loisirs', 'Travail', 'Décor', 'Jardin']
export const MEUBLES: Meuble[] = [
  // Confort
  { id: 'lit', nom: 'Lit simple', prix: 280, l: 1, p: 2, cat: 'Confort', emoji: '🛏️', actions: ['dormir', 'sieste'], places: [[0.5, 1, 0.42]], teintes: TISSUS,
    boites: [[0.06, 0.02, 0, 0.88, 0.1, 0.8, BOIS2], [0.06, 0.12, 0, 0.88, 1.8, 0.24, BOIS], [0.1, 0.14, 0.24, 0.8, 1.74, 0.14, BLANC], [0.22, 0.2, 0.38, 0.56, 0.34, 0.09, '#ffffff'], [0.08, 0.72, 0.36, 0.84, 1.18, 0.07, '*']] },
  { id: 'litdouble', nom: 'Lit double', prix: 650, l: 2, p: 2, cat: 'Confort', emoji: '🛌', actions: ['dormir', 'sieste'], places: [[0.52, 1, 0.42], [1.48, 1, 0.42]], teintes: TISSUS,
    boites: [[0.06, 0.02, 0, 1.88, 0.1, 0.85, BOIS2], [0.06, 0.12, 0, 1.88, 1.8, 0.24, BOIS], [0.1, 0.14, 0.24, 1.8, 1.74, 0.14, BLANC], [0.22, 0.2, 0.38, 0.6, 0.34, 0.09, '#ffffff'], [1.18, 0.2, 0.38, 0.6, 0.34, 0.09, '#ffffff'], [0.08, 0.72, 0.36, 1.84, 1.18, 0.07, '*']] },
  { id: 'litnuage', nom: 'Lit nuage', prix: 1700, l: 2, p: 2, cat: 'Confort', emoji: '☁️', deco: 3, actions: ['dormirbien', 'sieste'], places: [[0.52, 1, 0.52], [1.48, 1, 0.52]], teintes: TISSUS,
    boites: [[0.02, 0.02, 0, 1.96, 0.16, 1.15, '*'], [0.04, 0.18, 0.06, 1.92, 1.78, 0.26, '#e9e2f5'], [0.08, 0.18, 0.32, 1.84, 1.74, 0.18, '#ffffff'], [0.2, 0.24, 0.5, 0.66, 0.4, 0.13, '#fff7fb'], [1.14, 0.24, 0.5, 0.66, 0.4, 0.13, '#fff7fb'], [0.06, 0.76, 0.48, 1.88, 1.18, 0.09, '*']] },
  { id: 'canape', nom: 'Canapé', prix: 420, l: 2, p: 1, cat: 'Confort', emoji: '🛋️', actions: ['asseoir', 'sieste'], places: [[0.56, 0.56, 0.36], [1.44, 0.56, 0.36]], teintes: TISSUS,
    boites: [[0.04, 0.06, 0, 1.92, 0.24, 0.82, '*'], [0.04, 0.3, 0, 0.2, 0.62, 0.55, '*'], [0.24, 0.3, 0, 1.52, 0.6, 0.34, '*'], [1.76, 0.3, 0, 0.2, 0.62, 0.55, '*']] },
  { id: 'fauteuil', nom: 'Fauteuil', prix: 220, l: 1, p: 1, cat: 'Confort', emoji: '💺', actions: ['asseoir'], places: [[0.5, 0.56, 0.36]], teintes: TISSUS,
    boites: [[0.08, 0.08, 0, 0.84, 0.22, 0.82, '*'], [0.08, 0.3, 0, 0.16, 0.6, 0.54, '*'], [0.24, 0.3, 0, 0.52, 0.58, 0.34, '*'], [0.76, 0.3, 0, 0.16, 0.6, 0.54, '*']] },
  // Cuisine
  { id: 'frigo', nom: 'Réfrigérateur', prix: 450, l: 1, p: 1, cat: 'Cuisine', emoji: '🧊', actions: ['grignoter'],
    boites: [[0.08, 0.06, 0, 0.84, 0.8, 0.78, '#dfe6ee'], [0.08, 0.06, 0.8, 0.84, 0.8, 0.72, '#e9eff5'], [0.74, 0.86, 0.42, 0.07, 0.05, 0.3, GRIS], [0.74, 0.86, 0.88, 0.07, 0.05, 0.3, GRIS]] },
  { id: 'cuisiniere', nom: 'Cuisinière', prix: 380, l: 1, p: 1, cat: 'Cuisine', emoji: '🍳', actions: ['cuisiner'], fragile: true,
    boites: [[0.04, 0.06, 0, 0.92, 0.84, 0.86, '#d3d9e1'], [0.18, 0.9, 0.18, 0.64, 0.03, 0.36, NOIR], [0.14, 0.2, 0.86, 0.28, 0.24, 0.03, NOIR], [0.56, 0.2, 0.86, 0.28, 0.24, 0.03, NOIR], [0.14, 0.56, 0.86, 0.28, 0.24, 0.03, NOIR], [0.56, 0.56, 0.86, 0.28, 0.24, 0.03, NOIR]] },
  { id: 'plan', nom: 'Plan de travail', prix: 110, l: 1, p: 1, cat: 'Cuisine', emoji: '🔪', deco: 1, actions: [], teintes: ['#7fa89a', '#c98b6b', '#8d9bd1', '#d8c37a'],
    boites: [[0.02, 0.06, 0, 0.96, 0.82, 0.8, '*'], [0, 0.04, 0.8, 1, 0.88, 0.07, '#efe7da']] },
  { id: 'evier', nom: 'Évier', prix: 170, l: 1, p: 1, cat: 'Cuisine', emoji: '🚰', actions: ['mains'], teintes: ['#7fa89a', '#c98b6b', '#8d9bd1', '#d8c37a'],
    boites: [[0.02, 0.06, 0, 0.96, 0.82, 0.8, '*'], [0, 0.04, 0.8, 1, 0.88, 0.07, '#efe7da'], [0.2, 0.28, 0.87, 0.6, 0.44, 0.02, EAU], [0.46, 0.14, 0.87, 0.08, 0.08, 0.26, GRIS]] },
  { id: 'table', nom: 'Table pour deux', prix: 260, l: 3, p: 1, cat: 'Cuisine', emoji: '🍽️', actions: ['manger', 'jeter', 'asseoir'], places: [[0.42, 0.5, 0.4], [2.58, 0.5, 0.4]],
    boites: [[0.16, 0.24, 0, 0.5, 0.52, 0.4, BOIS2], [0.08, 0.24, 0, 0.1, 0.52, 0.95, BOIS2], [0.9, 0.12, 0.62, 1.2, 0.76, 0.08, BOIS], [1.36, 0.36, 0, 0.28, 0.28, 0.62, BOIS2], [2.34, 0.24, 0, 0.5, 0.52, 0.4, BOIS2], [2.82, 0.24, 0, 0.1, 0.52, 0.95, BOIS2]] },
  // Salle de bain
  { id: 'toilettes', nom: 'Toilettes', prix: 240, l: 1, p: 1, cat: 'Salle de bain', emoji: '🚽', actions: ['toilettes'], places: [[0.5, 0.56, 0.4]], fragile: true,
    boites: [[0.24, 0.06, 0, 0.52, 0.22, 0.85, BLANC], [0.32, 0.28, 0, 0.36, 0.4, 0.3, BLANC], [0.26, 0.28, 0.3, 0.48, 0.52, 0.1, '#ffffff']] },
  { id: 'douche', nom: 'Douche', prix: 360, l: 1, p: 1, cat: 'Salle de bain', emoji: '🚿', actions: ['douche'], places: [[0.5, 0.5, 0.08]], fragile: true,
    boites: [[0.04, 0.04, 0, 0.92, 0.92, 0.08, BLANC], [0.04, 0.04, 0.08, 0.92, 0.06, 1.7, '#cfe8f2'], [0.42, 0.1, 1.55, 0.16, 0.3, 0.06, GRIS]] },
  { id: 'baignoire', nom: 'Baignoire', prix: 780, l: 1, p: 2, cat: 'Salle de bain', emoji: '🛁', deco: 1, actions: ['bain'], places: [[0.5, 0.72, 0.16]],
    boites: [[0.08, 0.06, 0, 0.84, 1.88, 0.44, BLANC], [0.18, 0.18, 0.44, 0.64, 1.64, 0.03, EAU], [0.44, 1.8, 0.44, 0.12, 0.1, 0.22, GRIS]] },
  { id: 'lavabo', nom: 'Lavabo', prix: 140, l: 1, p: 1, cat: 'Salle de bain', emoji: '🧼', actions: ['mains'],
    boites: [[0.38, 0.12, 0, 0.24, 0.26, 0.66, BLANC], [0.16, 0.06, 0.66, 0.68, 0.52, 0.16, '#ffffff'], [0.26, 0.2, 0.82, 0.48, 0.3, 0.02, EAU], [0.45, 0.08, 0.82, 0.1, 0.08, 0.16, GRIS]] },
  { id: 'miroir', nom: 'Grand miroir', prix: 180, l: 1, p: 1, cat: 'Salle de bain', emoji: '🪞', deco: 1, actions: ['parler'],
    boites: [[0.2, 0.08, 0, 0.6, 0.1, 1.6, BOIS2], [0.26, 0.18, 0.14, 0.48, 0.02, 1.36, '#d6ecf7']] },
  // Loisirs
  { id: 'tele', nom: 'Télé', prix: 480, l: 2, p: 1, cat: 'Loisirs', emoji: '📺', actions: ['tele', 'film'], fragile: true,
    boites: [[0.12, 0.14, 0, 1.76, 0.54, 0.34, BOIS2], [0.8, 0.32, 0.34, 0.4, 0.16, 0.1, NOIR], [0.2, 0.36, 0.44, 1.6, 0.08, 0.86, NOIR], [0.27, 0.44, 0.51, 1.46, 0.02, 0.72, '#5f86c9']] },
  { id: 'biblio', nom: 'Bibliothèque', prix: 300, l: 1, p: 1, cat: 'Loisirs', emoji: '📚', deco: 1, actions: ['lire', 'recettes', 'manuel'],
    boites: [[0.04, 0.06, 0, 0.92, 0.42, 1.75, BOIS2], [0.1, 0.48, 0.12, 0.8, 0.03, 0.36, '#c8574f'], [0.1, 0.48, 0.62, 0.8, 0.03, 0.36, '#5a83bd'], [0.1, 0.48, 1.12, 0.8, 0.03, 0.42, '#d8a84e']] },
  { id: 'hifi', nom: 'Chaîne hi-fi', prix: 260, l: 1, p: 1, cat: 'Loisirs', emoji: '🎶', actions: ['danser'],
    boites: [[0.14, 0.12, 0, 0.72, 0.44, 0.5, BOIS2], [0.16, 0.16, 0.5, 0.2, 0.32, 0.46, NOIR], [0.64, 0.16, 0.5, 0.2, 0.32, 0.46, NOIR], [0.38, 0.18, 0.5, 0.24, 0.28, 0.2, '#e0657a']] },
  { id: 'guitare', nom: 'Guitare', prix: 320, l: 1, p: 1, cat: 'Loisirs', emoji: '🎸', deco: 1, actions: ['guitare'],
    boites: [[0.34, 0.36, 0, 0.32, 0.24, 0.06, NOIR], [0.3, 0.42, 0.1, 0.4, 0.12, 0.42, '#d08b3e'], [0.45, 0.44, 0.52, 0.1, 0.07, 0.62, BOIS2]] },
  { id: 'dames', nom: 'Table de dames', prix: 280, l: 3, p: 1, cat: 'Loisirs', emoji: '♟️', actions: ['dames'], places: [[0.42, 0.5, 0.4], [2.58, 0.5, 0.4]],
    boites: [[0.18, 0.26, 0, 0.46, 0.48, 0.4, '#5f6b86'], [1.1, 0.14, 0.58, 0.8, 0.72, 0.07, BOIS2], [1.2, 0.22, 0.65, 0.6, 0.56, 0.02, '#e8d9b8'], [1.38, 0.38, 0, 0.24, 0.24, 0.58, NOIR], [2.36, 0.26, 0, 0.46, 0.48, 0.4, '#5f6b86']] },
  { id: 'tapisyoga', nom: 'Tapis de yoga', prix: 60, l: 1, p: 2, cat: 'Loisirs', emoji: '🧘', actions: ['yoga'], plat: true, teintes: TISSUS, boites: [[0.14, 0.1, 0, 0.72, 1.8, 0.03, '*']] },
  { id: 'course', nom: 'Tapis de course', prix: 620, l: 1, p: 2, cat: 'Loisirs', emoji: '🏃', actions: ['courir'], places: [[0.5, 1.1, 0.2]], fragile: true,
    boites: [[0.12, 0.1, 0, 0.76, 0.12, 1.15, NOIR], [0.12, 0.22, 0, 0.76, 1.66, 0.16, '#59607a'], [0.2, 0.26, 0.16, 0.6, 1.58, 0.03, NOIR]] },
  // Travail
  { id: 'bureau', nom: 'Bureau et ordinateur', prix: 850, l: 1, p: 2, cat: 'Travail', emoji: '🖥️', actions: ['jouer', 'programmer', 'ecrire'], places: [[0.5, 1.42, 0.4]], fragile: true,
    boites: [[0.04, 0.08, 0.6, 0.92, 0.72, 0.07, BOIS], [0.06, 0.1, 0, 0.1, 0.66, 0.6, BOIS2], [0.84, 0.1, 0, 0.1, 0.66, 0.6, BOIS2], [0.2, 0.2, 0.74, 0.6, 0.07, 0.44, NOIR], [0.24, 0.27, 0.78, 0.52, 0.02, 0.35, '#7fc4c9'], [0.28, 0.5, 0.67, 0.44, 0.16, 0.03, BLANC], [0.26, 1.2, 0, 0.48, 0.46, 0.4, '#5f6b86'], [0.26, 1.66, 0, 0.48, 0.08, 0.9, '#5f6b86']] },
  { id: 'chevalet', nom: 'Chevalet', prix: 310, l: 1, p: 1, cat: 'Travail', emoji: '🎨', deco: 1, actions: ['peindre'],
    boites: [[0.2, 0.3, 0, 0.06, 0.06, 1.3, BOIS], [0.74, 0.3, 0, 0.06, 0.06, 1.3, BOIS], [0.16, 0.38, 0.5, 0.68, 0.05, 0.72, '#fffdf5'], [0.28, 0.43, 0.66, 0.2, 0.02, 0.3, '#e58a6f'], [0.5, 0.43, 0.62, 0.22, 0.02, 0.44, '#77a9d6']] },
  { id: 'etabli', nom: 'Établi', prix: 420, l: 2, p: 1, cat: 'Travail', emoji: '🪚', actions: ['bricoler'],
    boites: [[0.08, 0.14, 0, 0.14, 0.6, 0.66, BOIS2], [1.78, 0.14, 0, 0.14, 0.6, 0.66, BOIS2], [0.02, 0.08, 0.66, 1.96, 0.74, 0.1, BOIS], [0.3, 0.3, 0.76, 0.3, 0.2, 0.16, '#c8574f'], [1.1, 0.34, 0.76, 0.6, 0.12, 0.06, GRIS]] },
  // Décor
  { id: 'plante', nom: 'Plante verte', prix: 45, l: 1, p: 1, cat: 'Décor', emoji: '🪴', deco: 2, actions: [], boites: [[0.32, 0.32, 0, 0.36, 0.36, 0.3, '#c9764f'], [0.22, 0.22, 0.32, 0.56, 0.56, 0.4, '#4f9d63'], [0.3, 0.3, 0.72, 0.4, 0.4, 0.34, '#66b578']] },
  { id: 'lampe', nom: 'Lampadaire', prix: 70, l: 1, p: 1, cat: 'Décor', emoji: '💡', deco: 1, lumiere: true, actions: [], boites: [[0.34, 0.34, 0, 0.32, 0.32, 0.05, NOIR], [0.47, 0.47, 0.05, 0.06, 0.06, 1.1, NOIR], [0.28, 0.28, 1.15, 0.44, 0.44, 0.34, '#ffe9a8']] },
  { id: 'tapis', nom: 'Tapis rond', prix: 90, l: 2, p: 2, cat: 'Décor', emoji: '🔵', deco: 2, plat: true, actions: [], teintes: TISSUS, boites: [[0.1, 0.1, 0, 1.8, 1.8, 0.02, '*'], [0.35, 0.35, 0.02, 1.3, 1.3, 0.01, '#ffffff55']] },
  { id: 'statue', nom: 'Sculpture d’oiseau', prix: 380, l: 1, p: 1, cat: 'Décor', emoji: '🕊️', deco: 6, actions: [], boites: [[0.24, 0.24, 0, 0.52, 0.52, 0.5, '#d9d4c8'], [0.36, 0.3, 0.5, 0.28, 0.44, 0.34, '#eeeae0'], [0.4, 0.62, 0.78, 0.2, 0.2, 0.24, '#eeeae0'], [0.46, 0.82, 0.86, 0.08, 0.1, 0.06, '#e2a13c']] },
  { id: 'cheminee', nom: 'Cheminée', prix: 720, l: 2, p: 1, cat: 'Décor', emoji: '🔥', deco: 6, lumiere: true, actions: [], boites: [[0.08, 0.04, 0, 1.84, 0.5, 1.05, '#a9685a'], [0.5, 0.54, 0.05, 1, 0.03, 0.6, '#3a2422'], [0.66, 0.57, 0.06, 0.68, 0.02, 0.36, '#ff9d3c'], [0, 0, 1.05, 2, 0.6, 0.1, '#efe7da']] },
  // Jardin
  { id: 'jacuzzi', nom: 'Bain à bulles', prix: 2300, l: 2, p: 2, cat: 'Jardin', emoji: '🫧', deco: 4, actions: ['bulles'], places: [[0.62, 0.62, 0.12], [1.38, 1.38, 0.12]], fragile: true,
    boites: [[0.04, 0.04, 0, 1.92, 1.92, 0.46, BOIS], [0.18, 0.18, 0.46, 1.64, 1.64, 0.03, EAU]] },
  { id: 'barbecue', nom: 'Barbecue', prix: 260, l: 1, p: 1, cat: 'Jardin', emoji: '🍢', actions: ['griller'], boites: [[0.2, 0.26, 0, 0.08, 0.08, 0.55, NOIR], [0.72, 0.62, 0, 0.08, 0.08, 0.55, NOIR], [0.14, 0.2, 0.55, 0.72, 0.56, 0.24, '#c4473f'], [0.18, 0.24, 0.79, 0.64, 0.48, 0.03, NOIR]] },
  { id: 'potager', nom: 'Carré potager', prix: 130, l: 2, p: 1, cat: 'Jardin', emoji: '🥕', deco: 1, actions: ['arroser', 'recolter'], boites: [[0.04, 0.06, 0, 1.92, 0.88, 0.22, BOIS2], [0.1, 0.12, 0.22, 1.8, 0.76, 0.02, '#6b4a32']] },
  { id: 'arbre', nom: 'Pommier', prix: 160, l: 1, p: 1, cat: 'Jardin', emoji: '🌳', deco: 3, actions: [], boites: [[0.4, 0.4, 0, 0.2, 0.2, 0.8, BOIS2], [0.08, 0.08, 0.8, 0.84, 0.84, 0.6, '#5aa563'], [0.2, 0.2, 1.4, 0.6, 0.6, 0.4, '#6fbb75']] },
  { id: 'niche', nom: 'Panier et chat adopté', prix: 350, l: 1, p: 1, cat: 'Décor', emoji: '🐈', deco: 2, actions: ['caresser', 'gamelle'], teintes: ['#e09a4f', '#4a4a55', '#e8e2d6', '#9a8f85'],
    boites: [[0.1, 0.1, 0, 0.8, 0.8, 0.14, '#a9764c'], [0.26, 0.3, 0.14, 0.48, 0.32, 0.2, '*'], [0.52, 0.5, 0.2, 0.26, 0.24, 0.24, '*'], [0.53, 0.56, 0.44, 0.07, 0.07, 0.08, '*'], [0.7, 0.56, 0.44, 0.07, 0.07, 0.08, '*']] },
]
/** Apparaît quand on arrive trop tard aux toilettes. Ne s'achète pas. */
export const FLAQUE: Meuble = { id: 'flaque', nom: 'Flaque', prix: 0, l: 1, p: 1, cat: '', emoji: '💧', plat: true, deco: -4, actions: ['eponger'], boites: [[0.2, 0.25, 0, 0.6, 0.5, 0.02, '#8fc7e8cc']] }
export const MEUBLE: Record<string, Meuble> = Object.fromEntries([...MEUBLES, FLAQUE].map((m) => [m.id, m]))

/* ---------- Sols et murs ---------- */
export const SOLS: Record<string, { nom: string; c: string; d: string }> = {
  a: { nom: 'Parquet clair', c: '#dcb98a', d: '#d3ae7d' }, b: { nom: 'Carrelage', c: '#e8edf1', d: '#d8e0e7' }, c: { nom: 'Moquette', c: '#b9bfe2', d: '#b3b9de' },
  d: { nom: 'Parquet foncé', c: '#a87650', d: '#9f6e49' }, e: { nom: 'Terrasse', c: '#cbb9a2', d: '#bdaa92' }, '.': { nom: 'Pelouse', c: '#8cc474', d: '#86be6e' },
}
export const PRIX = { mur: 8, porte: 40, fenetre: 30, sol: 4 }

/* ---------- Envies ---------- */
/** `quoi` : l'événement attendu. Certaines n'ont de sens que si la condition est remplie. */
export type Envie = { id: string; texte: string; quoi: string; gain: number }
export const ENVIES: Envie[] = [
  { id: 'plat', texte: 'Cuisiner un bon plat', quoi: 'fait:cuisiner', gain: 40 }, { id: 'repas', texte: 'Manger en tête à tête', quoi: 'ensemble:manger', gain: 60 },
  { id: 'film', texte: 'Voir un film à deux', quoi: 'ensemble:film', gain: 70 }, { id: 'blague', texte: 'Raconter une blague', quoi: 'geste:plaisanter', gain: 25 },
  { id: 'calin', texte: 'Faire un câlin', quoi: 'geste:calin', gain: 40 }, { id: 'slow', texte: 'Danser un slow', quoi: 'geste:slow', gain: 60 },
  { id: 'tableau', texte: 'Peindre un tableau', quoi: 'fait:peindre', gain: 60 }, { id: 'lire', texte: 'Lire un roman', quoi: 'fait:lire', gain: 35 },
  { id: 'courir', texte: 'Aller au bout d’une course', quoi: 'fait:courir', gain: 50 }, { id: 'yoga', texte: 'Finir une séance de yoga', quoi: 'fait:yoga', gain: 40 },
  { id: 'niveau', texte: 'Gagner un niveau de compétence', quoi: 'niveau', gain: 80 }, { id: 'promo', texte: 'Obtenir une promotion', quoi: 'promotion', gain: 150 },
  { id: 'meuble', texte: 'Acheter quelque chose pour la maison', quoi: 'achat', gain: 40 }, { id: 'danser', texte: 'Danser jusqu’au bout', quoi: 'fait:danser', gain: 40 },
  { id: 'dames', texte: 'Faire une partie de dames à deux', quoi: 'ensemble:dames', gain: 60 }, { id: 'compli', texte: 'Faire un compliment', quoi: 'geste:compliment', gain: 25 },
  { id: 'recolte', texte: 'Récolter ses légumes', quoi: 'fait:recolter', gain: 50 }, { id: 'bain', texte: 'Prendre un bain moussant', quoi: 'fait:bain', gain: 40 },
  { id: 'dodo', texte: 'Passer une vraie nuit de sommeil', quoi: 'nuit', gain: 40 }, { id: 'bisou', texte: 'Échanger un baiser', quoi: 'geste:bisou', gain: 45 },
]
export const ENVIE = Object.fromEntries(ENVIES.map((e) => [e.id, e]))

/* ---------- Apparence ---------- */
export const PEAUX = ['#fbe0cc', '#f3c9a5', '#dca57a', '#b87a50', '#8a5636', '#5d3a26']
export const CHEVEUX = ['#2b2320', '#5b3a24', '#94602f', '#d9a94c', '#c4522e', '#b9b4b0', '#d86fa0', '#4d7bc4']
export const HABITS = ['#e05f5f', '#f09a3e', '#f0cf4c', '#5db075', '#4a9cc9', '#5a6fd0', '#9a6bcf', '#e27ab0', '#f2f0ea', '#383c4a']
export const COIFFURES = ['Courte', 'Longue', 'Chignon', 'Frisée', 'Au carré', 'Rasée']
export const BARBES = ['Aucune', 'Barbe', 'Moustache']
/** peau, coiffure, couleur de cheveux, haut, bas, barbe, lunettes, robe */
export type Look = [number, number, number, number, number, number, number, number]
export const BORNES_LOOK: number[] = [PEAUX.length, COIFFURES.length, CHEVEUX.length, HABITS.length, HABITS.length, BARBES.length, 2, 2]

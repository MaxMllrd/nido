// Catalogue de produits courants : un nom bien écrit, un emoji, un rayon. Il sert aux tuiles, aux suggestions et à la
// première correction d'orthographe (gratuite, instantanée, sans réseau). L'IA ne sert que pour ce qu'il ne connaît pas.
import { cleProduit, rayonDe } from './courses'

export type Rayon =
  | 'fruits-legumes' | 'boulangerie' | 'boucherie' | 'charcuterie' | 'poisson' | 'traiteur' | 'cremerie' | 'yaourts'
  | 'fromages' | 'epicerie' | 'aperitif' | 'epices' | 'petit-dej' | 'sucre' | 'patisserie' | 'boissons' | 'alcool'
  | 'surgeles' | 'hygiene' | 'entretien' | 'bebe' | 'animaux' | 'autres'

/**
 * Rayons, dans l'ordre d'un supermarché français (chaque magasin peut avoir le sien). Découpés comme en magasin :
 * le fromage râpé est au rayon fromages, la pâte à pizza au traiteur, pas « au frais » avec le lait.
 * `court` : nom sur les onglets ; `teinte` : couleur des tuiles.
 */
export const RAYONS: { id: Rayon; nom: string; court: string; emoji: string; teinte: number }[] = [
  { id: 'fruits-legumes', nom: 'Fruits et légumes', court: 'Fruits, légumes', emoji: '🥕', teinte: 130 },
  { id: 'boulangerie', nom: 'Pain et viennoiseries', court: 'Pain', emoji: '🥖', teinte: 35 },
  { id: 'boucherie', nom: 'Boucherie, volaille', court: 'Viande', emoji: '🥩', teinte: 5 },
  { id: 'charcuterie', nom: 'Charcuterie', court: 'Charcuterie', emoji: '🥓', teinte: 355 },
  { id: 'poisson', nom: 'Poissonnerie', court: 'Poisson', emoji: '🐟', teinte: 195 },
  { id: 'traiteur', nom: 'Traiteur, pâtes à tarte, pâtes fraîches', court: 'Traiteur', emoji: '🍕', teinte: 15 },
  { id: 'cremerie', nom: 'Lait, beurre, œufs, crème', court: 'Lait, œufs', emoji: '🥛', teinte: 75 },
  { id: 'yaourts', nom: 'Yaourts et desserts frais', court: 'Yaourts', emoji: '🥣', teinte: 300 },
  { id: 'fromages', nom: 'Fromages', court: 'Fromages', emoji: '🧀', teinte: 40 },
  { id: 'epicerie', nom: 'Pâtes, riz, conserves', court: 'Pâtes, conserves', emoji: '🥫', teinte: 20 },
  { id: 'aperitif', nom: 'Apéritif', court: 'Apéro', emoji: '🥨', teinte: 30 },
  { id: 'epices', nom: 'Épices, huiles, sauces', court: 'Sauces, épices', emoji: '🧂', teinte: 85 },
  { id: 'petit-dej', nom: 'Petit-déjeuner, café, thé', court: 'Petit-déj', emoji: '☕', teinte: 25 },
  { id: 'sucre', nom: 'Biscuits, chocolat, bonbons', court: 'Biscuits', emoji: '🍪', teinte: 325 },
  { id: 'patisserie', nom: 'Farine, sucre, pâtisserie', court: 'Pâtisserie', emoji: '🧁', teinte: 340 },
  { id: 'boissons', nom: 'Eau, jus, sodas', court: 'Boissons', emoji: '🧃', teinte: 205 },
  { id: 'alcool', nom: 'Bières, vins, alcools', court: 'Alcools', emoji: '🍷', teinte: 350 },
  { id: 'surgeles', nom: 'Surgelés', court: 'Surgelés', emoji: '🧊', teinte: 190 },
  { id: 'hygiene', nom: 'Hygiène et beauté', court: 'Hygiène', emoji: '🧴', teinte: 280 },
  { id: 'entretien', nom: 'Entretien de la maison', court: 'Maison', emoji: '🧽', teinte: 230 },
  { id: 'bebe', nom: 'Bébé', court: 'Bébé', emoji: '🍼', teinte: 345 },
  { id: 'animaux', nom: 'Animaux', court: 'Animaux', emoji: '🐾', teinte: 25 },
  { id: 'autres', nom: 'Autres', court: 'Autres', emoji: '🛒', teinte: 250 },
]
/** Rayons nés du découpage du 23/12, et les rayons larges où leurs produits étaient rangés avant. */
export const ANCIENS: Partial<Record<Rayon, Rayon[]>> = {
  charcuterie: ['boucherie'], poisson: ['boucherie'], traiteur: ['cremerie', 'boulangerie', 'epicerie'], yaourts: ['cremerie'],
  fromages: ['cremerie'], aperitif: ['epicerie'], 'petit-dej': ['sucre'], patisserie: ['sucre', 'epicerie'], alcool: ['boissons'],
}
export const ORDRE_RAYONS: Rayon[] = RAYONS.map((r) => r.id)
export const rayon = (id: Rayon) => RAYONS.find((r) => r.id === id) ?? RAYONS[RAYONS.length - 1]
export const estRayon = (x: unknown): x is Rayon => ORDRE_RAYONS.includes(x as Rayon)

export type Produit = { nom: string; emoji: string; rayon: Rayon; cle: string }

const BRUT: Partial<Record<Rayon, string>> = {
  'fruits-legumes': `🍎 Pommes|🍌 Bananes|🍐 Poires|🍊 Oranges|🍊 Clémentines|🍋 Citrons|🍋‍🟩 Citrons verts|🍓 Fraises|🫐 Myrtilles|🍇 Raisin|🥝 Kiwis|🍑 Pêches|🍑 Abricots|🍒 Cerises|🍍 Ananas|🥭 Mangue|🍈 Melon|🍉 Pastèque|🍊 Pamplemousse|🍓 Framboises|🍅 Tomates|🍅 Tomates cerises|🥔 Pommes de terre|🍠 Patates douces|🥕 Carottes|🧅 Oignons|🧅 Oignons rouges|🧅 Échalotes|🧄 Ail|🥒 Concombre|🥒 Courgettes|🍆 Aubergines|🫑 Poivrons|🥬 Salade|🥬 Mâche|🥬 Roquette|🥬 Épinards|🥬 Chou|🥦 Brocoli|🥦 Chou-fleur|🍄 Champignons|🥬 Poireaux|🫛 Haricots verts|🥑 Avocats|🌽 Maïs|🎃 Potiron|🎃 Butternut|🥬 Endives|🥬 Céleri|🥬 Fenouil|🥬 Radis|🥬 Betteraves|🌿 Persil|🌿 Basilic|🌿 Coriandre|🌿 Menthe|🌿 Ciboulette|🫚 Gingembre|🥗 Salade en sachet`,
  boulangerie: `🥖 Baguette|🍞 Pain|🍞 Pain de mie|🍞 Pain complet|🥐 Croissants|🥐 Pains au chocolat|🥯 Bagels|🍔 Pains burger|🌭 Pains hot-dog|🥐 Brioche|🍞 Biscottes|🍞 Pain grillé|🥞 Crêpes`,
  boucherie: `🍗 Poulet|🍗 Blancs de poulet|🍗 Cuisses de poulet|🥩 Steaks|🍔 Steaks hachés|🥩 Viande hachée|🥩 Bœuf|🥩 Bœuf bourguignon|🥩 Rôti de bœuf|🥩 Veau|🥩 Escalopes|🥩 Porc|🥩 Rôti de porc|🥩 Filet mignon|🥩 Agneau|🦃 Dinde|🦆 Canard|🦆 Magret de canard|🍖 Côtes de porc|🍖 Travers de porc`,
  charcuterie: `🥓 Lardons|🥓 Bacon|🍖 Jambon|🍖 Jambon cru|🍖 Blanc de dinde|🌭 Saucisses|🌭 Saucisses de Toulouse|🌭 Merguez|🌭 Chipolatas|🌭 Chorizo|🌭 Saucisson|🌭 Knacks|🥩 Pâté|🥩 Rillettes|🍖 Coppa|🍖 Pancetta|🌭 Andouillette|🌭 Boudin`,
  poisson: `🐟 Saumon|🐟 Saumon fumé|🐟 Cabillaud|🐟 Colin|🐟 Poisson|🐟 Truite fumée|🦐 Crevettes|🦪 Moules|🦪 Huîtres|🐟 Surimi|🐟 Thon frais|🦑 Calamars`,
  traiteur: `🍕 Pâte à pizza|🥐 Pâte feuilletée|🥐 Pâte brisée|🥐 Pâte sablée|🍝 Pâtes fraîches|🍝 Raviolis frais|🍝 Tortellinis|🥔 Gnocchis|🫓 Tortillas|🫓 Pains pita|🫓 Wraps|🥙 Houmous|🥗 Taboulé|🥟 Nems|🍣 Sushis|🍲 Plat cuisiné|🍅 Gaspacho|🥚 Œufs durs`,
  cremerie: `🥛 Lait|🥛 Lait demi-écrémé|🥛 Lait entier|🥚 Œufs|🧈 Beurre|🧈 Beurre demi-sel|🧈 Margarine|🥛 Crème fraîche|🥛 Crème liquide`,
  yaourts: `🥣 Yaourts|🥣 Yaourts nature|🥣 Yaourts aux fruits|🥣 Yaourts à la grecque|🥣 Fromage blanc|🥣 Petits-suisses|🥣 Skyr|🍮 Crème dessert|🍮 Mousse au chocolat|🍮 Flan|🍮 Riz au lait|🍮 Panna cotta|🥛 Yaourt à boire|🥣 Compote fraîche`,
  fromages: `🧀 Fromage|🧀 Fromage râpé|🧀 Emmental|🧀 Gruyère|🧀 Comté|🧀 Parmesan|🧀 Mozzarella|🧀 Feta|🧀 Chèvre|🧀 Camembert|🧀 Brie|🧀 Raclette|🧀 Roquefort|🧀 Mascarpone|🧀 Ricotta|🧀 Burrata|🧀 Cheddar|🧀 Reblochon|🧀 Tomme|🧀 Coulommiers|🧀 Fromage à tartiner|🧀 Tranches de fromage|🧀 Halloumi|🧀 Bleu|🧀 Morbier|🧀 Saint-Nectaire`,
  epicerie: `🍝 Pâtes|🍝 Spaghettis|🍝 Coquillettes|🍝 Penne|🍝 Tagliatelles|🍝 Lasagnes|🍚 Riz|🍚 Riz basmati|🍚 Risotto|🍚 Semoule|🌾 Quinoa|🌾 Boulgour|🫘 Lentilles|🫘 Pois chiches|🫘 Haricots rouges|🫘 Haricots blancs|🥔 Purée|🍜 Nouilles|🍜 Nouilles instantanées|🥫 Sauce tomate|🥫 Tomates concassées|🥫 Concentré de tomate|🥫 Coulis de tomate|🥫 Thon en boîte|🥫 Sardines|🥫 Maquereaux|🥫 Petits pois|🥫 Maïs en boîte|🥫 Ravioli en boîte|🥫 Cassoulet|🥥 Lait de coco|🥒 Cornichons|🥣 Soupe|🍞 Croûtons|🍞 Chapelure|🧊 Bouillon cube|🌮 Kit fajitas|🌮 Épices mexicaines`,
  aperitif: `🍟 Chips|🥜 Cacahuètes|🥜 Noix de cajou|🥜 Pistaches|🥨 Biscuits apéritif|🥨 Bretzels|🫒 Olives|🌽 Pop-corn|🍘 Crackers|🥜 Mélange apéritif|🌮 Tortilla chips|🥫 Sauce guacamole|🥫 Tapenade`,
  epices: `🧂 Sel|🧂 Poivre|🫒 Huile d'olive|🌻 Huile de tournesol|🌻 Huile de colza|🍾 Vinaigre|🍾 Vinaigre balsamique|🟡 Moutarde|🍅 Ketchup|🥚 Mayonnaise|🥢 Sauce soja|🌶️ Piment|🌶️ Paprika|🌶️ Curry|🌶️ Cumin|🌶️ Cannelle|🌶️ Muscade|🌿 Herbes de Provence|🌿 Thym|🌿 Laurier|🌿 Origan|🌿 Pesto|🥗 Vinaigrette|🍔 Sauce burger|🥫 Sauce barbecue|🌶️ Harissa|🥢 Sauce sriracha|🥫 Sauce béchamel|🧄 Ail en poudre`,
  'petit-dej': `☕ Café|☕ Café moulu|☕ Café en capsules|☕ Café en grains|☕ Café soluble|🍵 Thé|🍵 Tisane|🍫 Cacao|🍫 Chocolat en poudre|🥣 Céréales|🥣 Muesli|🥣 Granola|🥣 Flocons d'avoine|🍯 Miel|🍓 Confiture|🍫 Pâte à tartiner|🍁 Sirop d'érable|🥞 Pancakes|🍞 Tartines craquantes`,
  sucre: `🍫 Chocolat|🍫 Chocolat noir|🍫 Chocolat au lait|🍪 Biscuits|🍪 Cookies|🍪 Petits beurre|🍪 Madeleines|🍪 Gâteaux|🍰 Quatre-quarts|🍬 Bonbons|🍬 Chewing-gums|🍫 Barres chocolatées|🍎 Compote|🍎 Gourdes de compote|🥜 Fruits secs`,
  patisserie: `🍬 Sucre|🍬 Sucre en poudre|🍬 Sucre roux|🍬 Sucre glace|🌾 Farine|🌽 Maïzena|🧁 Levure chimique|🍞 Levure de boulanger|🌼 Sucre vanillé|🌼 Extrait de vanille|🍫 Chocolat pâtissier|🍫 Pépites de chocolat|🌰 Amandes|🌰 Poudre d'amande|🌰 Noisettes|🌰 Noix|🥥 Noix de coco râpée|🥛 Lait concentré|🧁 Préparation pour gâteau|✨ Vermicelles`,
  boissons: `💧 Eau|💧 Eau gazeuse|🧃 Jus d'orange|🧃 Jus de pomme|🧃 Jus de fruits|🧃 Jus multifruits|🥤 Coca-Cola|🥤 Coca zéro|🥤 Soda|🥤 Limonade|🥤 Thé glacé|🥤 Sirop|🥛 Lait d'amande|🥛 Lait d'avoine|🥛 Lait de soja|🥤 Tonic|⚡ Boisson énergisante|🥤 Smoothie`,
  alcool: `🍺 Bière|🍺 Bière sans alcool|🍷 Vin rouge|🍷 Vin blanc|🍷 Vin rosé|🍾 Champagne|🍾 Crémant|🍾 Prosecco|🍏 Cidre|🥃 Whisky|🥃 Rhum|🍸 Vodka|🍸 Gin|🍹 Pastis|🍷 Porto|🍹 Apéritif`,
  surgeles: `🍦 Glace|🍦 Esquimaux|🍦 Bûche glacée|🍟 Frites|🍕 Pizza|🍕 Pizza surgelée|🐟 Poisson pané|🐟 Bâtonnets de poisson|🥦 Légumes surgelés|🥦 Poêlée de légumes|🍓 Fruits rouges surgelés|🥬 Épinards surgelés|🍗 Nuggets|🍔 Steaks hachés surgelés|🦐 Crevettes surgelées|🥐 Viennoiseries surgelées|🧊 Glaçons`,
  hygiene: `🧻 Papier toilette|🪥 Dentifrice|🪥 Brosse à dents|🧴 Bain de bouche|🧴 Shampooing|🧴 Après-shampooing|🧴 Gel douche|🧼 Savon|🧴 Déodorant|🧴 Crème hydratante|🧴 Crème solaire|🧴 Démaquillant|🪒 Rasoirs|🪒 Mousse à raser|🩸 Serviettes hygiéniques|🩸 Tampons|☁️ Cotons|☁️ Cotons-tiges|🤧 Mouchoirs|🩹 Pansements|💊 Paracétamol|🧴 Gel hydroalcoolique`,
  entretien: `🧺 Lessive|🧺 Adoucissant|🧺 Détachant|🧽 Liquide vaisselle|🧽 Éponges|🍽️ Pastilles lave-vaisselle|🧂 Sel lave-vaisselle|🍽️ Liquide de rinçage|🧻 Essuie-tout|🗑️ Sacs-poubelle|🧴 Javel|🧴 Nettoyant multi-usage|🚽 Nettoyant WC|🪟 Nettoyant vitres|🧴 Vinaigre ménager|🧴 Désodorisant|🍳 Papier cuisson|🥡 Film alimentaire|🥡 Papier aluminium|🥡 Sacs congélation|🥡 Boîtes de conservation|🧻 Serviettes en papier|🔋 Piles|💡 Ampoules|🕯️ Bougies|🧤 Gants de ménage|🔥 Allumettes`,
  bebe: `👶 Couches|🍼 Lait infantile|🥣 Petits pots|🧻 Lingettes|🥣 Céréales bébé|🧴 Liniment`,
  animaux: `🐱 Croquettes chat|🐱 Pâtée chat|🐱 Litière|🐶 Croquettes chien|🐶 Pâtée chien|🦴 Friandises chien|🐟 Nourriture poissons`,
  autres: `💐 Fleurs|🎁 Cadeau|✉️ Timbres|📓 Cahier|🖊️ Stylos|🎂 Bougies d'anniversaire|🎈 Ballons|🪴 Terreau`,
}

// Marques et mots bien écrits que la correction ne doit surtout pas « corriger » (Kiri n'est pas un kiwi).
const MARQUES: [string, string, Rayon][] = [
  ['Nutella', '🍫', 'sucre'], ['Kiri', '🧀', 'fromages'], ['Boursin', '🧀', 'fromages'], ['Babybel', '🧀', 'fromages'],
  ['Vache qui rit', '🧀', 'fromages'], ['Danette', '🍮', 'yaourts'], ['Actimel', '🥛', 'yaourts'], ['Pepsi', '🥤', 'boissons'],
  ['Orangina', '🥤', 'boissons'], ['Perrier', '💧', 'boissons'], ['Oasis', '🧃', 'boissons'], ['Ricoré', '☕', 'petit-dej'],
  ['Kinder', '🍫', 'sucre'], ['Oreo', '🍪', 'sucre'], ['Savane', '🍪', 'sucre'], ['Pitch', '🥐', 'boulangerie'],
  ['Sopalin', '🧻', 'entretien'], ['Tabasco', '🌶️', 'epices'], ['Maggi', '🧂', 'epices'], ['Pringles', '🍟', 'aperitif'], ['Chocapic', '🥣', 'petit-dej'], ['Philadelphia', '🧀', 'fromages'],
  ['Herta', '🍖', 'charcuterie'], ['Bonne Maman', '🍓', 'petit-dej'], ['Ricard', '🍹', 'alcool'],
]

const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const LIAISONS = new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'en'])
const singulier = (m: string) => (m.length > 3 && /[sx]$/.test(m) && !/(ss|is|us|as)$/.test(m) ? m.slice(0, -1) : m)
const avecOe = (t: string) => t.toLowerCase().normalize('NFC').replace(/œ/g, 'oe').replace(/æ/g, 'ae')

/** Clé d'un article : sans accents, au singulier, sans mots de liaison. « Fromage râpé » reste différent de « Fromage ». */
export function cleArticle(nom: string): string {
  // Sans accents, « pâté » deviendrait « pâtes ».
  const mots = sansAccents(avecOe(nom).replace(/(?<![a-zà-ÿ])p[aâ]tés?(?![a-zà-ÿ])/g, 'terrine')).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((m) => m && !LIAISONS.has(m)).map(singulier)
  return mots.join(' ') || nom.trim().toLowerCase()
}
/** Clé de Nido Recettes (« oignons jaunes émincés » → « oignon »), pour réunir un article et un ingrédient de recette. */
export const cleRecette = (nom: string) => cleProduit(avecOe(nom))

export const CATALOGUE: Produit[] = Object.entries(BRUT).flatMap(([r, texte]) =>
  texte.split('|').map((x) => {
    const i = x.indexOf(' ')
    const nom = x.slice(i + 1)
    return { nom, emoji: x.slice(0, i), rayon: r as Rayon, cle: cleArticle(nom) }
  }),
)
const CONNUS: Produit[] = [...CATALOGUE, ...MARQUES.map(([nom, emoji, r]) => ({ nom, emoji, rayon: r, cle: cleArticle(nom) }))]
const PAR_CLE = new Map(CONNUS.map((p) => [p.cle, p]))

export const produitExact = (nom: string) => PAR_CLE.get(cleArticle(nom))

// Mots-clés pour ce que le catalogue ne connaît pas (« camembert au lait cru », « bière blonde d'abbaye »…).
const MOTS: [Rayon, RegExp][] = [
  ['fromages', /\b(fromage|emmental|gruyere|comte|parmesan|mozzarella|feta|chevre|camembert|brie|raclette|roquefort|reblochon|cheddar|tomme|bleu|munster|beaufort|cantal|mimolette|maroilles|pecorino|gorgonzola|ricotta|mascarpone|burrata|halloumi|stracciatella)\b/],
  ['yaourts', /\b(yaourt|yogourt|skyr|fromage blanc|petit suisse|creme dessert|flan|mousse|liegeois|panna cotta|kefir)\b/],
  ['traiteur', /\b(pate (a )?(pizza|tarte|brisee|feuilletee|sablee)|pate fraiche|ravioli frais|gnocchi|tortilla|wrap|houmous|taboule|surimi|quiche|tarte salee|nem|samoussa|sushi|plat cuisine)\b/],
  ['charcuterie', /\b(jambon|lardon|bacon|saucisse|saucisson|chorizo|merguez|chipolata|knack|rillette|terrine|coppa|pancetta|bresaola|boudin|andouille)\b/],
  ['poisson', /\b(saumon|cabillaud|colin|truite|thon frais|crevette|moule|huitre|calamar|poisson|dorade|bar|lieu|sole|gambas|noix de saint jacques)\b/],
  ['alcool', /\b(biere|vin|champagne|cremant|prosecco|cidre|whisky|rhum|vodka|gin|pastis|porto|liqueur|aperitif alcoolise)\b/],
  ['aperitif', /\b(chips|cacahuete|pistache|biscuit apero|biscuit aperitif|olive|crackers?|bretzel|pop corn|tapenade)\b/],
  ['petit-dej', /\b(cafe|the|tisane|infusion|cereale|muesli|granola|confiture|miel|pate a tartiner|cacao|chicoree)\b/],
  ['patisserie', /\b(farine|sucre|levure|maizena|vanille|poudre d amande|chocolat patissier|pepite|nappage|colorant)\b/],
  ['surgeles', /\b(surgele|glace|esquimau|sorbet)\b/],
]

/** Rayon et emoji d'un nom quelconque : produit connu, sinon produit connu contenu dans le nom, sinon mots-clés. */
export function classer(nom: string): { rayon: Rayon; emoji: string } {
  const exact = produitExact(nom)
  if (exact) return { rayon: exact.rayon, emoji: exact.emoji }
  const cle = ` ${cleArticle(nom)} `
  let mieux: Produit | null = null
  for (const p of CONNUS) if (cle.includes(` ${p.cle} `) && p.cle.length > (mieux?.cle.length ?? 2)) mieux = p
  if (mieux) return { rayon: mieux.rayon, emoji: mieux.emoji }
  const mot = MOTS.find(([, re]) => re.test(cle))
  if (mot) return { rayon: mot[0], emoji: rayon(mot[0]).emoji }
  const r = rayonDe(cleRecette(nom)) as Rayon
  return { rayon: r, emoji: rayon(r).emoji }
}

/**
 * Rayon d'un article enregistré avant le découpage en rayons plus fins : s'il est dans le rayon large d'où vient
 * son rayon d'aujourd'hui (le fromage râpé « au frais », la farine avec les pâtes), il passe dans le bon. Un rayon choisi ailleurs reste.
 */
export function affiner(r: Rayon, nom: string): Rayon {
  const juste = classer(nom).rayon
  return ANCIENS[juste]?.includes(r) ? juste : r
}

/** Distance d'édition (lettre en trop, oubliée, changée, ou deux lettres inversées), arrêtée au-delà de `max`. */
export function distance(a: string, b: string, max = 3): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let avant2: number[] = []
  let avant = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const ligne = [i]
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(avant[j] + 1, ligne[j - 1] + 1, avant[j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, avant2[j - 2] + 1)
      ligne.push(v)
    }
    if (Math.min(...ligne) > max) return max + 1
    avant2 = avant
    avant = ligne
  }
  return avant[b.length]
}

export type Connu = { nom: string; emoji: string; rayon: Rayon; cle: string }

/**
 * Correction sans IA. `sur` : la faute est petite et une seule réponse est possible, on peut corriger tout seul.
 * `habituels` : ce que la personne achète déjà est connu, donc jamais corrigé.
 */
export function corriger(nom: string, habituels: Connu[] = []): { produit: Connu; sur: boolean } | null {
  const cle = cleArticle(nom)
  const exact = habituels.find((h) => h.cle === cle) ?? PAR_CLE.get(cle)
  if (exact) return { produit: exact, sur: true }
  if (cle.length < 4) return null
  const colle = cle.replace(/ /g, '')
  const max = colle.length >= 8 ? 2 : 1
  let mieux: Connu | null = null
  let d = max + 1
  let egalite = false
  for (const p of [...habituels, ...CONNUS]) {
    const x = distance(colle, p.cle.replace(/ /g, ''), max)
    if (x < d) { mieux = p; d = x; egalite = false }
    else if (x === d && x <= max && p.cle !== mieux?.cle) egalite = true
  }
  if (!mieux) return null
  return { produit: mieux, sur: !egalite && colle.length >= 5 && colle[0] === mieux.cle[0] }
}

/** Suggestions pendant la frappe : ce qui commence pareil d'abord (habituels en tête), puis ce qui contient, puis les fautes proches. */
export function suggerer(debut: string, habituels: Connu[] = [], max = 8): Connu[] {
  const q = sansAccents(avecOe(debut)).replace(/[^a-z0-9]+/g, ' ').trim()
  if (!q) return []
  const plein = (p: Connu) => sansAccents(avecOe(p.nom)).replace(/[^a-z0-9]+/g, ' ')
  const vus = new Set<string>()
  const tous = [...habituels, ...CONNUS].filter((p) => !vus.has(p.cle) && vus.add(p.cle))
  const note = (p: Connu) => { const n = plein(p); return n.startsWith(q) ? 0 : n.includes(` ${q}`) ? 1 : q.length > 2 && n.includes(q) ? 2 : 9 }
  const res = tous.map((p) => ({ p, n: note(p) })).filter((x) => x.n < 9).sort((a, b) => a.n - b.n).map((x) => x.p)
  if (res.length < 3) {
    const c = corriger(debut, habituels)
    if (c && !res.some((p) => p.cle === c.produit.cle)) res.unshift(c.produit)
  }
  return res.slice(0, max)
}

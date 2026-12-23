// Catalogue de produits courants : un nom bien écrit, un emoji, un rayon. Il sert aux tuiles, aux suggestions et à la
// première correction d'orthographe (gratuite, instantanée, sans réseau). L'IA ne sert que pour ce qu'il ne connaît pas.
import { cleProduit, rayonDe } from './courses'

export type Rayon =
  | 'fruits-legumes' | 'boulangerie' | 'boucherie' | 'cremerie' | 'surgeles' | 'epicerie' | 'sucre' | 'epices'
  | 'boissons' | 'hygiene' | 'entretien' | 'bebe' | 'animaux' | 'autres'

/** Rayons, dans l'ordre d'un supermarché classique (chaque magasin peut avoir le sien). `court` : nom sur les onglets ; `teinte` : couleur des tuiles. */
export const RAYONS: { id: Rayon; nom: string; court: string; emoji: string; teinte: number }[] = [
  { id: 'fruits-legumes', nom: 'Fruits et légumes', court: 'Fruits, légumes', emoji: '🥕', teinte: 130 },
  { id: 'boulangerie', nom: 'Boulangerie', court: 'Pain', emoji: '🥖', teinte: 35 },
  { id: 'boucherie', nom: 'Viande, poisson, charcuterie', court: 'Viande, poisson', emoji: '🥩', teinte: 5 },
  { id: 'cremerie', nom: 'Crèmerie, œufs, fromage', court: 'Frais', emoji: '🧀', teinte: 48 },
  { id: 'epicerie', nom: 'Épicerie salée', court: 'Salé', emoji: '🥫', teinte: 20 },
  { id: 'epices', nom: 'Épices, huiles, sauces', court: 'Épices, sauces', emoji: '🧂', teinte: 85 },
  { id: 'sucre', nom: 'Épicerie sucrée, petit-déjeuner', court: 'Sucré', emoji: '🍪', teinte: 325 },
  { id: 'boissons', nom: 'Boissons', court: 'Boissons', emoji: '🧃', teinte: 205 },
  { id: 'surgeles', nom: 'Surgelés', court: 'Surgelés', emoji: '🧊', teinte: 190 },
  { id: 'hygiene', nom: 'Hygiène et beauté', court: 'Hygiène', emoji: '🧴', teinte: 280 },
  { id: 'entretien', nom: 'Entretien de la maison', court: 'Maison', emoji: '🧽', teinte: 230 },
  { id: 'bebe', nom: 'Bébé', court: 'Bébé', emoji: '🍼', teinte: 345 },
  { id: 'animaux', nom: 'Animaux', court: 'Animaux', emoji: '🐾', teinte: 25 },
  { id: 'autres', nom: 'Autres', court: 'Autres', emoji: '🛒', teinte: 250 },
]
export const ORDRE_RAYONS: Rayon[] = RAYONS.map((r) => r.id)
export const rayon = (id: Rayon) => RAYONS.find((r) => r.id === id) ?? RAYONS[RAYONS.length - 1]
export const estRayon = (x: unknown): x is Rayon => ORDRE_RAYONS.includes(x as Rayon)

export type Produit = { nom: string; emoji: string; rayon: Rayon; cle: string }

const BRUT: Partial<Record<Rayon, string>> = {
  'fruits-legumes': `🍎 Pommes|🍌 Bananes|🍐 Poires|🍊 Oranges|🍊 Clémentines|🍋 Citrons|🍋‍🟩 Citrons verts|🍓 Fraises|🫐 Myrtilles|🍇 Raisin|🥝 Kiwis|🍑 Pêches|🍑 Abricots|🍒 Cerises|🍍 Ananas|🥭 Mangue|🍈 Melon|🍉 Pastèque|🍊 Pamplemousse|🍓 Framboises|🍅 Tomates|🍅 Tomates cerises|🥔 Pommes de terre|🍠 Patates douces|🥕 Carottes|🧅 Oignons|🧅 Échalotes|🧄 Ail|🥒 Concombre|🥒 Courgettes|🍆 Aubergines|🫑 Poivrons|🥬 Salade|🥬 Épinards|🥬 Chou|🥦 Brocoli|🥦 Chou-fleur|🍄 Champignons|🥬 Poireaux|🫛 Haricots verts|🥑 Avocats|🌽 Maïs|🎃 Potiron|🥬 Endives|🥬 Céleri|🥬 Fenouil|🥬 Radis|🥬 Betteraves|🌿 Persil|🌿 Basilic|🌿 Coriandre|🌿 Menthe|🌿 Ciboulette|🫚 Gingembre`,
  boulangerie: `🥖 Baguette|🍞 Pain|🍞 Pain de mie|🍞 Pain complet|🥐 Croissants|🥐 Pains au chocolat|🥯 Bagels|🍔 Pains burger|🫓 Tortillas|🫓 Pains pita|🥐 Brioche|🍞 Biscottes`,
  boucherie: `🍗 Poulet|🍗 Blancs de poulet|🥩 Steaks|🍔 Steaks hachés|🥩 Viande hachée|🥩 Bœuf|🥩 Veau|🥩 Porc|🥩 Agneau|🦃 Dinde|🦆 Canard|🍖 Côtes de porc|🥓 Lardons|🥓 Bacon|🍖 Jambon|🍖 Jambon cru|🌭 Saucisses|🌭 Merguez|🌭 Chorizo|🌭 Saucisson|🌭 Knacks|🥩 Pâté|🥩 Rillettes|🐟 Saumon|🐟 Saumon fumé|🐟 Cabillaud|🐟 Poisson|🦐 Crevettes|🦪 Moules|🐟 Surimi`,
  cremerie: `🥛 Lait|🥚 Œufs|🧈 Beurre|🧈 Beurre demi-sel|🧈 Margarine|🥛 Crème fraîche|🥛 Crème liquide|🥣 Yaourts|🥣 Yaourts à la grecque|🥣 Fromage blanc|🥣 Petits-suisses|🥣 Skyr|🧀 Fromage|🧀 Fromage râpé|🧀 Emmental|🧀 Gruyère|🧀 Comté|🧀 Parmesan|🧀 Mozzarella|🧀 Feta|🧀 Chèvre|🧀 Camembert|🧀 Brie|🧀 Raclette|🧀 Roquefort|🧀 Mascarpone|🧀 Ricotta|🧀 Burrata|🧀 Cheddar|🧀 Reblochon|🍮 Crème dessert|🍮 Mousse au chocolat|🥐 Pâte feuilletée|🥐 Pâte brisée|🍕 Pâte à pizza|🍝 Pâtes fraîches`,
  epicerie: `🍝 Pâtes|🍝 Spaghettis|🍝 Coquillettes|🍝 Lasagnes|🍚 Riz|🍚 Semoule|🌾 Quinoa|🌾 Boulgour|🫘 Lentilles|🫘 Pois chiches|🫘 Haricots rouges|🥔 Purée|🥔 Gnocchis|🍜 Nouilles|🥫 Sauce tomate|🥫 Tomates concassées|🥫 Concentré de tomate|🥫 Thon en boîte|🥫 Sardines|🥫 Petits pois|🥥 Lait de coco|🫒 Olives|🥒 Cornichons|🥣 Soupe|🍟 Chips|🥜 Cacahuètes|🥜 Noix de cajou|🥨 Biscuits apéritif|🍞 Croûtons|🍞 Chapelure|🌾 Farine|🧊 Bouillon cube`,
  epices: `🧂 Sel|🧂 Poivre|🫒 Huile d'olive|🌻 Huile de tournesol|🍾 Vinaigre|🍾 Vinaigre balsamique|🟡 Moutarde|🍅 Ketchup|🥚 Mayonnaise|🥢 Sauce soja|🌶️ Piment|🌶️ Paprika|🌶️ Curry|🌶️ Cumin|🌿 Herbes de Provence|🌿 Thym|🌿 Origan|🌿 Pesto|🥗 Vinaigrette`,
  sucre: `🍬 Sucre|🍯 Miel|🍓 Confiture|🍫 Chocolat|🍫 Pâte à tartiner|🥣 Céréales|🥣 Muesli|🥣 Flocons d'avoine|🍪 Biscuits|🍪 Cookies|🍪 Gâteaux|🍬 Bonbons|☕ Café|☕ Café en capsules|☕ Café en grains|🍵 Thé|🍵 Tisane|🍫 Cacao|🍎 Compote|🧁 Levure chimique|🍞 Levure de boulanger|🌼 Sucre vanillé|🍁 Sirop d'érable|🌰 Amandes|🌰 Noisettes|🌰 Noix|🌽 Maïzena`,
  boissons: `💧 Eau|💧 Eau gazeuse|🧃 Jus d'orange|🧃 Jus de pomme|🧃 Jus de fruits|🥤 Coca-Cola|🥤 Soda|🥤 Limonade|🥤 Thé glacé|🥤 Sirop|🍺 Bière|🍷 Vin rouge|🍷 Vin blanc|🍷 Vin rosé|🍾 Champagne|🍏 Cidre|🥛 Lait d'amande|🥛 Lait d'avoine|🥤 Tonic`,
  surgeles: `🍦 Glace|🍟 Frites|🍕 Pizza|🐟 Poisson pané|🥦 Légumes surgelés|🍓 Fruits rouges surgelés|🥬 Épinards surgelés|🍗 Nuggets|🧊 Glaçons`,
  hygiene: `🧻 Papier toilette|🪥 Dentifrice|🪥 Brosse à dents|🧴 Shampooing|🧴 Après-shampooing|🧴 Gel douche|🧼 Savon|🧴 Déodorant|🧴 Crème hydratante|🧴 Crème solaire|🪒 Rasoirs|🪒 Mousse à raser|🩸 Serviettes hygiéniques|🩸 Tampons|☁️ Cotons|☁️ Cotons-tiges|🤧 Mouchoirs|🩹 Pansements|💊 Paracétamol`,
  entretien: `🧺 Lessive|🧺 Adoucissant|🧽 Liquide vaisselle|🧽 Éponges|🍽️ Pastilles lave-vaisselle|🧂 Sel lave-vaisselle|🧻 Essuie-tout|🗑️ Sacs-poubelle|🧴 Javel|🧴 Nettoyant multi-usage|🚽 Nettoyant WC|🪟 Nettoyant vitres|🍳 Papier cuisson|🥡 Film alimentaire|🥡 Papier aluminium|🥡 Sacs congélation|🧻 Serviettes en papier|🔋 Piles|💡 Ampoules|🕯️ Bougies|🧤 Gants de ménage`,
  bebe: `👶 Couches|🍼 Lait infantile|🥣 Petits pots|🧻 Lingettes`,
  animaux: `🐱 Croquettes chat|🐱 Pâtée chat|🐱 Litière|🐶 Croquettes chien|🐶 Pâtée chien`,
  autres: `💐 Fleurs|🎁 Cadeau|✉️ Timbres|📓 Cahier|🖊️ Stylos`,
}

// Marques et mots bien écrits que la correction ne doit surtout pas « corriger » (Kiri n'est pas un kiwi).
const MARQUES: [string, string, Rayon][] = [
  ['Nutella', '🍫', 'sucre'], ['Kiri', '🧀', 'cremerie'], ['Boursin', '🧀', 'cremerie'], ['Babybel', '🧀', 'cremerie'],
  ['Vache qui rit', '🧀', 'cremerie'], ['Danette', '🍮', 'cremerie'], ['Actimel', '🥛', 'cremerie'], ['Pepsi', '🥤', 'boissons'],
  ['Orangina', '🥤', 'boissons'], ['Perrier', '💧', 'boissons'], ['Oasis', '🧃', 'boissons'], ['Ricoré', '☕', 'sucre'],
  ['Kinder', '🍫', 'sucre'], ['Oreo', '🍪', 'sucre'], ['Savane', '🍪', 'sucre'], ['Pitch', '🥐', 'boulangerie'],
  ['Sopalin', '🧻', 'entretien'], ['Tabasco', '🌶️', 'epices'], ['Maggi', '🧂', 'epices'], ['Pringles', '🍟', 'epicerie'],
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

/** Rayon et emoji d'un nom quelconque : produit connu, sinon produit connu contenu dans le nom, sinon mots-clés de Recettes. */
export function classer(nom: string): { rayon: Rayon; emoji: string } {
  const exact = produitExact(nom)
  if (exact) return { rayon: exact.rayon, emoji: exact.emoji }
  const cle = ` ${cleArticle(nom)} `
  let mieux: Produit | null = null
  for (const p of CONNUS) if (cle.includes(` ${p.cle} `) && p.cle.length > (mieux?.cle.length ?? 2)) mieux = p
  if (mieux) return { rayon: mieux.rayon, emoji: mieux.emoji }
  const r = rayonDe(cleRecette(nom)) as Rayon
  return { rayon: r, emoji: rayon(r).emoji }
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

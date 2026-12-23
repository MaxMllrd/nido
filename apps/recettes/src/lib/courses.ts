// Liste de courses : les ingrédients de plusieurs recettes, regroupés intelligemment.
//  - même produit malgré des noms différents : « Oignons », « oignon jaune (émincé) », « 1 oignon » → oignon ;
//  - unités converties puis additionnées : 200 g + 0,5 kg = 700 g ; 20 cl + 100 ml = 30 cl ;
//    cuillères converties en ml seulement si le même produit est aussi compté en volume ;
//  - ce qui ne s'additionne pas reste côte à côte : « 2 + 150 g » ; « un peu » devient « selon besoin » ;
//  - rangé par rayon pour faire les courses dans l'ordre.
import { ecrireNombre, lireQuantite } from './portions'
import type { Ingredient } from './recette'

export type Rayon = 'fruits-legumes' | 'cremerie' | 'boucherie' | 'boulangerie' | 'epicerie' | 'epices' | 'boissons' | 'autres'

export const RAYONS: { id: Rayon; nom: string; emoji: string }[] = [
  { id: 'fruits-legumes', nom: 'Fruits et légumes', emoji: '🥕' },
  { id: 'boucherie', nom: 'Boucherie, poisson, charcuterie', emoji: '🥩' },
  { id: 'cremerie', nom: 'Crèmerie, œufs, fromage', emoji: '🧀' },
  { id: 'boulangerie', nom: 'Boulangerie', emoji: '🥖' },
  { id: 'epicerie', nom: 'Épicerie', emoji: '🥫' },
  { id: 'epices', nom: 'Épices, huiles, condiments', emoji: '🧂' },
  { id: 'boissons', nom: 'Boissons', emoji: '🍷' },
  { id: 'autres', nom: 'Autres', emoji: '🛒' },
]

export type LigneCourses = {
  /** Clé stable du produit (sert aux cases cochées). */
  cle: string
  nom: string
  /** Quantité totale lisible : « 700 g », « 2 ½ », « 3 + 150 g », « selon besoin ». */
  quantite: string
  rayon: Rayon
  /** Titres des recettes qui en ont besoin. */
  recettes: string[]
}

export type EntreeCourses = { titre: string; ingredients: Ingredient[] }

/* ---------- Noms ---------- */

const sansAccents = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Mots qui décrivent la préparation, pas le produit : on les ignore pour reconnaître le même produit.
const PREPARATIONS = new Set([
  'frais', 'fraiche', 'fraiches', 'rape', 'rapee', 'rapes', 'rapees', 'hache', 'hachee', 'haches', 'hachees',
  'emince', 'emincee', 'eminces', 'emincees', 'cisele', 'ciselee', 'coupe', 'coupee', 'coupes', 'coupees', 'pele', 'pelee',
  'gros', 'grosse', 'grosses', 'petit', 'petite', 'petits', 'petites', 'moyen', 'moyenne', 'moyens', 'moyennes', 'bio',
  'non', 'traite', 'traites', 'tranche', 'tranchee', 'egoutte', 'egouttee', 'fondu', 'fondue', 'mou', 'molle', 'pommade',
  'tiede', 'froid', 'froide', 'environ', 'bien', 'mur', 'mure', 'murs', 'mures', 'jaune', 'jaunes', 'botte',
])
const LIAISONS = new Set(['de', 'd', 'du', 'des', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'en', 'et', 'ou'])
// Synonymes courants (après nettoyage) → nom commun.
const SYNONYMES: Record<string, string> = {
  oeuf: 'oeuf', 'oeuf entier': 'oeuf', 'gousse ail': 'ail', 'gousse': 'ail', 'pate': 'pates', 'pasta': 'pates',
  'creme fluide': 'creme liquide', 'creme entiere': 'creme liquide', 'creme entiere fluide': 'creme liquide',
  'creme liquide entiere': 'creme liquide', 'parmigiano reggiano': 'parmesan', 'parmigiano': 'parmesan',
  'sel fin': 'sel', 'gros sel': 'sel', 'poivre noir': 'poivre', 'poivre moulu': 'poivre', 'huile olive': 'huile d olive',
  'concentre tomate': 'concentre de tomate', 'double concentre tomate': 'concentre de tomate',
  'lardon': 'lardons', 'beurre doux': 'beurre', 'sucre en poudre': 'sucre', 'sucre semoule': 'sucre',
}

const singulier = (m: string) => (m.length > 3 && /[sx]$/.test(m) && !/(ss|is|us|as)$/.test(m) ? m.slice(0, -1) : m)

/** Clé de regroupement : « Oignons jaunes (émincés) » → « oignon ». */
export function cleProduit(nom: string): string {
  let t = sansAccents(nom.toLowerCase())
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;:]| pour /)[0]
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ')
  // « pâtes (penne) » → pâtes ; « 2 gousses d'ail » → ail
  t = t.replace(/\b\d+\b/g, ' ')
  const mots = t.split(/\s+/).filter((m) => m && !LIAISONS.has(m)).map(singulier).filter((m) => !PREPARATIONS.has(m))
  const cle = mots.join(' ').trim()
  if (SYNONYMES[cle]) return SYNONYMES[cle]
  // « huile d'olive » garde son « d » : on reconstruit les plus courants.
  if (cle === 'huile olive') return 'huile d olive'
  if (cle.startsWith('gousse ail')) return 'ail'
  return cle || sansAccents(nom.toLowerCase()).trim()
}

/* ---------- Unités ---------- */

type Famille = 'g' | 'ml' | 'cas' | 'cac' | 'piece' | string

const UNITES: [RegExp, Famille, number][] = [
  [/^(kg|kilos?|kilogrammes?)$/, 'g', 1000],
  [/^(g|gr|grammes?)$/, 'g', 1],
  [/^(mg)$/, 'g', 0.001],
  [/^(l|litres?)$/, 'ml', 1000],
  [/^(dl|decilitres?)$/, 'ml', 100],
  [/^(cl|centilitres?)$/, 'ml', 10],
  [/^(ml|millilitres?)$/, 'ml', 1],
  [/^(c\.? ?a\.? ?s\.?|cas|cs|c\.? a soupe|cuilleres? a soupe|cuil\.? a soupe|cuillere a soupe)$/, 'cas', 1],
  [/^(c\.? ?a\.? ?c\.?|cac|cc|c\.? a cafe|cuilleres? a cafe|cuil\.? a cafe|cuillere a cafe)$/, 'cac', 1],
]

function famille(unite: string): { famille: Famille; facteur: number; libelle: string } {
  const u = sansAccents(unite.toLowerCase()).replace(/\s+/g, ' ').trim()
  if (!u) return { famille: 'piece', facteur: 1, libelle: '' }
  for (const [re, f, k] of UNITES) if (re.test(u)) return { famille: f, facteur: k, libelle: unite }
  // Autre unité (pincée, tranche, sachet, gousse…) : on additionne entre mêmes mots, au singulier.
  const mot = u.split(' ').map(singulier).join(' ')
  return { famille: mot, facteur: 1, libelle: unite.replace(/s$/i, '') }
}

function ecrireTotal(f: Famille, v: number, libelle: string): string {
  if (f === 'g') return v >= 1000 ? `${ecrireNombre(Math.round(v / 50) / 20, false)} kg` : `${Math.round(v)} g`
  if (f === 'ml') {
    if (v >= 1000) return `${ecrireNombre(Math.round(v / 50) / 20, false)} l`
    if (v >= 50 && Math.round(v) % 5 === 0) return `${ecrireNombre(v / 10, false)} cl`
    return `${Math.round(v)} ml`
  }
  if (f === 'cas') return `${ecrireNombre(Math.round(v * 4) / 4, true)} c. à soupe`
  if (f === 'cac') return `${ecrireNombre(Math.round(v * 4) / 4, true)} c. à café`
  const n = ecrireNombre(Math.max(0.25, Math.round(v * 4) / 4), true)
  if (f === 'piece') return n
  return `${n} ${v >= 2 && !/[sx]$/.test(libelle) ? libelle + 's' : libelle}`
}

/* ---------- Rayons ---------- */

const MOTS_RAYONS: [Rayon, RegExp][] = [
  ['epices', /\b(sel|poivre|paprika|cumin|curry|thym|laurier|origan|herbe de provence|cannelle|muscade|piment|curcuma|gingembre moulu|vanille|huile|vinaigre|moutarde|ketchup|mayonnaise|sauce soja|bouillon|levure|bicarbonate|epice|basilic seche|sauce)\b/],
  ['fruits-legumes', /\b(oignon|echalote|ail|poivron|tomate cerise|tomate|carotte|courgette|aubergine|pomme de terre|patate|salade|laitue|epinard|champignon|brocoli|chou|poireau|celeri|concombre|avocat|citron|citron vert|orange|pomme|poire|banane|fraise|framboise|myrtille|mangue|ananas|raisin|herbe|persil|coriandre|basilic|ciboulette|menthe|aneth|gingembre|potiron|butternut|haricot vert|petit pois|radis|betterave|patate douce|fenouil|mais doux|legume|fruit)\b/],
  ['boucherie', /\b(poulet|boeuf|veau|porc|agneau|canard|dinde|steak|viande|hache|jambon|lardon|bacon|chorizo|saucisse|merguez|saumon|thon frais|cabillaud|crevette|poisson|moule|filet|escalope|cuisse|blanc de poulet|magret|pancetta|coppa|lardons)\b/],
  ['cremerie', /\b(lait|creme|beurre|oeuf|fromage|parmesan|mozzarella|feta|chevre|emmental|gruyere|comte|cheddar|ricotta|mascarpone|yaourt|yogourt|burrata|stracciatella|roquefort|reblochon|camembert|brie)\b/],
  ['boulangerie', /\b(pain|baguette|brioche|tortilla|wrap|pita|burger bun|bun)\b/],
  ['boissons', /\b(vin|biere|eau gazeuse|jus|alcool|rhum|cognac|porto|cidre|sirop)\b/],
  ['epicerie', /\b(pate|riz|farine|sucre|chocolat|semoule|quinoa|lentille|pois chiche|haricot rouge|conserve|concentre|coulis|sauce tomate|tomate concassee|lait de coco|noix|amande|noisette|cacahuete|pignon|graine|biscuit|chapelure|maizena|fecule|miel|confiture|cafe|the|olive|cornichon|capre|thon|sardine|nouille|vermicelle|gnocchi|pate feuilletee|pate brisee)\b/],
]

export function rayonDe(cle: string): Rayon {
  // « lait de coco » est en épicerie, « tomate concassée » aussi : on teste l'épicerie d'abord pour ces cas précis.
  if (/\b(lait de coco|lait coco|tomate concassee|sauce tomate|concentre de tomate|pate feuilletee|pate brisee|pates?)\b/.test(cle)) return 'epicerie'
  for (const [r, re] of MOTS_RAYONS) if (re.test(cle)) return r
  return 'autres'
}

/* ---------- Regroupement ---------- */

type Groupe = { noms: string[]; totaux: Map<Famille, { v: number; libelle: string }>; flou: boolean; recettes: Set<string> }

/** Regroupe les ingrédients de toutes les recettes (déjà recalculées pour le bon nombre de personnes). */
export function regrouper(entrees: EntreeCourses[]): LigneCourses[] {
  const groupes = new Map<string, Groupe>()
  for (const e of entrees) {
    for (const i of e.ingredients) {
      // « 2 gousses d'ail » écrit dans le nom : la gousse est l'unité.
      let nom = i.nom
      let quantite = i.quantite
      const gousse = nom.match(/^\s*gousses?\s+d['’]\s*(.+)$/i)
      if (gousse) {
        nom = gousse[1]
        if (quantite && !/gousse/i.test(quantite)) quantite = `${quantite} gousse`
      }
      const cle = cleProduit(nom)
      let g = groupes.get(cle)
      if (!g) groupes.set(cle, (g = { noms: [], totaux: new Map(), flou: false, recettes: new Set() }))
      g.noms.push(nom.replace(/\s*\([^)]*\)/g, '').trim())
      g.recettes.add(e.titre)
      const q = lireQuantite(quantite)
      if (!q) {
        g.flou = true
        continue
      }
      const { famille: f, facteur, libelle } = famille(q.unite)
      const v = (q.max !== undefined ? (q.valeur + q.max) / 2 : q.valeur) * facteur
      const t = g.totaux.get(f)
      if (t) t.v += v
      else g.totaux.set(f, { v, libelle })
    }
  }
  const lignes: LigneCourses[] = []
  for (const [cle, g] of groupes) {
    // Cuillères + volume du même produit : on passe les cuillères en ml (1 c. à soupe = 15 ml, 1 c. à café = 5 ml).
    const ml = g.totaux.get('ml')
    if (ml) {
      for (const [f, k] of [['cas', 15], ['cac', 5]] as const) {
        const c = g.totaux.get(f)
        if (c) {
          ml.v += c.v * k
          g.totaux.delete(f)
        }
      }
    }
    // Deux sortes de cuillères seulement : tout en cuillères à soupe (3 c. à café = 1 c. à soupe).
    const cas = g.totaux.get('cas')
    const cac = g.totaux.get('cac')
    if (cas && cac) {
      cas.v += cac.v / 3
      g.totaux.delete('cac')
    }
    const ordre = (f: Famille) => (f === 'piece' ? 0 : f === 'g' ? 2 : f === 'ml' ? 3 : 1)
    const parties = [...g.totaux.entries()].sort((a, b) => ordre(a[0]) - ordre(b[0])).map(([f, t]) => ecrireTotal(f, t.v, t.libelle))
    const quantite = parties.length ? parties.join(' + ') : 'selon besoin'
    // Nom affiché : le plus fréquent, à égalité le plus court ; majuscule en tête.
    const compte = new Map<string, number>()
    for (const n of g.noms) compte.set(n.toLowerCase(), (compte.get(n.toLowerCase()) ?? 0) + 1)
    const nom = [...compte.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0]
    lignes.push({ cle, nom: nom.charAt(0).toUpperCase() + nom.slice(1), quantite, rayon: rayonDe(cle), recettes: [...g.recettes] })
  }
  const rang = (r: Rayon) => RAYONS.findIndex((x) => x.id === r)
  return lignes.sort((a, b) => rang(a.rayon) - rang(b.rayon) || a.nom.localeCompare(b.nom, 'fr'))
}

/** La liste en texte simple (à coller dans Notes ou à envoyer), rayon par rayon, sans ce qui est coché. */
export function texteCourses(lignes: LigneCourses[], coches: Set<string>, ajouts: { texte: string; coche: boolean }[]): string {
  const blocs: string[] = []
  for (const r of RAYONS) {
    const l = lignes.filter((x) => x.rayon === r.id && !coches.has(x.cle))
    if (l.length) blocs.push(`${r.nom.toUpperCase()}\n` + l.map((x) => `- ${x.nom} : ${x.quantite}`).join('\n'))
  }
  const libres = ajouts.filter((a) => !a.coche)
  if (libres.length) blocs.push('EN PLUS\n' + libres.map((a) => `- ${a.texte}`).join('\n'))
  return blocs.join('\n\n')
}

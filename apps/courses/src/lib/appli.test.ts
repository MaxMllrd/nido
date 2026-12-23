import { describe, expect, it } from 'vitest'
import { CATALOGUE, classer, cleArticle, corriger, ORDRE_RAYONS, suggerer, type Rayon } from './catalogue'
import { Depot, type Source } from './depot'
import { appliquer, articles, finDesCourses, VIDE, type Fiche, type Liste, type Op } from './liste'
import { lienProduit, lireLieux, lireMagasins, magasinsAutour, nouveauMagasin } from './magasins'
import { appliquerMemoire, apprendreOrdre, MEMOIRE_VIDE, ordreComplet } from './memoire'
import { lireReponse } from './orthographe'
import { changerQuantite } from './quantite'
import { lireSaisie } from './saisie'

describe('fichiers communs avec Recettes', () => {
  const ici = import.meta.glob<string>('./{courses,portions,ia,serveur}.ts', { query: '?raw', import: 'default', eager: true })
  const labas = import.meta.glob<string>('../../../recettes/src/lib/{courses,portions,ia,serveur}.ts', { query: '?raw', import: 'default', eager: true })
  it.each(['courses', 'portions', 'ia', 'serveur'])('%s.ts est identique à celui de Recettes', (f) => {
    expect(ici[`./${f}.ts`]).toBeTruthy()
    expect(ici[`./${f}.ts`]).toBe(labas[`../../../recettes/src/lib/${f}.ts`])
  })
})

describe('saisie libre', () => {
  const lu = (t: string) => lireSaisie(t).map((x) => (x.quantite ? `${x.quantite}|${x.nom}` : x.nom))
  it('lit les quantités avant ou après', () => {
    expect(lu('2 kg de tomates')).toEqual(['2 kg|Tomates'])
    expect(lu('200g de farine')).toEqual(['200 g|Farine'])
    expect(lu('lait x3')).toEqual(['3|Lait'])
    expect(lu('pommes 1,5 kg')).toEqual(['1,5 kg|Pommes'])
    expect(lu('une baguette')).toEqual(['Baguette'])
    expect(lu("de l'huile d'olive")).toEqual(["Huile d'olive"])
    expect(lu('deux pains')).toEqual(['2|Pains'])
    expect(lu('6 œufs')).toEqual(['6|Œufs'])
    expect(lu("2 bouteilles d'eau")).toEqual(['2 bouteilles|Eau'])
    expect(lu('eau 6x1,5 l')).toEqual(['6x1,5 l|Eau'])
    expect(lu('3 gousses de vanille')).toEqual(['3 gousses|Vanille'])
  })
  it('ne prend pas un nom pour une quantité', () => {
    expect(lu('7up')).toEqual(['7up'])
    expect(lu('Coca 0')).toEqual(['Coca 0'])
    expect(lu('1664')).toEqual(['1664'])
    expect(lu('lait 1/2 écrémé')).toEqual(['Lait 1/2 écrémé'])
    expect(lu('2 gâteaux')).toEqual(['2|Gâteaux'])
    expect(lu('2 lasagnes')).toEqual(['2|Lasagnes'])
  })
  it('sépare plusieurs articles', () => {
    expect(lu('lait, 6 œufs et du pain')).toEqual(['Lait', '6|Œufs', 'Pain'])
    expect(lu('- Beurre\n- Riz\n')).toEqual(['Beurre', 'Riz'])
    expect(lu('1,5 kg de pommes, thé')).toEqual(['1,5 kg|Pommes', 'Thé'])
    expect(lu('chips sel et vinaigre maison')).toEqual(['Chips sel et vinaigre maison'])
    expect(lu(' , ;\n')).toEqual([])
  })
})

describe('orthographe sans IA', () => {
  const c = (t: string) => { const r = corriger(t); return r && r.sur ? r.produit.nom : null }
  it('corrige accents, pluriels et petites fautes', () => {
    expect(c('oeuf')).toBe('Œufs')
    expect(c('creme fraiche')).toBe('Crème fraîche')
    expect(c('tomatte')).toBe('Tomates')
    expect(c('champignion')).toBe('Champignons')
    expect(c('papier toillette')).toBe('Papier toilette')
    expect(c('courgete')).toBe('Courgettes')
  })
  it('ne transforme pas un produit en un autre', () => {
    expect(c('Kiri')).toBe('Kiri')
    expect(c('Boursin')).toBe('Boursin')
    expect(c('levain')).toBeNull()
    expect(c('tarama')).toBeNull()
    expect(c('panais')).toBeNull()
    expect(c('pâté')).toBe('Pâté')
    expect(c('pate')).toBe('Pâtes')
    expect(corriger('riz')?.produit.nom).toBe('Riz')
  })
  it('laisse tranquille ce que la personne achète déjà', () => {
    const h = [{ nom: 'Tomatta', cle: 'tomatta', emoji: '🍅', rayon: 'epicerie' as const }]
    expect(corriger('tomatta', h)?.produit.nom).toBe('Tomatta')
  })
  it('catalogue sans doublon, suggestions et classement', () => {
    expect(new Set(CATALOGUE.map((p) => p.cle)).size).toBe(CATALOGUE.length)
    expect(suggerer('tom').map((p) => p.nom).slice(0, 2)).toEqual(['Tomates', 'Tomates cerises'])
    expect(suggerer('fromge')[0].nom).toBe('Fromage')
    expect(classer('Yaourts à la vanille bio').rayon).toBe('yaourts')
    expect(classer('Truc inconnu').rayon).toBe('autres')
  })
})

describe('réponse de l’IA', () => {
  it('garde ce qui est valable, remplace le reste', () => {
    expect(lireReponse('```json\n{"articles":[{"nom":"kombucha","quantite":2,"rayon":"nimporte","emoji":"<b>"},{"nom":""}]}\n```'))
      .toEqual([{ nom: 'Kombucha', quantite: '2', rayon: 'autres', emoji: '🛒' }])
    expect(lireReponse('désolé')).toBeNull()
    expect(lireReponse('{"articles":[]}')).toBeNull()
  })
})

const ajout = (id: string, texte: string, coche = false, quantite = '') => ({ id, texte, coche, quantite })
const quiche: Fiche = { id: 'q', titre: 'Quiche', contenu: { titre: 'Quiche', portions: '', personnes: 2, ingredients: [{ nom: 'œufs', quantite: '3' }, { nom: 'lardons', quantite: '200 g' }] } }

describe('liste commune avec Recettes', () => {
  const l: Liste = { selection: [{ fiche: 'q', personnes: 4 }], coches: [], ajouts: [ajout('1', 'Œufs', false, '6'), ajout('2', 'Fromage'), ajout('3', 'Fromage râpé')] }
  it('réunit un article et l’ingrédient de recette du même nom', () => {
    const a = articles(l, [quiche])
    const oeufs = a.filter((x) => cleArticle(x.nom) === 'oeuf')
    expect(oeufs).toHaveLength(1)
    expect(oeufs[0]).toMatchObject({ quantite: '6 + 6', ids: ['1'], recettes: ['Quiche'] })
    expect(a.map((x) => x.nom)).toEqual(expect.arrayContaining(['Fromage', 'Fromage râpé']))
  })
  it('change le nombre de personnes d’une recette, ou l’enlève avec ses ingrédients', () => {
    const l: Liste = { selection: [{ fiche: 'f', personnes: 2, titre: 'Omelette', base: 2, ingredients: [{ nom: 'œufs', quantite: '4' }] }], coches: [], ajouts: [] }
    expect(articles(appliquer(l, { t: 'personnes', fiche: 'f', n: 4 }), [])[0].quantite).toBe('8')
    expect(articles(appliquer(l, { t: 'retirer-recette', fiche: 'f' }), [])).toEqual([])
  })
  it('terminer enlève ce qui est pris, et la recette seulement quand tout est pris', () => {
    const lardons = articles(l, [quiche]).find((x) => x.nom === 'Lardons')!
    const un = appliquer(l, { t: 'cocher', ids: [], cle: lardons.cleRecette, valeur: true })
    const f1 = finDesCourses(un, articles(un, [quiche]), [quiche])
    expect(f1).toMatchObject({ ids: [], fiches: [], cles: [] })
    const oeufs = articles(l, [quiche])[1].cleRecette === lardons.cleRecette ? articles(l, [quiche])[0] : articles(l, [quiche])[1]
    const deux = appliquer(un, { t: 'cocher', ids: oeufs.ids, cle: oeufs.cleRecette, valeur: true })
    const fin = appliquer(deux, finDesCourses(deux, articles(deux, [quiche]), [quiche]))
    expect(fin).toMatchObject({ selection: [], coches: [] })
    expect(fin.ajouts.map((x) => x.id)).toEqual(['2', '3'])
  })
})

describe('dépôt : hors ligne et à deux', () => {
  const memoire = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
  const op = (id: string): Op => ({ t: 'ajouter', article: ajout(id, id) })
  const attendre = () => new Promise((r) => setTimeout(r, 5))
  function serveur() {
    const s = { liste: VIDE as Liste, panne: null as unknown, ecritures: 0 }
    const source: Source<Liste> = {
      lire: async () => { if (s.panne) throw s.panne; return s.liste },
      ecrire: async (f) => { if (s.panne) throw s.panne; s.ecritures++; return (s.liste = f(s.liste)) },
    }
    return { s, source }
  }
  it('garde les gestes sans réseau, même après fermeture, puis les rejoue sur la dernière version', async () => {
    const { s, source } = serveur()
    const st = memoire()
    s.panne = new TypeError('Failed to fetch')
    const a = new Depot(`x`, source, appliquer, VIDE, st)
    a.faire(op('lait'))
    await attendre()
    expect(a.horsLigne).toBe(true)
    expect(a.etat().ajouts).toHaveLength(1)
    s.panne = null
    s.liste = { ...VIDE, ajouts: [ajout('lea', 'pain')] }
    const b = new Depot(`x`, source, appliquer, VIDE, st)
    expect(b.etat().ajouts).toHaveLength(1)
    await b.relire()
    await attendre()
    expect(s.liste.ajouts.map((x) => x.id)).toEqual(['lea', 'lait'])
    expect(b.file).toHaveLength(0)
    await a.envoyer() // la même opération rejouée ne double rien
    expect(s.liste.ajouts).toHaveLength(2)
  })
  it('abandonne et prévient quand le serveur refuse', async () => {
    const { s, source } = serveur()
    s.panne = { code: '42501', message: 'rls' }
    const a = new Depot('x', source, appliquer, VIDE, memoire())
    a.faire(op('lait'))
    await attendre()
    expect(a.file).toHaveLength(0)
    expect(a.erreur).not.toBe('')
    expect(a.etat().ajouts).toHaveLength(0)
  })
})

describe('magasin', () => {
  it('apprend l’ordre du trajet sans déplacer les rayons non visités', () => {
    const o = apprendreOrdre(['fruits-legumes', 'boulangerie', 'boucherie', 'cremerie'], ['cremerie', 'fruits-legumes', 'boucherie'])
    expect(o.slice(0, 7)).toEqual(['cremerie', 'boulangerie', 'fruits-legumes', 'charcuterie', 'poisson', 'traiteur', 'boucherie'])
    expect(new Set(o).size).toBe(ORDRE_RAYONS.length)
  })
  it('note et efface un emplacement', () => {
    const m = nouveauMagasin("Carrefour L'Isle-Adam", '', 'c')
    let x = appliquerMemoire(MEMOIRE_VIDE, { t: 'magasin', magasin: m })
    x = appliquerMemoire(x, { t: 'place', id: 'c', cle: 'lait', texte: ' allée 12 ' })
    expect(x.magasins[0].places).toEqual({ lait: 'allée 12' })
    expect(appliquerMemoire(x, { t: 'place', id: 'c', cle: 'lait', texte: '' }).magasins[0].places).toEqual({})
    expect(appliquerMemoire(x, { t: 'retirer-magasin', id: 'c' }).actif).toBeNull()
  })
  it('liens et magasins trouvés', () => {
    expect(lienProduit(nouveauMagasin('Carrefour Market'), 'crème fraîche').url).toBe('https://www.carrefour.fr/s?q=cr%C3%A8me%20fra%C3%AEche')
    expect(lienProduit(nouveauMagasin('Épicerie du coin'), 'lait')).toMatchObject({ direct: false })
    const r = lireMagasins([
      { type: 'way', id: 2, center: { lat: 49.2, lon: 2.2 }, tags: { name: 'Loin' } },
      { type: 'node', id: 1, lat: 49.1, lon: 2.2, tags: { name: 'Hyper', brand: 'Auchan', 'addr:city': 'Ici' } },
      { type: 'node', id: 3, lat: 49.1, lon: 2.2 },
    ], { lat: 49.1, lon: 2.2 })
    expect(r.map((x) => x.magasin.nom)).toEqual(['Hyper', 'Loin'])
    expect(r[0].magasin).toMatchObject({ enseigne: 'auchan', adresse: 'Ici' })
  })
})

it('boutons − et +', () => {
  expect(['', '3', '500 g', '1 kg'].map((q) => changerQuantite(q, 1))).toEqual(['2', '4', '600 g', '1,5 kg'])
  expect(['', '1', '100 g', '1 kg'].map((q) => changerQuantite(q, -1))).toEqual(['', '', '90 g', '0,5 kg'])
})

describe('recherche de magasins', () => {
  const ici = { lat: 49.11, lon: 2.22 }
  const lieu = { osm_type: 'way', osm_id: 7, lat: '49.12', lon: '2.23', name: 'Carrefour', address: { house_number: '1', road: 'rue Neuve', town: "L'Isle-Adam" } }
  it('lit les lieux de Nominatim', () => {
    const r = lireLieux([lieu, lieu, { ...lieu, osm_id: 8, name: undefined, extratags: { brand: 'Lidl' } }], ici)
    expect(r.map((x) => x.magasin.nom)).toEqual(['Carrefour', 'Lidl'])
    expect(r[0].magasin).toMatchObject({ enseigne: 'carrefour', adresse: "1 rue Neuve, L'Isle-Adam", id: 'osm-way-7' })
  })
  it('passe à Nominatim quand tous les serveurs Overpass sont saturés', async () => {
    const appels: string[] = []
    const f = (async (u: string) => {
      appels.push(String(u))
      if (String(u).includes('overpass')) return new Response('trop', { status: 429 })
      return new Response(JSON.stringify([lieu]), { status: 200 })
    }) as unknown as typeof fetch
    const r = await magasinsAutour(ici, f)
    expect(r[0].magasin.nom).toBe('Carrefour')
    expect(appels.filter((u) => u.includes('overpass')).length).toBe(3)
    expect(appels.some((u) => u.includes('nominatim') && u.includes('bounded=1'))).toBe(true)
  })
  it('dit quoi faire quand rien ne répond', async () => {
    const f = (async () => { throw new Error('hors ligne') }) as unknown as typeof fetch
    await expect(magasinsAutour(ici, f)).rejects.toThrow(/écris le nom de ton magasin/)
  })
})

describe('rayons fins', () => {
  it('range chaque produit frais dans son rayon', () => {
    const r = (n: string) => classer(n).rayon
    expect([r('Fromage râpé'), r('Pâte à pizza'), r('Lait'), r('Yaourts'), r('Lardons'), r('Saumon fumé')])
      .toEqual(['fromages', 'traiteur', 'cremerie', 'yaourts', 'charcuterie', 'poisson'])
    expect([r('Camembert au lait cru'), r('Bière blonde d’abbaye'), r('Café'), r('Farine'), r('Chips'), r('Mozzarella di bufala')])
      .toEqual(['fromages', 'alcool', 'petit-dej', 'patisserie', 'aperitif', 'fromages'])
    expect(new Set(CATALOGUE.map((p) => p.cle)).size).toBe(CATALOGUE.length)
  })
  it('affine les articles enregistrés avant, sans toucher à un rayon choisi ailleurs', () => {
    const l: Liste = { ...VIDE, ajouts: [
      { id: 'a', texte: 'Fromage râpé', coche: false, rayon: 'cremerie' },
      { id: 'b', texte: 'Pâte à pizza', coche: false, rayon: 'cremerie' },
      { id: 'c', texte: 'Lait', coche: false, rayon: 'cremerie' },
      { id: 'd', texte: 'Mozzarella', coche: false, rayon: 'autres' },
      { id: 'e', texte: 'Farine', coche: false, rayon: 'epicerie' },
    ] }
    expect(articles(l, []).map((a) => a.rayon)).toEqual(['fromages', 'traiteur', 'cremerie', 'autres', 'patisserie'])
  })
  it('un magasin enregistré garde son trajet, les nouveaux rayons se glissent à côté', () => {
    const ancien = ['fruits-legumes', 'boulangerie', 'boucherie', 'cremerie', 'epicerie', 'epices', 'sucre', 'boissons', 'surgeles', 'hygiene', 'entretien', 'bebe', 'animaux', 'autres'] as Rayon[]
    expect(ordreComplet(ancien)).toEqual(ORDRE_RAYONS)
    const perso = ['surgeles', 'cremerie', ...ancien.filter((x) => x !== 'surgeles' && x !== 'cremerie')] as Rayon[]
    const o = ordreComplet(perso)
    expect(o.slice(0, 4)).toEqual(['surgeles', 'cremerie', 'yaourts', 'fromages'])
    expect(o.length).toBe(ORDRE_RAYONS.length)
  })
})

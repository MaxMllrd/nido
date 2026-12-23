import { describe, expect, it } from 'vitest'
import { lireRecette, message, nomFichier } from './recette'
import { fabriquerPdf, pourPdf } from './pdf'
import { plateformeDuLien, trouverLien } from './lecture'
import { credit } from './recette'

describe('lecture de la réponse de l’IA', () => {
  it('lit un JSON entouré de ```json et de texte', () => {
    const r = lireRecette('Voici :\n```json\n{"genre":"recette","titre":"Pâtes au citron","ingredients":[{"nom":"pâtes","quantite":"200 g"},"sel"],"etapes":["Cuire les pâtes."]}\n```')
    expect(r.genre).toBe('recette')
    expect(r.titre).toBe('Pâtes au citron')
    expect(r.ingredients).toEqual([{ nom: 'pâtes', quantite: '200 g' }, { nom: 'sel', quantite: '' }])
    expect(r.etapes).toEqual(['Cuire les pâtes.'])
    expect(r.astuces).toEqual([])
  })
  it('accepte les clés en anglais pour les ingrédients et borne les tailles', () => {
    const r = lireRecette(JSON.stringify({ titre: 'x'.repeat(500), ingredients: [{ name: 'eggs', quantity: 2 }], etapes: ['a'] }))
    expect(r.titre.length).toBe(200)
    expect(r.ingredients[0]).toEqual({ nom: 'eggs', quantite: '2' })
  })
  it('sans ingrédients ni étapes, ce n’est pas une recette', () => {
    const r = lireRecette('{"genre":"recette","titre":"Danse","points":["Bouger"]}')
    expect(r.genre).toBe('autre')
    expect(r.points).toEqual(['Bouger'])
  })
  it('refuse une réponse sans JSON', () => {
    expect(() => lireRecette('Désolé, je ne peux pas.')).toThrow(/lisible/)
    expect(() => lireRecette('{cassé}')).toThrow(/mal formée/)
  })
})

describe('texte envoyé à l’IA', () => {
  it('assemble description, sous-titres et texte ajouté', () => {
    const m = message({ lien: 'l', auteur: 'Chef', pseudo: 'chef', description: 'desc', transcription: 'dit', langue: 'fra-FR', texteAjoute: 'ajout' })
    expect(m).toContain('Auteur : Chef @chef')
    expect(m).toContain('sous-titres automatiques, fra-FR')
    expect(m).toContain('ajout')
  })
})

describe('liens et fichiers', () => {
  it('retrouve un lien TikTok dans un texte partagé', () => {
    expect(trouverLien('Regarde ! https://vm.tiktok.com/ZMabc/ 😋')).toBe('https://vm.tiktok.com/ZMabc/')
    expect(trouverLien('Short : https://youtube.com/shorts/dQw4w9WgXcQ?si=1')).toBe('https://youtube.com/shorts/dQw4w9WgXcQ?si=1')
    expect(trouverLien('http://www.marmiton.org/recettes/a.aspx')).toBe('https://www.marmiton.org/recettes/a.aspx')
    for (const mauvais of ['https://127.0.0.1/x', 'https://localhost/', 'https://nas.local/', 'https://site.fr:8080/', 'ftp://a.fr/', 'rien'])
      expect(trouverLien(mauvais)).toBeNull()
    expect(plateformeDuLien('https://www.instagram.com/reel/abc/')).toBe('instagram')
    expect(plateformeDuLien('https://tiktok.com.pirate.fr/x')).toBe('site')
  })
  it('nom de fichier sans accents', () => {
    expect(nomFichier('Crème brûlée à l’orange !')).toBe('creme-brulee-a-l-orange.pdf')
    expect(nomFichier('🍝')).toBe('recette.pdf')
  })
})

describe('PDF', () => {
  it('retire ce que les polices du PDF ne savent pas écrire', () => {
    expect(pourPdf('Crème 🍋 ½ tasse ⅓ œuf → four 180 °C')).toBe('Crème ½ tasse 1/3 œuf -> four 180 °C')
  })
  it('fabrique un PDF sur plusieurs pages si la recette est longue', () => {
    const r = lireRecette(JSON.stringify({
      genre: 'recette', titre: 'Lasagnes', portions: '6 personnes', preparation: '30 min', cuisson: '45 min',
      ingredients: Array.from({ length: 30 }, (_, i) => ({ nom: `ingrédient ${i}`, quantite: `${i} g` })),
      etapes: Array.from({ length: 20 }, (_, i) => `Étape ${i} : ${'mélanger longuement '.repeat(8)}`),
      astuces: ['Laisser reposer.'], manques: 'Quantité de sel estimée.',
    }))
    const doc = fabriquerPdf(r, { lien: 'https://www.tiktok.com/@chef/video/1', auteur: 'Chef' })
    expect(doc.getNumberOfPages()).toBeGreaterThan(1)
    const octets = doc.output('arraybuffer')
    expect(new TextDecoder().decode(octets.slice(0, 5))).toBe('%PDF-')
  })
})

describe('images pour l’IA', async () => {
  const { contenu } = await import('./ia')
  it('format OpenAI (Gemini, Mistral, OpenAI, IA locale) et Anthropic', () => {
    const img = 'data:image/jpeg;base64,AAAA'
    expect(contenu('openai', 'texte', [])).toBe('texte')
    expect(contenu('openai', 'texte', [img])).toEqual([{ type: 'text', text: 'texte' }, { type: 'image_url', image_url: { url: img } }])
    expect(contenu('anthropic', 'texte', [img])).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
      { type: 'text', text: 'texte' },
    ])
  })
  it('numéro de la photo choisie par l’IA', () => {
    expect(lireRecette('{"titre":"a","etapes":["b"],"image":3}').image).toBe(3)
    expect(lireRecette('{"titre":"a","etapes":["b"],"image":"x"}').image).toBe(0)
    expect(lireRecette('{"titre":"a","etapes":["b"]}').image).toBe(0)
    expect(message({ lien: 'l', description: 'd' }, 8)).toContain('8 images')
  })
})

describe('texte simple', () => {
  it('ingrédients puis étapes', async () => {
    const { texteRecette } = await import('./recette')
    const t = texteRecette(lireRecette('{"titre":"Crêpes","ingredients":[{"nom":"farine","quantite":"250 g"}],"etapes":["Mélanger.","Cuire."]}'), 'https://www.tiktok.com/@a/video/1')
    expect(t.indexOf('INGRÉDIENTS')).toBeLessThan(t.indexOf('ÉTAPES'))
    expect(t).toContain('- 250 g farine')
    expect(t).toContain('2. Cuire.')
  })
})

describe('sources', () => {
  it('nomme la source selon la plateforme', () => {
    expect(credit({ lien: 'https://vm.tiktok.com/a', plateforme: 'tiktok' }, 'SeizeMay')).toBe('la vidéo de SeizeMay')
    expect(credit({ lien: 'https://youtu.be/a', plateforme: 'youtube' }, '')).toBe('le Short YouTube')
    expect(credit({ lien: 'https://www.marmiton.org/r', plateforme: 'site' }, 'Marie')).toBe('la recette de marmiton.org')
    expect(credit({ lien: 'https://vm.tiktok.com/a' }, '')).toBe('la vidéo TikTok')
  })
  it("dit à l'IA d'où vient le texte", () => {
    const m = message({ lien: 'https://www.750g.com/x', plateforme: 'site', pseudo: '750g.com', structuree: true, description: 'Titre : Quiche' }, 1)
    expect(m).toContain('Source : la recette de 750g.com.')
    expect(m).toContain('Recette publiée par le site :\nTitre : Quiche')
    expect(m).toContain('Une image est jointe')
  })
})

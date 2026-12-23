// Recette structurée : ce que l'IA doit renvoyer, et comment on lit (et nettoie) sa réponse.

export type Ingredient = { nom: string; quantite: string }

export type Recette = {
  genre: 'recette' | 'autre'
  /** Type de contenu reconnu (ex. « recette », « astuce ménage », « humour »). */
  categorie: string
  titre: string
  resume: string
  portions: string
  /** Nombre de personnes (pour recalculer les quantités) ; 0 = inconnu. */
  personnes: number
  preparation: string
  cuisson: string
  ingredients: Ingredient[]
  etapes: string[]
  astuces: string[]
  /** Pour un contenu qui n'est pas une recette : les points à retenir. */
  points: string[]
  /** Ce que l'IA a dû deviner ou qui manquait (quantités non dites…). */
  manques: string
  /** Numéro (à partir de 1) de l'image de la vidéo qui montre le mieux le plat fini ; 0 = aucune. */
  image: number
}

/** Ce qui a été lu (TikTok, YouTube, Instagram, site de recettes) ou collé à la main. */
export type Source = {
  lien: string
  plateforme?: 'tiktok' | 'youtube' | 'instagram' | 'site'
  titre?: string
  /** Le site donnait une recette structurée (schema.org). */
  structuree?: boolean
  auteur?: string
  pseudo?: string
  description?: string
  transcription?: string
  langue?: string
  texteAjoute?: string
  miniature?: string | null
  duree?: number | null
}

export const CONSIGNE = `Tu reçois le texte d'une vidéo courte (TikTok, Short YouTube, Reel Instagram : description et transcription)
ou d'une page de recette, et parfois des images numérotées dans l'ordre (images tirées de la vidéo, photos d'un carrousel,
photo de la recette). Sers-toi des images : ingrédients montrés, quantités et textes écrits dessus.
1. Dis de quel type de contenu il s'agit.
2. Si c'est une recette de cuisine (ou de boisson, de pâtisserie…), extrais-la fidèlement :
   tous les ingrédients cités avec leur quantité, et les étapes dans l'ordre, en phrases courtes à l'impératif.
   N'invente pas d'ingrédient. Si une quantité n'est pas dite, propose une quantité raisonnable suivie de « (estimé) »,
   ou laisse "" si c'est « selon le goût ». Convertis les unités américaines (cups, oz, °F) en unités françaises.
3. Sinon, résume le contenu et donne les points à retenir.
Réponds en français, même si la vidéo est dans une autre langue.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour, de cette forme :
{"genre":"recette" ou "autre","categorie":"…","titre":"…","resume":"une ou deux phrases","portions":"4 personnes" ou "",
"personnes": nombre de personnes (estime-le si la vidéo ne le dit pas, 0 si ce n'est pas une recette),
"preparation":"15 min" ou "","cuisson":"20 min" ou "","ingredients":[{"nom":"farine","quantite":"200 g"}],
"etapes":["…"],"astuces":["…"],"points":["…"],"manques":"ce qui était flou ou estimé, ou \\"\\"",
"image": numéro de l'image qui montre le mieux le plat fini (appétissant, net), ou 0 s'il n'y a pas d'image ou aucune ne convient}`

/** Texte envoyé à l'IA (borné, pour rester dans les limites gratuites). */
export function message(s: Source, images = 0): string {
  const parties = [
    `Source : ${nomSource(s)}.`,
    images > 1 ? `${images} images sont jointes, numérotées de 1 à ${images} dans l'ordre.` : images === 1 ? 'Une image est jointe (numéro 1).' : '',
    s.auteur || s.pseudo ? `Auteur : ${[s.auteur, s.pseudo && (s.plateforme === 'site' ? s.pseudo : '@' + s.pseudo)].filter(Boolean).join(' ')}` : '',
    s.description
      ? `${s.plateforme === 'site' ? (s.structuree ? 'Recette publiée par le site' : 'Texte de la page') : 'Description'} :\n${s.description.slice(0, s.plateforme === 'site' ? 14000 : 6000)}`
      : '',
    s.transcription ? `Ce qui est dit dans la vidéo (sous-titres automatiques${s.langue ? ', ' + s.langue : ''}) :\n${s.transcription.slice(0, 15000)}` : '',
    s.texteAjoute ? `Texte ajouté par l'utilisateur (commentaire épinglé, recette recopiée…) :\n${s.texteAjoute.slice(0, 8000)}` : '',
  ].filter(Boolean)
  return parties.join('\n\n')
}

/** « la vidéo TikTok », « le Short YouTube »… (pour la fiche, le PDF et l'IA). */
export function nomSource(s: Pick<Source, 'plateforme' | 'pseudo' | 'lien'>): string {
  switch (s.plateforme ?? 'tiktok') {
    case 'youtube': return 'le Short YouTube'
    case 'instagram': return 'le Reel Instagram'
    case 'site': {
      let site = s.pseudo
      try { site ||= new URL(s.lien).hostname.replace(/^www\./, '') } catch { /* lien collé */ }
      return `la recette de ${site || 'ce site'}`
    }
    default: return 'la vidéo TikTok'
  }
}

/** « la vidéo de SeizeMay », « le Short de Chef », « la recette de marmiton.org ». */
export function credit(s: Pick<Source, 'plateforme' | 'pseudo' | 'lien'>, auteur: string): string {
  if (!auteur || s.plateforme === 'site') return nomSource(s)
  const court = { tiktok: 'la vidéo', youtube: 'le Short', instagram: 'le Reel' }[s.plateforme ?? 'tiktok']
  return `${court} de ${auteur}`
}

const chaine = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '')
const liste = (v: unknown, max = 60): string[] =>
  Array.isArray(v) ? v.map((x) => chaine(x, 1000)).filter(Boolean).slice(0, max) : []

/** Retire les ``` et le texte autour du JSON, puis lit l'objet. */
export function extraireJson(texte: string): unknown {
  const sans = texte.replace(/```(?:json)?/gi, '').trim()
  const debut = sans.indexOf('{')
  const fin = sans.lastIndexOf('}')
  if (debut < 0 || fin <= debut) throw new Error("L'IA n'a pas renvoyé de recette lisible.")
  try {
    return JSON.parse(sans.slice(debut, fin + 1))
  } catch {
    throw new Error("L'IA a renvoyé une réponse mal formée. Réessaie.")
  }
}

/** Valide et normalise la réponse de l'IA : on ne garde que des champs attendus, bornés en taille. */
export function lireRecette(texte: string): Recette {
  const o = extraireJson(texte) as Record<string, unknown>
  if (!o || typeof o !== 'object') throw new Error("L'IA n'a pas renvoyé de recette lisible.")
  const ingredients: Ingredient[] = Array.isArray(o.ingredients)
    ? o.ingredients
        .map((i): Ingredient | null => {
          if (typeof i === 'string') return i.trim() ? { nom: i.trim().slice(0, 200), quantite: '' } : null
          if (!i || typeof i !== 'object') return null
          const r = i as Record<string, unknown>
          const nom = chaine(r.nom ?? r.name, 200)
          return nom ? { nom, quantite: chaine(r.quantite ?? r.quantity, 100) } : null
        })
        .filter((i): i is Ingredient => !!i)
        .slice(0, 80)
    : []
  const etapes = liste(o.etapes)
  const genre = o.genre === 'autre' || (!ingredients.length && !etapes.length) ? 'autre' : 'recette'
  const titre = chaine(o.titre, 200) || (genre === 'recette' ? 'Recette sans titre' : 'Contenu sans titre')
  return {
    genre,
    categorie: chaine(o.categorie, 60) || (genre === 'recette' ? 'recette' : 'autre'),
    titre,
    resume: chaine(o.resume, 1000),
    portions: chaine(o.portions, 60),
    personnes: Number.isInteger(Number(o.personnes)) && Number(o.personnes) > 0 && Number(o.personnes) <= 100 ? Number(o.personnes) : 0,
    preparation: chaine(o.preparation, 60),
    cuisson: chaine(o.cuisson, 60),
    ingredients,
    etapes,
    astuces: liste(o.astuces, 20),
    points: liste(o.points, 30),
    manques: chaine(o.manques, 1000),
    image: Number.isInteger(Number(o.image)) && Number(o.image) > 0 ? Number(o.image) : 0,
  }
}

/** Nom de fichier propre pour le PDF : « Pâtes au citron.pdf » → « pates-au-citron.pdf ». */
export function nomFichier(titre: string): string {
  const base = titre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${base || 'recette'}.pdf`
}

/** La recette en texte simple (à coller dans Notes, un message…) : ingrédients d'abord, puis étapes. */
export function texteRecette(r: Recette, lien: string): string {
  const infos = [r.portions && `Pour ${r.portions.replace(/^pour\s+/i, '')}`, r.preparation && `Préparation ${r.preparation}`, r.cuisson && `Cuisson ${r.cuisson}`]
    .filter(Boolean).join(' · ')
  const blocs = [
    r.titre.toUpperCase(),
    [infos, r.resume].filter(Boolean).join('\n'),
    r.genre === 'recette' && r.ingredients.length
      ? 'INGRÉDIENTS\n' + r.ingredients.map((i) => `- ${i.quantite ? i.quantite + ' ' : ''}${i.nom}`).join('\n') : '',
    r.genre === 'recette' && r.etapes.length ? 'ÉTAPES\n' + r.etapes.map((e, k) => `${k + 1}. ${e}`).join('\n') : '',
    r.astuces.length ? 'ASTUCES\n' + r.astuces.map((a) => `- ${a}`).join('\n') : '',
    r.genre === 'autre' && r.points.length ? 'À RETENIR\n' + r.points.map((p) => `- ${p}`).join('\n') : '',
    r.manques ? `À vérifier : ${r.manques}` : '',
    `Source : ${lien}`,
  ]
  return blocs.filter(Boolean).join('\n\n')
}

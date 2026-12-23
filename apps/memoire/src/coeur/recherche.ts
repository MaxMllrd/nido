/** Recherche par mots, faite sur l'appareil : rien de ce qu'on cherche ne part sur le réseau. */
import type { Note } from './types'

/** Ce qu'on sait du contenu des documents d'une note : le premier passage qui contient ce mot (précédé d'une espace). */
export type DansDocuments = (n: Note, mot: string) => { nom: string; texte: string } | null

/** Sans accents ni majuscules. */
export const simplifier = (s: string) => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{M}/gu, '')

/** Le texte d'une note sans ses signes de mise en forme (voir riche.ts). */
export const brut = (markdown: string) => markdown
  .replace(/^([ \t>]*)(?:#{1,6} |[-*+] \[ \] |[-*+] )/gm, '$1').replace(/^([ \t>]*)\[[xX]\] |^([ \t>]*)[-*+] \[[xX]\] /gm, '$1$2✓ ')
  .replace(/(?<!\\)(\*\*|~~)/g, '').replace(/(?<![\\\p{L}\p{N}*])\*(?=\S)([^*\n]+?)(?<![\s\\])\*(?![\p{L}\p{N}*])/gu, '$1')
  .replace(/\\([!-/:-@[-`{-~])/g, '$1')

/** Les mots d'une recherche, sans la marque du pluriel : « recettes » trouve « recette ». */
export const motsDe = (s: string): string[] =>
  simplifier(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m))

/** Un espace devant chaque mot : on cherche des débuts de mots (« été » ne doit pas trouver « prêtée »). */
export const enMots = (s: string) => ` ${simplifier(s).split(/[^\p{L}\p{N}]+/u).join(' ')}`

type Indexee = { titre: string; etiquettes: string; reste: string }
// Une note modifiée est un nouvel objet : elle est donc réindexée toute seule.
const index = new WeakMap<Note, Indexee>()
function indexer(n: Note): Indexee {
  let i = index.get(n)
  if (!i) index.set(n, (i = { titre: enMots(n.titre), etiquettes: enMots(`${n.etiquettes.join(' ')} ${n.dossier ?? ''}`), reste: enMots(`${brut(n.texte)} ${n.lien ?? ''} ${(n.fichiers ?? []).map((f) => f.nom).join(' ')}`) }))
  return i
}

/** Notes qui contiennent tous les mots : ceux du titre comptent le plus, puis ceux des étiquettes. */
export function chercher<T extends { note: Note }>(liste: T[], recherche: string, documents?: DansDocuments): T[] {
  const mots = motsDe(recherche).map((m) => ` ${m}`)
  if (!mots.length) return liste
  return liste
    .flatMap((x) => {
      const i = indexer(x.note)
      let score = 0
      for (const m of mots) {
        const points = i.titre.includes(m) ? 9 : i.etiquettes.includes(m) ? 4 : i.reste.includes(m) || documents?.(x.note, m) ? 1 : 0
        if (!points) return []
        score += points
      }
      return [{ x, score }]
    })
    .sort((a, b) => b.score - a.score) // tri stable : à égalité, l'ordre de la liste reste
    .map(({ x }) => x)
}

/** Un passage du texte autour du premier mot trouvé, ou le début. */
export function extrait(n: Note, recherche: string, longueur = 140, documents?: DansDocuments): string {
  const mots = motsDe(recherche)
  // Trouvé seulement dans un document : c'est ce passage qu'on montre.
  const seul = documents && mots.find((m) => !Object.values(indexer(n)).some((x) => x.includes(` ${m}`)))
  const trouve = seul ? documents(n, ` ${seul}`) : null
  const texte = (trouve ? trouve.texte : brut(n.texte)).replace(/\s+/g, ' ').trim()
  // Un caractère simplifié peut en devenir deux (œ) : la position est approchée, ce qui suffit pour un extrait.
  const simple = simplifier(texte)
  const place = Math.min(...mots.map((m) => simple.search(new RegExp(`(?<![\\p{L}\\p{N}])${m}`, 'u'))).filter((i) => i >= 0), Infinity)
  const debut = place === Infinity || place < longueur / 2 ? 0 : place - 40
  return (trouve ? `${trouve.nom} : ` : '') + (debut ? '…' : '') + texte.slice(debut, debut + longueur) + (texte.length > debut + longueur ? '…' : '')
}

const VIDES = new Set(motsDe('au aux avec ce ces cet cette dans de des du elle en est et etait etre fait il ils je la le les leur lui ma mais me mes moi mon ne nos notre nous on ou où par pas pour qu que quel quelle quels quelles qui quoi sa se ses son sont sur ta te tes toi ton tu un une vos votre vous ai as avait avons ont comment combien quand pourquoi est-ce dit dis donne cherche trouve note notes document documents fichier fichiers pdf parle resume resumer resumé explique peux peut veux faut quelque chose tout toute tous toutes'))

/** Les mots d'une question en phrase qui aident à chercher. */
export const motsUtiles = (question: string): string[] => [...new Set(motsDe(question))].filter((m) => m.length > 1 && !VIDES.has(m))

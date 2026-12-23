// Lecture de ce que la personne tape ou dicte : « 2 kg de tomates, lait x3 et du pain » → trois articles avec leur quantité.
import { produitExact } from './catalogue'

export type Saisi = { nom: string; quantite: string }

const UNITE = String.raw`(?:kg|kilos?|g|grammes?|l|litres?|cl|ml|paquets?|bo[iî]tes?|bouteilles?|packs?|sachets?|briques?|pots?|tranches?|rouleaux?|barquettes?|bottes?|filets?|plaquettes?|canettes?|tubes?|gousses?|douzaines?)`
const NOMBRE = String.raw`(?:\d+\s*[x×]\s*\d+(?:[.,]\d+)?|\d+\/\d+|\d+(?:[.,]\d+)?|[½¼¾])`
const DEBUT = new RegExp(String.raw`^(${NOMBRE})\s*(?:(${UNITE})(?![a-zà-ÿ]))?\s*(?:[x×]\s+)?(?:de\s+la\s+|de\s+|d['’]\s*)?(.+)$`, 'i')
const FIN = new RegExp(String.raw`^(.+?)\s+(?:[x×]\s*(\d+)|(${NOMBRE})\s*(${UNITE})?)$`, 'i')
const MOTS: Record<string, string> = { deux: '2', trois: '3', quatre: '4', cinq: '5', six: '6', dix: '10', douze: '12' }

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const nul = (n: string) => /^0+([.,]0+)?$/.test(n)
const coller = (n: string, u?: string) => (u ? `${n.replace(/\s+/g, '')} ${u.toLowerCase()}` : n.replace(/\s+/g, ''))

export function lireArticle(texte: string): Saisi | null {
  let t = texte.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').slice(0, 120)
  if (!t) return null
  t = t.replace(/^(deux|trois|quatre|cinq|six|dix|douze)\s+/i, (_, m: string) => MOTS[m.toLowerCase()] + ' ')
    .replace(/^(?:(?:du|des|de la|une?|les?|la)\s+|(?:de l|l|d)['’]\s*)/i, '')
  if (produitExact(t)) return { nom: majuscule(t), quantite: '' }
  const d = t.match(DEBUT)
  // « 7up » n'est pas « 7 up » : il faut une unité ou une espace après le nombre.
  if (d && !nul(d[1]) && (d[2] || /\s/.test(t[d[1].length] ?? ''))) {
    return { nom: majuscule(d[3].trim()), quantite: coller(d[1], d[2]) }
  }
  const f = t.match(FIN)
  if (f && !nul(f[2] ?? f[3])) return { nom: majuscule(f[1].replace(/\s*:$/, '').trim()), quantite: coller(f[2] ?? f[3], f[4]) }
  return { nom: majuscule(t), quantite: '' }
}

/** Plusieurs articles d'un coup : virgules, retours à la ligne, et « et » quand les deux côtés sont des produits connus. */
export function lireSaisie(texte: string): Saisi[] {
  return texte
    .split(/[\n;•]+|,(?!\d)|(?<!\d),/)
    .flatMap((m) => {
      const parts = m.replace(/^\s*[-*–]\s+/, '').replace(/^\s*et\s+/i, '').split(/\s+et\s+/i)
      const lus = parts.map(lireArticle)
      return parts.length > 1 && lus.every((x) => x && produitExact(x.nom)) ? lus : [lireArticle(m.replace(/^\s*[-*–]\s+/, '').replace(/^\s*et\s+/i, ''))]
    })
    .filter((x): x is Saisi => !!x)
    .slice(0, 40)
}

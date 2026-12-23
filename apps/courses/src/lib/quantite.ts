import { ecrireNombre, lireQuantite } from './portions'

/** Boutons − et + : « » → 2, « 3 » → 4, « 500 g » → 600 g, « 1 kg » → 1,5 kg. À zéro, la quantité s'efface. */
export function changerQuantite(texte: string, sens: 1 | -1): string {
  if (!texte.trim()) return sens > 0 ? '2' : ''
  const q = lireQuantite(texte)
  if (!q) return texte
  const pas = /^(g|gr|grammes?|ml)\b/i.test(q.unite) ? (q.valeur < 100 || (q.valeur === 100 && sens < 0) ? 10 : 100) : /^(kg|kilos?|l|litres?)\b/i.test(q.unite) ? 0.5 : 1
  const v = Math.round((q.valeur + sens * pas) * 100) / 100
  return v > 0 ? [ecrireNombre(v, false), q.unite].filter(Boolean).join(' ') : ''
}

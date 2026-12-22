import type { OperationLue } from './types'

const chiffres = (s: string) => s.replace(/\D/g, '').length

/** Retire les IBAN et les longs numéros (compte, carte) d'un libellé. */
export function sansNumeros(s: string): string {
  return s
    .replace(/\bFR\d{2}(?:\s?[0-9A-Z]{4}){5}\s?[0-9A-Z]{3}\b/gi, '[IBAN]')
    .replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, (m) => (chiffres(m) >= 10 ? '[IBAN]' : m))
    .replace(/\d(?:[ -]?[\dX*]){10,}/g, (m) => (chiffres(m) >= 8 ? '[numéro]' : m))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Ce qu'on garde d'une opération. `masquerNoms` : un virement perd son libellé, donc le nom de la personne. */
export function nettoyer(o: OperationLue, masquerNoms: boolean): OperationLue {
  if (masquerNoms && [o.libelle, o.detail ?? ''].some((s) => /\b(VIR|VRT|VIREMENTS?|WERO|PAYLIB)\b/i.test(s))) {
    return { date: o.date, montant: o.montant, libelle: o.montant < 0 ? 'Virement envoyé' : 'Virement reçu' }
  }
  const r: OperationLue = { date: o.date, montant: o.montant, libelle: sansNumeros(o.libelle).slice(0, 200) || 'Sans libellé' }
  const detail = o.detail && sansNumeros(o.detail).slice(0, 300)
  if (detail && detail.toLowerCase() !== r.libelle.toLowerCase()) r.detail = detail
  if (o.categorie) r.categorie = o.categorie.slice(0, 80)
  return r
}

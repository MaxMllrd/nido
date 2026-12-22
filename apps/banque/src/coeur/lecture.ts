/**
 * Lit un fichier d'opérations téléchargé à la banque : OFX, QIF, CSV avec en-têtes (Caisse d'Épargne)
 * ou texte sans en-têtes (LCL). Tout se passe sur l'appareil. Une ligne illisible est signalée, jamais oubliée.
 */
import type { OperationLue } from './types'

export type Lecture = { format: string; operations: OperationLue[]; illisibles: number[] }

export class FichierIllisible extends Error {}

export function decoder(octets: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets)
  } catch {
    return new TextDecoder('windows-1252').decode(octets)
  }
}

const sansAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** « 1 234,56 », « 1.234,56 », « -12.3 » → centimes. null si ce n'est pas un montant. */
export function lireMontant(brut: string): number | null {
  let s = brut.replace(/[\s\u00a0\u202f€]|EUR/g, '').replace(/\u2212/g, '-')
  const m = /^([+-]?)([\d.,]+)$/.exec(s)
  if (!m || !/\d/.test(s)) return null
  s = m[2]
  const der = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'))
  // Le dernier signe est la virgule des centimes s'il est suivi d'au plus 2 chiffres, sinon un séparateur de milliers.
  const decimal = der >= 0 && s.length - der - 1 <= 2
  const entier = (decimal ? s.slice(0, der) : s).replace(/[.,]/g, '')
  const cts = decimal ? s.slice(der + 1).padEnd(2, '0') : '00'
  const n = Number((entier || '0') + cts)
  return Number.isSafeInteger(n) ? (m[1] === '-' && n !== 0 ? -n : n) : null
}

function dateIso(a: number, m: number, j: number): string | null {
  const d = new Date(Date.UTC(a, m - 1, j))
  return a >= 1970 && a < 2100 && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : null
}

/** Dates françaises (jour en premier) ou ISO. */
export function lireDate(brut: string): string | null {
  const s = brut.trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) return dateIso(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.'-](\d{4}|\d{2})$/.exec(s)
  return m ? dateIso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]) : null
}

/* ---------- OFX ---------- */

const entites = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim()

function lireOfx(t: string): Lecture {
  const devise = /<CURDEF>\s*([A-Z]{3})/i.exec(t)?.[1]?.toUpperCase()
  if (devise && devise !== 'EUR') throw new FichierIllisible(`Ce compte est en ${devise}. Seul l'euro est pris en charge.`)
  if ((t.match(/<ACCTID>/gi) ?? []).length > 1) {
    throw new FichierIllisible('Ce fichier contient plusieurs comptes. Télécharge un fichier par compte.')
  }
  const operations: OperationLue[] = []
  const illisibles: number[] = []
  t.split(/<STMTTRN>/i).slice(1).forEach((bloc, i) => {
    const b = bloc.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]
    const champ = (nom: string) => entites(new RegExp(`<${nom}>([^<\\r\\n]*)`, 'i').exec(b)?.[1] ?? '')
    const d = /^(\d{4})(\d{2})(\d{2})/.exec(champ('DTPOSTED'))
    const date = d && dateIso(+d[1], +d[2], +d[3])
    const montant = lireMontant(champ('TRNAMT'))
    if (!date || montant === null) return void illisibles.push(i + 1)
    const nom = champ('NAME')
    const memo = champ('MEMO')
    operations.push({ date, montant, libelle: nom || memo, ...(nom && memo && nom !== memo ? { detail: memo } : {}) })
  })
  return { format: 'OFX', operations, illisibles }
}

/* ---------- QIF ---------- */

function lireQif(t: string): Lecture {
  const operations: OperationLue[] = []
  const illisibles: number[] = []
  let c: Record<string, string> = {}
  let n = 0
  const finir = () => {
    if (!Object.keys(c).length) return
    n++
    const date = lireDate(c.D ?? '')
    const montant = lireMontant(c.T ?? c.U ?? '')
    if (!date || montant === null) illisibles.push(n)
    else operations.push({ date, montant, libelle: c.P || c.M || '', ...(c.P && c.M && c.P !== c.M ? { detail: c.M } : {}) })
    c = {}
  }
  for (const ligne of t.split(/\r?\n/)) {
    if (ligne.startsWith('^')) finir()
    else if (ligne && !ligne.startsWith('!')) c[ligne[0]] ??= ligne.slice(1).trim()
  }
  finir()
  return { format: 'QIF', operations, illisibles }
}

/* ---------- CSV et texte ---------- */

export function decouper(t: string, sep: string): string[][] {
  const lignes: string[][] = []
  let ligne: string[] = []
  let cellule = ''
  let guillemets = false
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    if (guillemets) {
      if (ch !== '"') cellule += ch
      else if (t[i + 1] === '"') cellule += t[++i]
      else guillemets = false
    } else if (ch === '"' && cellule === '') guillemets = true
    else if (ch === sep) {
      ligne.push(cellule.trim())
      cellule = ''
    } else if (ch === '\n') {
      ligne.push(cellule.trim())
      lignes.push(ligne)
      ligne = []
      cellule = ''
    } else if (ch !== '\r') cellule += ch
  }
  if (cellule || ligne.length) lignes.push([...ligne, cellule.trim()])
  return lignes
}

const mots = (s: string | undefined) => !!s && /\p{L}{3}/u.test(s)

function avecEntetes(lignes: string[][], tete: number): Lecture {
  const noms = lignes[tete].map(sansAccents)
  const col = (...choix: RegExp[]) => {
    for (const r of choix) {
      const i = noms.findIndex((n) => r.test(n))
      if (i >= 0) return i
    }
    return -1
  }
  const cDate = col(/^date de comptabilisation/, /^date (d'|de l'|de )?operation/, /^date$/, /^date/)
  const cDebit = col(/^debit/)
  const cCredit = col(/^credit/)
  const cMontant = col(/^montant/)
  const cCourt = col(/^libelle simplifie/)
  const cLong = col(/^libelle (de l'|d')?operation/, /^libelle$/, /^libelle(?! simplifie)/)
  const cCategorie = col(/^categorie/)
  const operations: OperationLue[] = []
  const illisibles: number[] = []
  lignes.slice(tete + 1).forEach((l, i) => {
    if (l.every((c) => !c)) return
    const date = lireDate(l[cDate] ?? '')
    let montant: number | null = null
    if (cDebit >= 0 && l[cDebit]) montant = lireMontant(l[cDebit])
    if (montant !== null) montant = -Math.abs(montant) || 0
    if (!montant && cCredit >= 0 && l[cCredit]) {
      const c = lireMontant(l[cCredit])
      if (c !== null) montant = Math.abs(c)
    }
    if (montant === null && cMontant >= 0) montant = lireMontant(l[cMontant] ?? '')
    if (!date || montant === null) {
      // Lignes de solde ou de total, avant ou après les opérations : pas de date, ce n'est pas une opération.
      if (date || !/solde|total/.test(sansAccents(l.join(' ')))) illisibles.push(tete + i + 2)
      return
    }
    const court = cCourt >= 0 ? l[cCourt] : ''
    const long = cLong >= 0 ? l[cLong] : ''
    const o: OperationLue = { date, montant, libelle: court || long || '' }
    if (court && long && court !== long) o.detail = long
    if (cCategorie >= 0 && l[cCategorie]) o.categorie = l[cCategorie]
    operations.push(o)
  })
  return { format: cCourt >= 0 ? "CSV Caisse d'Épargne" : 'CSV', operations, illisibles }
}

/** LCL : « date ; montant ; type ; n° ; libellé ; autre libellé ; … ; catégorie », sans en-têtes, avec une ligne de solde. */
function sansEntetes(lignes: string[][]): Lecture {
  const operations: OperationLue[] = []
  const illisibles: number[] = []
  lignes.forEach((l, i) => {
    if (l.every((c) => !c)) return
    const date = lireDate(l[0])
    const montant = lireMontant(l[1] ?? '')
    if (!date || montant === null) return void illisibles.push(i + 1)
    const suite = l.slice(2)
    if (!suite.some(mots)) return // ligne de solde : une date, un montant, un numéro de compte
    const type = suite[0] ?? ''
    const milieu = suite.slice(1)
    // Payé et reçu ont chacun leur colonne de libellé : on prend celle qui est remplie, pas la catégorie finale.
    const iLibelle = milieu.findIndex(mots)
    const seul = iLibelle >= 0 && iLibelle >= milieu.length - 1 && milieu.length > 2
    const libelle = iLibelle >= 0 && !seul ? milieu[iLibelle] : [type, ...milieu.filter((c) => /^\d{2,}$/.test(c))].filter(Boolean).join(' ')
    const o: OperationLue = { date, montant, libelle: libelle || milieu.find(mots) || '' }
    const fin = milieu.at(-1)
    if (milieu.length > 2 && mots(fin) && fin !== o.libelle) o.categorie = fin
    operations.push(o)
  })
  return { format: 'Texte LCL', operations, illisibles }
}

function lireCsv(t: string): Lecture {
  const debut = t.split(/\r?\n/).slice(0, 30).join('\n')
  const sep = [';', '\t', ','].map((s) => [s, debut.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const lignes = decouper(t, sep)
  const tete = lignes.slice(0, 30).findIndex((l) => {
    const n = l.map(sansAccents)
    return n.some((c) => /^date/.test(c)) && n.some((c) => /^(montant|debit|credit)/.test(c))
  })
  if (tete >= 0) return avecEntetes(lignes, tete)
  if (lignes.some((l) => lireDate(l[0]) && lireMontant(l[1] ?? '') !== null)) return sansEntetes(lignes)
  throw new FichierIllisible('Je ne reconnais pas ce fichier. Choisis le format CSV, OFX ou QIF au moment de le télécharger.')
}

export function lireFichier(octets: Uint8Array): Lecture {
  const debut = String.fromCharCode(...octets.subarray(0, 4))
  if (debut === '%PDF') throw new FichierIllisible('Un PDF ne peut pas être lu. Télécharge les opérations en CSV, OFX ou QIF.')
  if (debut.startsWith('PK') || debut.startsWith('\u00d0\u00cf')) {
    throw new FichierIllisible('Un fichier Excel ne peut pas être lu. Choisis CSV, texte, OFX ou QIF.')
  }
  const t = decoder(octets).replace(/^\ufeff/, '')
  const l = /<OFX>|OFXHEADER/i.test(t) ? lireOfx(t) : /^\s*!(Type|Account)/im.test(t) ? lireQif(t) : lireCsv(t)
  if (!l.operations.length) throw new FichierIllisible("Aucune opération dans ce fichier. Vérifie la période choisie.")
  return l
}

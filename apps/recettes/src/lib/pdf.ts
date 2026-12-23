// Fiche recette en PDF (A4), fabriquée dans le navigateur avec jsPDF : rien n'est envoyé à un service.
import { jsPDF } from 'jspdf'
import type { Recette, Source } from './recette'
import { credit } from './recette'

// Les polices intégrées de jsPDF ne connaissent que l'alphabet Windows-1252 : on remplace le reste.
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ')
const REMPLACER: Record<string, string> = { '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '→': '->', '≈': '~', '×': 'x', '\u00a0': ' ', '\u202f': ' ' }

export function pourPdf(texte: string): string {
  let r = ''
  for (const c of texte.normalize('NFC')) {
    if (REMPLACER[c]) r += REMPLACER[c]
    else {
      const n = c.codePointAt(0)!
      if (n === 10 || (n >= 0x20 && n <= 0x7e) || (n >= 0xa0 && n <= 0xff) || CP1252.has(c)) r += c
    }
  }
  return r.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()
}

type Couleur = [number, number, number]
const ENCRE: Couleur = [28, 28, 36]
const GRIS: Couleur = [110, 110, 125]
const ACCENT: Couleur = [217, 95, 54] // orange « cuisine »

/** Fiche A4 : titre (et photo du plat à droite), puis les ingrédients, puis les étapes. */
export function fabriquerPdf(r: Recette, s: Source, photo?: string | null): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const L = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 18
  const largeur = L - 2 * M
  let y = 0
  let colonne = largeur // réduite à côté de la photo

  const couleur = (c: Couleur) => doc.setTextColor(c[0], c[1], c[2])
  const place = (h: number) => {
    if (y + h > H - 16) {
      doc.addPage()
      y = 18
    }
  }
  const paragraphe = (texte: string, taille: number, opts: { gras?: boolean; c?: Couleur; retrait?: number; interligne?: number } = {}) => {
    const t = pourPdf(texte)
    if (!t) return
    doc.setFont('helvetica', opts.gras ? 'bold' : 'normal')
    doc.setFontSize(taille)
    couleur(opts.c ?? ENCRE)
    const lignes = doc.splitTextToSize(t, colonne - (opts.retrait ?? 0)) as string[]
    const h = (taille * 0.3528) * (opts.interligne ?? 1.35)
    for (const l of lignes) {
      place(h)
      doc.text(l, M + (opts.retrait ?? 0), y + h * 0.75)
      y += h
    }
  }
  const titreSection = (texte: string) => {
    y += 4
    place(14)
    doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2])
    doc.rect(M, y + 1.2, 1.4, 5, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    couleur(ENCRE)
    doc.text(pourPdf(texte), M + 4, y + 5.4)
    y += 9
  }

  // Bandeau
  doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2])
  doc.rect(0, 0, L, 9, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(255, 255, 255)
  doc.text(pourPdf(r.genre === 'recette' ? 'NIDO RECETTES' : `NIDO RECETTES · ${r.categorie.toUpperCase()}`), M, 6)
  y = 18

  const COTE = 56
  let basPhoto = 0
  if (photo) {
    try {
      doc.addImage(photo, 'JPEG', L - M - COTE, y, COTE, COTE)
      colonne = largeur - COTE - 6
      basPhoto = y + COTE + 2
    } catch {
      /* image illisible : la fiche reste sans photo */
    }
  }

  paragraphe(r.titre, 22, { gras: true, interligne: 1.2 })
  y += 1
  const infos = [
    r.portions && `Pour ${r.portions.replace(/^pour\s+/i, '')}`,
    r.preparation && `Préparation ${r.preparation}`,
    r.cuisson && `Cuisson ${r.cuisson}`,
  ].filter(Boolean).join('   ·   ')
  if (infos) paragraphe(infos, 10.5, { gras: true, c: ACCENT })
  if (r.resume) {
    y += 1
    paragraphe(r.resume, 10.5, { c: GRIS })
  }

  y = Math.max(y, basPhoto)
  colonne = largeur

  if (r.genre === 'recette') {
    if (r.ingredients.length) {
      titreSection('Ingrédients')
      for (const i of r.ingredients) {
        place(6)
        doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2])
        doc.circle(M + 1.5, y + 2.9, 0.8, 'F')
        const q = pourPdf(i.quantite)
        const ligne = q ? `${q}  ${pourPdf(i.nom)}` : pourPdf(i.nom)
        doc.setFont('helvetica', 'normal')
        doc.setFontSize(11)
        couleur(ENCRE)
        const lignes = doc.splitTextToSize(ligne, largeur - 6) as string[]
        lignes.forEach((l, k) => {
          if (k) place(5.2)
          if (k === 0 && q) {
            doc.setFont('helvetica', 'bold')
            doc.text(q, M + 5, y + 4)
            const w = doc.getTextWidth(q + '  ')
            doc.setFont('helvetica', 'normal')
            doc.text(l.slice(q.length).trimStart(), M + 5 + w, y + 4)
          } else doc.text(l, M + 5, y + 4)
          y += 5.4
        })
      }
    }
    if (r.etapes.length) {
      titreSection('Étapes')
      r.etapes.forEach((e, k) => {
        place(8)
        doc.setFillColor(ACCENT[0], ACCENT[1], ACCENT[2])
        doc.circle(M + 2.6, y + 3.2, 2.6, 'F')
        doc.setFont('helvetica', 'bold')
        doc.setFontSize(8.5)
        doc.setTextColor(255, 255, 255)
        doc.text(String(k + 1), M + 2.6, y + 4.2, { align: 'center' })
        const avant = y
        paragraphe(e, 11, { retrait: 8 })
        y = Math.max(y, avant + 6.5) + 1.6
      })
    }
    if (r.astuces.length) {
      titreSection('Astuces')
      for (const a of r.astuces) paragraphe(`– ${a}`, 10.5, { retrait: 2 })
    }
  } else if (r.points.length) {
    titreSection('À retenir')
    for (const p of r.points) paragraphe(`– ${p}`, 11, { retrait: 2 })
  }
  if (r.manques) {
    y += 3
    paragraphe(`À vérifier : ${r.manques}`, 9.5, { c: GRIS })
  }

  // Pied de page sur chaque page : source et numéro.
  const pages = doc.getNumberOfPages()
  const auteur = s.auteur || (s.pseudo ? '@' + s.pseudo : '')
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setDrawColor(225, 225, 232)
    doc.line(M, H - 12, L - M, H - 12)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    couleur(GRIS)
    const pied = pourPdf(`D'après ${credit(s, auteur)} · ${s.lien}`)
    doc.text(doc.splitTextToSize(pied, largeur - 18)[0] as string, M, H - 7)
    doc.text(`${p}/${pages}`, L - M, H - 7, { align: 'right' })
  }
  doc.setProperties({ title: pourPdf(r.titre), subject: 'Recette', creator: 'Nido Recettes' })
  return doc
}

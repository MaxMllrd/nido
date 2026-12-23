/**
 * Feuille de route en vrai PDF (A4) : résumé et vue de face, liste de débit, achats,
 * étapes de montage, plans cotés pièce par pièce et panneaux calepinés.
 * jsPDF est chargé à la demande, seulement quand on clique sur « PDF ».
 */
import type { Project, ProjectResult } from '../core/project';
import { elevationSvg, pieceSvg, sheetSvg } from '../core/exports';
import { HOLE_LABEL, countHoles, type HoleKind } from '../core/drilling';
import { saveBinaryFile } from '../platform';
import { slug } from './CutListTab';

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14;

/** Texte compatible avec les polices standard du PDF (WinAnsi) : espaces fines, flèches… remplacées. */
const pdfText = (s: string) =>
  s
    .replace(/[\u202f\u00a0\u2009]/g, ' ')
    .replace(/[\u2192]/g, '->')
    .replace(/[\u2264]/g, '<=')
    .replace(/[\u2265]/g, '>=')
    .replace(/[\u2212]/g, '-')
    .replace(/[^\x00-\xff\u0152\u0153\u20ac\u2019\u2018\u201c\u201d\u2026\u2013\u2014\u2022]/g, '');

const mm = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const eur = (v: number | null) => (v === null ? '-' : `${v.toFixed(2).replace('.', ',')} €`);

/** Dessine un SVG dans un canvas et rend une image JPEG (avec sa taille en pixels). */
async function rasterize(svg: string, maxPx = 1600): Promise<{ data: string; w: number; h: number }> {
  const vb = /viewBox="([-\d.e ]+)"/.exec(svg)?.[1].split(/\s+/).map(Number) ?? [0, 0, 100, 100];
  const ratio = vb[3] / vb[2];
  const w = ratio > 1 ? Math.round(maxPx / ratio) : maxPx;
  const h = Math.round(w * ratio);
  // Taille explicite en pixels (les plans portent des tailles en mm).
  const sized = svg.replace(/<svg([^>]*?)\swidth="[^"]*"\s+height="[^"]*"/, '<svg$1').replace('<svg ', `<svg width="${w}" height="${h}" `);
  const url = URL.createObjectURL(new Blob([sized], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((ok, ko) => {
      img.onload = () => ok();
      img.onerror = () => ko(new Error('dessin illisible'));
      img.src = url;
    });
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', 0.88), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportProjectPdf(project: Project, result: ProjectResult): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const { design, cutList, shopping, guide, drillings, nesting } = result;
  const { width: W, height: H, depth: D } = design.outer;
  let y = M;
  let page = 1;

  const footer = () => {
    doc.setFontSize(8);
    doc.setTextColor(140);
    doc.text(pdfText(`${project.name} · dIAy · page ${page}`), PAGE_W / 2, PAGE_H - 7, { align: 'center' });
    doc.setTextColor(20);
  };
  const newPage = () => {
    footer();
    doc.addPage();
    page++;
    y = M;
  };
  const need = (h: number) => {
    if (y + h > PAGE_H - M - 6) newPage();
  };
  const h1 = (s: string) => {
    need(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(165, 80, 20);
    doc.text(pdfText(s), M, y + 6);
    doc.setTextColor(20);
    y += 11;
  };
  const para = (s: string, size = 10, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(pdfText(s), PAGE_W - 2 * M) as string[];
    for (const l of lines) {
      need(size * 0.45);
      doc.text(l, M, y + size * 0.36);
      y += size * 0.45;
    }
  };
  /** Tableau simple : colonnes en mm, première ligne en gras, lignes alternées. */
  const table = (cols: { title: string; w: number; align?: 'right' }[], rows: string[][]) => {
    const rowH = 5.4;
    const head = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setFillColor(243, 230, 212);
      doc.rect(M, y, PAGE_W - 2 * M, rowH, 'F');
      let x = M;
      for (const c of cols) {
        doc.text(pdfText(c.title), c.align === 'right' ? x + c.w - 1.5 : x + 1.5, y + 3.8, { align: c.align === 'right' ? 'right' : 'left' });
        x += c.w;
      }
      y += rowH;
      doc.setFont('helvetica', 'normal');
    };
    need(rowH * 2);
    head();
    rows.forEach((r, i) => {
      if (y + rowH > PAGE_H - M - 6) {
        newPage();
        head();
      }
      if (i % 2) {
        doc.setFillColor(248, 246, 243);
        doc.rect(M, y, PAGE_W - 2 * M, rowH, 'F');
      }
      let x = M;
      r.forEach((cell, j) => {
        const c = cols[j];
        const txt = doc.splitTextToSize(pdfText(cell), c.w - 3)[0] as string;
        doc.text(txt ?? '', c.align === 'right' ? x + c.w - 1.5 : x + 1.5, y + 3.8, { align: c.align === 'right' ? 'right' : 'left' });
        x += c.w;
      });
      y += rowH;
    });
    y += 4;
  };
  const image = async (svg: string, maxW: number, maxH: number, x = M) => {
    const img = await rasterize(svg);
    const k = Math.min(maxW / img.w, maxH / img.h);
    const w = img.w * k;
    const h = img.h * k;
    need(h + 2);
    doc.addImage(img.data, 'JPEG', x, y, w, h);
    return { w, h };
  };

  // ---------- Page 1 : résumé ----------
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(pdfText(project.name), M, y + 8);
  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(110);
  doc.text(pdfText(`Feuille de route dIAy, ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`), M, y);
  doc.setTextColor(20);
  y += 8;
  const pieces = design.parts.reduce((a, p) => a + p.quantity, 0);
  const sheets = [...nesting.values()].reduce((a, r) => a + r.sheets.length, 0);
  const facts = [
    ['Dimensions hors tout', `${mm(W)} × ${mm(H)} × ${mm(D)} mm (L × H × P)`],
    ['Pièces à débiter', `${pieces} pièces sur ${sheets} panneau${sheets > 1 ? 'x' : ''}`],
    ['Budget estimé', `${eur(shopping.total)}${shopping.missingPrices ? ` (${shopping.missingPrices} article(s) sans prix)` : ''}`],
  ];
  const counts = countHoles(drillings);
  const holes = (Object.keys(counts) as HoleKind[]).filter((k) => counts[k]).map((k) => `${counts[k]} ${HOLE_LABEL[k].split(' ')[0].toLowerCase()}`);
  if (holes.length) facts.push(['Perçages', holes.join(', ')]);
  for (const [k, v] of facts) {
    doc.setFont('helvetica', 'bold');
    doc.text(pdfText(k), M, y);
    doc.setFont('helvetica', 'normal');
    doc.text(pdfText(v), M + 45, y);
    y += 6;
  }
  y += 4;
  await image(elevationSvg(design.elevation, W, H), PAGE_W - 2 * M, PAGE_H - y - M - 30, M);
  y = PAGE_H - M - 26;
  const warnings = result.warnings.filter((w) => w.level !== 'info').slice(0, 4);
  if (warnings.length) {
    para('Points d’attention', 10, true);
    for (const w of warnings) para(`• ${w.message}`, 8.5);
  }
  newPage();

  // ---------- Liste de débit ----------
  h1('Liste de débit');
  table(
    [
      { title: 'Rep.', w: 12 },
      { title: 'Pièce', w: 52 },
      { title: 'Qté', w: 10, align: 'right' },
      { title: 'Long.', w: 17, align: 'right' },
      { title: 'Larg.', w: 17, align: 'right' },
      { title: 'Ép.', w: 10, align: 'right' },
      { title: 'Matière', w: 38 },
      { title: 'Chants', w: 26 },
    ],
    cutList.rows.map((r) => [
      r.part.id,
      r.part.name,
      String(r.part.quantity),
      mm(r.part.length),
      mm(r.part.width),
      mm(r.part.thickness),
      r.materialName,
      r.part.edgeBanding.length ? r.part.edgeBanding.map((e) => ({ front: 'av', back: 'ar', left: 'g', right: 'd' })[e]).join(' ') : '-',
    ]),
  );
  para('Longueur dans le sens du fil. Chants : av = avant, ar = arrière, g = gauche, d = droit.', 8);
  y += 4;

  // ---------- Achats ----------
  h1('Liste d’achat');
  table(
    [
      { title: 'Article', w: 92 },
      { title: 'Besoin', w: 34 },
      { title: 'À acheter', w: 30 },
      { title: 'Total', w: 26, align: 'right' },
    ],
    shopping.lines.filter((l) => l.purchaseQty > 0).map((l) => [l.label, l.neededLabel, `${l.purchaseQty} ${l.packLabel}`, eur(l.total)]),
  );
  para(`Total estimé : ${eur(shopping.total)}`, 10, true);
  newPage();

  // ---------- Montage ----------
  h1('Fabrication et assemblage');
  guide.steps.forEach((st, i) => {
    need(12);
    para(`${i + 1}. ${st.title}`, 11, true);
    for (const it of st.items) para(`• ${it}`, 9);
    if (st.tools.length) para(`Outils : ${st.tools.join(', ')}.`, 8.5);
    y += 2;
  });
  if (guide.tools.length) {
    y += 2;
    para('Outillage nécessaire', 11, true);
    para(guide.tools.join(' · '), 9);
  }
  newPage();

  // ---------- Plans cotés ----------
  h1('Plans cotés pièce par pièce');
  para('Vue de la face percée, cotes en mm. Système 32 : rangées à 37 mm du chant avant, pas de 32 mm.', 8.5);
  y += 2;
  const drilledIds = new Set(drillings.map((d) => d.partId));
  const plans = [
    ...drillings.map((d) => ({ part: design.parts.find((p) => p.id === d.partId)!, drill: d, title: `${d.partId} · ${d.label}` })),
    ...design.parts.filter((p) => !drilledIds.has(p.id)).map((p) => ({ part: p, drill: undefined, title: `${p.id} · ${p.name} ×${p.quantity}` })),
  ].filter((x) => x.part);
  const slotH = (PAGE_H - 2 * M - 20) / 3;
  for (const pl of plans) {
    if (y + slotH > PAGE_H - M - 6) newPage();
    const { h } = await image(pieceSvg(pl.part, pl.drill, { title: pl.title }), PAGE_W - 2 * M, slotH - 4);
    y += h + 4;
  }

  // ---------- Calepinage ----------
  for (const [matId, res] of nesting) {
    const mat = design.stocks.find((s) => s.id === matId);
    for (let i = 0; i < res.sheets.length; i++) {
      newPage();
      h1(`Panneau ${i + 1} : ${mat?.name ?? matId} (${res.sheets[i].label})`);
      await image(sheetSvg(res.sheets[i], design.parts, drillings), PAGE_W - 2 * M, PAGE_H - y - M - 10);
    }
  }
  footer();

  const bytes = new Uint8Array(doc.output('arraybuffer'));
  await saveBinaryFile(`${slug(project.name)}-feuille-de-route.pdf`, bytes, 'application/pdf');
}

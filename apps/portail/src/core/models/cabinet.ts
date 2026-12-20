import type { Design, ElevationRect, HardwareLine, Material, Mm, Part, SheetMaterial, Warning } from '../types';
import { resolveStock } from '../materials';
import { round1 } from '../niche';

/**
 * Caisson / bibliothèque paramétrique.
 * Cotes extérieures + matière + choix d'assemblage => pièces, quincaillerie, vue de face.
 */
export interface CabinetParams {
  width: Mm;
  height: Mm;
  depth: Mm;
  /** Matériau principal (côtés, dessus, dessous, montants) et son épaisseur. */
  carcassMaterialId: string;
  carcassThickness: Mm;
  /** Matériau des étagères : « same » = comme le meuble. */
  shelfMaterialId: string;
  /** Épaisseur des étagères : 0 = comme le meuble. */
  shelfThickness: Mm;
  backMaterialId: string;
  backThickness: Mm;
  /** "sides-full" : les côtés englobent dessus et dessous. "top-over-sides" : dessus et dessous couvrent les côtés. */
  construction: 'sides-full' | 'top-over-sides';
  /** Montage du fond. */
  back: 'rabbet' | 'groove' | 'surface' | 'none';
  /** Profondeur de la feuillure ou de la rainure dans les panneaux. */
  backEngagement: Mm;
  /** Distance entre l'arrière du caisson et la rainure du fond. */
  grooveOffset: Mm;
  /** Jeu total laissé sur le fond (dilatation, montage). */
  backClearance: Mm;
  /** Hauteur de socle (0 = pas de socle). Uniquement si les côtés englobent. */
  plinthHeight: Mm;
  /** Retrait de la plinthe par rapport à la façade. */
  plinthSetback: Mm;
  /** Nombre de montants verticaux intérieurs. */
  dividers: number;
  /** Nombre d'étagères dans chaque colonne. */
  shelvesPerColumn: number;
  shelfType: 'fixed' | 'adjustable';
  /** Assemblage des étagères fixes : bout à bout ou en rainure (dado). */
  fixedShelfJoint: 'butt' | 'dado';
  dadoDepth: Mm;
  /** Jeu de chaque côté d'une étagère mobile. */
  adjustableShelfClearance: Mm;
  /** Retrait des étagères par rapport à la façade. */
  shelfSetback: Mm;
  /** Assemblage du caisson (influe sur la quincaillerie). */
  joinery: 'confirmat' | 'screws' | 'dowels' | 'domino';
  /** Plaquer un chant sur les bords visibles en façade. */
  edgeBandFront: boolean;
}

/** Cotes dérivées, utiles au plan et au guide de montage. */
export interface CabinetLayout {
  t: Mm;
  /** Épaisseur des étagères. */
  shelfThickness: Mm;
  backThickness: Mm;
  plinth: Mm;
  /** Hauteur du dessus du panneau bas (fond de l'espace intérieur). */
  y0: Mm;
  innerWidth: Mm;
  innerHeight: Mm;
  columnWidth: Mm;
  shelfGap: Mm;
  carcassDepth: Mm;
  interiorDepth: Mm;
  shelfDepth: Mm;
  shelfLength: Mm;
  /** Position du bord gauche de chaque montant depuis l'extérieur gauche du caisson. */
  dividerX: Mm[];
  /** Hauteur du dessous de chaque étagère, mesurée depuis le dessus du panneau bas. */
  shelfY: Mm[];
}

export interface CabinetDesign extends Design {
  layout?: CabinetLayout;
}

export const SAME = 'same';

export const defaultCabinetParams = (carcassMaterialId = 'ctp-peuplier', carcassThickness = 18, backMaterialId = 'ctp-peuplier', backThickness = 5): CabinetParams => ({
  width: 800,
  height: 1800,
  depth: 320,
  carcassMaterialId,
  carcassThickness,
  shelfMaterialId: SAME,
  shelfThickness: 0,
  backMaterialId,
  backThickness,
  construction: 'sides-full',
  back: 'rabbet',
  backEngagement: 8,
  grooveOffset: 12,
  backClearance: 2,
  plinthHeight: 0,
  plinthSetback: 30,
  dividers: 0,
  shelvesPerColumn: 4,
  shelfType: 'adjustable',
  fixedShelfJoint: 'butt',
  dadoDepth: 6,
  adjustableShelfClearance: 1,
  shelfSetback: 10,
  joinery: 'confirmat',
  edgeBandFront: true,
});

/** Panneaux concrets du meuble : caisson, étagères (même matériau par défaut) et fond. */
export function cabinetStocks(p: CabinetParams, materials: Material[]) {
  const carcass = resolveStock(materials, p.carcassMaterialId, p.carcassThickness);
  const shelfMatId = p.shelfMaterialId === SAME || !p.shelfMaterialId ? p.carcassMaterialId : p.shelfMaterialId;
  const shelfT = p.shelfThickness > 0 ? p.shelfThickness : p.carcassThickness;
  const shelf = resolveStock(materials, shelfMatId, shelfT) ?? carcass;
  const back = p.back === 'none' ? null : resolveStock(materials, p.backMaterialId, p.backThickness);
  return { carcass, shelf, back };
}

export function generateCabinet(p: CabinetParams, materials: Material[]): CabinetDesign {
  const warnings: Warning[] = [];
  const { carcass, shelf: shelfMat, back: backMat } = cabinetStocks(p, materials);
  if (!carcass) {
    return emptyDesign(p, [{ level: 'error', message: 'Choisis une matière pour le caisson.' }]);
  }
  if (p.back !== 'none' && !backMat) {
    return emptyDesign(p, [{ level: 'error', message: 'Choisis une matière pour le fond.' }]);
  }

  const t = carcass.thickness;
  const ts = shelfMat!.thickness;
  const bt = p.back === 'none' || !backMat ? 0 : backMat.thickness;
  const W = p.width;
  const H = p.height;
  const D = p.depth;
  const plinth = p.construction === 'sides-full' ? Math.max(0, p.plinthHeight) : 0;
  if (p.construction === 'top-over-sides' && p.plinthHeight > 0) {
    warnings.push({ level: 'info', message: 'Le socle n\'est géré que si les côtés englobent le dessus et le dessous : il est ignoré.' });
  }

  // Profondeur des panneaux du caisson et profondeur utile intérieure.
  const carcassDepth = p.back === 'surface' ? D - bt : D;
  const interiorDepth =
    p.back === 'groove' ? D - p.grooveOffset - bt : p.back === 'none' ? D : D - bt;
  if (p.back === 'rabbet' && p.backEngagement > t / 2 + 1) {
    warnings.push({ level: 'warning', message: `Feuillure de ${p.backEngagement} mm dans un panneau de ${t} mm : ça fragilise le chant, reste vers ${Math.floor(t / 2)} mm.` });
  }

  const Wi = W - 2 * t; // largeur intérieure
  const Hi = H - plinth - 2 * t; // hauteur intérieure
  const bottomY = plinth; // dessus du sol au-dessous du panneau bas
  const y0 = plinth + t; // bas de l'espace intérieur

  if (Wi <= 0 || Hi <= 0 || interiorDepth <= 0) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Les cotes sont trop petites pour l\'épaisseur de panneau choisie.' }]);
  }

  const front = p.edgeBandFront ? (['front'] as const) : ([] as const);
  const parts: Part[] = [];
  const elevation: ElevationRect[] = [];
  let partNo = 0;
  const add = (name: string, length: Mm, width: Mm, quantity: number, mat: SheetMaterial, edges: readonly Part['edgeBanding'][number][], notes?: string) => {
    if (quantity <= 0) return;
    parts.push({
      id: `P${++partNo}`,
      name,
      length: round1(length),
      width: round1(width),
      thickness: mat.thickness,
      materialId: mat.id,
      quantity,
      edgeBanding: [...edges],
      grainLocked: mat.hasGrain,
      notes,
    });
  };

  // Caisson
  if (p.construction === 'sides-full') {
    add('Côté', H, carcassDepth, 2, carcass, front, backNote(p));
    add('Dessus', Wi, carcassDepth, 1, carcass, front, backNote(p));
    add('Dessous', Wi, carcassDepth, 1, carcass, front, backNote(p));
    elevation.push(
      { x: 0, y: 0, w: t, h: H, role: 'side' },
      { x: W - t, y: 0, w: t, h: H, role: 'side' },
      { x: t, y: H - t, w: Wi, h: t, role: 'top' },
      { x: t, y: bottomY, w: Wi, h: t, role: 'bottom' },
    );
    if (plinth > 0) {
      add('Plinthe', Wi, plinth, 1, carcass, [], `En retrait de ${p.plinthSetback} mm sous le dessous`);
      elevation.push({ x: t, y: 0, w: Wi, h: plinth, role: 'plinth' });
    }
  } else {
    add('Côté', H - 2 * t, carcassDepth, 2, carcass, front, backNote(p));
    add('Dessus', W, carcassDepth, 1, carcass, p.edgeBandFront ? ['front', 'left', 'right'] : [], backNote(p));
    add('Dessous', W, carcassDepth, 1, carcass, front, backNote(p));
    elevation.push(
      { x: 0, y: H - t, w: W, h: t, role: 'top' },
      { x: 0, y: 0, w: W, h: t, role: 'bottom' },
      { x: 0, y: t, w: t, h: H - 2 * t, role: 'side' },
      { x: W - t, y: t, w: t, h: H - 2 * t, role: 'side' },
    );
  }

  // Fond
  if (p.back !== 'none' && backMat) {
    let bw: Mm;
    let bh: Mm;
    if (p.back === 'surface') {
      bw = W;
      bh = H - plinth;
    } else {
      bw = Wi + 2 * p.backEngagement - p.backClearance;
      bh = Hi + 2 * p.backEngagement - p.backClearance;
    }
    const label = { rabbet: 'en feuillure', groove: 'en rainure', surface: 'vissé en applique' }[p.back];
    add('Fond', Math.max(bw, bh), Math.min(bw, bh), 1, backMat, [], `Fond ${label}`);
  }

  // Montants
  const n = Math.max(0, Math.floor(p.dividers));
  const colW = (Wi - n * t) / (n + 1);
  if (colW <= 0) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Trop de montants pour cette largeur.' }]);
  }
  add('Montant', Hi, interiorDepth, n, carcass, front);
  for (let i = 0; i < n; i++) {
    elevation.push({ x: t + (i + 1) * colW + i * t, y: y0, w: t, h: Hi, role: 'divider' });
  }

  // Étagères
  const s = Math.max(0, Math.floor(p.shelvesPerColumn));
  const gap = (Hi - s * ts) / (s + 1);
  if (s > 0 && gap <= 0) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Trop d\'étagères pour cette hauteur.' }]);
  }
  let shelfLen = colW;
  let shelfNote: string | undefined;
  if (p.shelfType === 'adjustable') {
    shelfLen = colW - 2 * p.adjustableShelfClearance;
    shelfNote = 'Étagère mobile sur taquets (perçage système 32)';
  } else if (p.fixedShelfJoint === 'dado') {
    shelfLen = colW + 2 * p.dadoDepth;
    shelfNote = `Étagère fixe en rainure de ${p.dadoDepth} mm`;
  } else {
    shelfNote = 'Étagère fixe vissée bout à bout';
  }
  const shelfDepth = interiorDepth - p.shelfSetback;
  add('Étagère', shelfLen, shelfDepth, s * (n + 1), shelfMat!, front, shelfNote);
  for (let c = 0; c <= n; c++) {
    const x = t + c * (colW + t);
    for (let j = 0; j < s; j++) {
      elevation.push({ x, y: y0 + (j + 1) * gap + j * ts, w: colW, h: ts, role: 'shelf' });
    }
  }

  // Contrôles
  if (s > 0 && shelfMat!.maxShelfSpan && colW > shelfMat!.maxShelfSpan) {
    warnings.push({
      level: 'warning',
      message: `Étagères de ${round1(colW)} mm de portée : au-delà de ${shelfMat!.maxShelfSpan} mm en ${shelfMat!.name}, elles risquent de fléchir. Ajoute un montant, épaissis les étagères ou ajoute un renfort.`,
    });
  }
  if (s > 0 && gap < 150) {
    warnings.push({ level: 'info', message: `Espace entre étagères de ${round1(gap)} mm seulement.` });
  }
  if (H > 1200 && D < 400) {
    warnings.push({ level: 'info', message: 'Meuble haut et peu profond : fixe-le au mur avec des équerres anti-basculement.' });
  }

  // Coupe de côté
  const section: ElevationRect[] = [];
  section.push({ x: 0, y: 0, w: carcassDepth, h: H, role: 'side' });
  section.push({ x: 0, y: H - t, w: carcassDepth, h: t, role: 'top' });
  section.push({ x: 0, y: bottomY, w: carcassDepth, h: t, role: 'bottom' });
  if (plinth > 0) section.push({ x: p.plinthSetback, y: 0, w: t, h: plinth, role: 'plinth' });
  if (p.back !== 'none' && bt > 0) {
    if (p.back === 'surface') section.push({ x: carcassDepth, y: bottomY, w: bt, h: H - bottomY, role: 'back' });
    else {
      const bx = p.back === 'groove' ? D - p.grooveOffset - bt : D - bt;
      section.push({ x: bx, y: y0 - p.backEngagement, w: bt, h: Hi + 2 * p.backEngagement, role: 'back' });
    }
  }
  for (let j = 0; j < s; j++) section.push({ x: p.shelfSetback, y: y0 + (j + 1) * gap + j * ts, w: shelfDepth, h: ts, role: 'shelf' });

  const layout: CabinetLayout = {
    t,
    shelfThickness: ts,
    backThickness: bt,
    plinth,
    y0,
    innerWidth: Wi,
    innerHeight: Hi,
    columnWidth: round1(colW),
    shelfGap: round1(gap),
    carcassDepth,
    interiorDepth,
    shelfDepth,
    shelfLength: round1(shelfLen),
    dividerX: Array.from({ length: n }, (_, i) => round1(t + (i + 1) * colW + i * t)),
    shelfY: Array.from({ length: s }, (_, j) => round1((j + 1) * gap + j * ts)),
  };

  const hardware = cabinetHardware(p, { n, s, H, D, plinth, backW: W, backH: H - plinth });

  return {
    outer: { width: W, height: H, depth: D },
    parts,
    hardware,
    warnings,
    elevation,
    section,
    layout,
    stocks: uniqStocks([carcass, shelfMat!, ...(backMat ? [backMat] : [])]),
  };
}

function backNote(p: CabinetParams): string | undefined {
  if (p.back === 'rabbet') return `Feuillure ${p.backEngagement} mm à l'arrière pour le fond`;
  if (p.back === 'groove') return `Rainure ${p.backEngagement} mm à ${p.grooveOffset} mm de l'arrière`;
  return undefined;
}

function cabinetHardware(
  p: CabinetParams,
  g: { n: number; s: number; H: Mm; D: Mm; plinth: Mm; backW: Mm; backH: Mm },
): HardwareLine[] {
  const lines: HardwareLine[] = [];
  const perJoint = g.D <= 300 ? 2 : g.D <= 500 ? 3 : 4;
  const fixedShelves = p.shelfType === 'fixed' ? g.s * (g.n + 1) : 0;
  const joints = 4 + 2 * g.n + 2 * fixedShelves + (g.plinth > 0 ? 2 : 0);
  const fasteners = joints * perJoint;

  const joineryItem = {
    confirmat: { id: 'hw-confirmat-7x50', label: 'Vis de confirmat 7×50', unit: 'pièce' },
    screws: { id: 'hw-screw-4x50', label: 'Vis bois 4×50', unit: 'pièce' },
    dowels: { id: 'hw-dowel-8x35', label: 'Tourillons 8×35', unit: 'pièce' },
    domino: { id: 'hw-domino-5x30', label: 'Lamelles / dominos 5×30', unit: 'pièce' },
  }[p.joinery];
  lines.push({ catalogItemId: joineryItem.id, label: joineryItem.label, quantity: fasteners, unit: joineryItem.unit });

  if (p.joinery === 'dowels' || p.joinery === 'domino' || p.fixedShelfJoint === 'dado') {
    lines.push({ catalogItemId: 'cons-wood-glue', label: 'Colle à bois', quantity: 1, unit: 'flacon', noWaste: true });
  }

  if (p.shelfType === 'adjustable' && g.s > 0) {
    lines.push({ catalogItemId: 'hw-shelf-pin-5', label: 'Taquets d\'étagère Ø5', quantity: 4 * g.s * (g.n + 1), unit: 'pièce' });
  }

  if (p.back === 'surface' || p.back === 'rabbet') {
    const perimeter = 2 * (g.backW + g.backH);
    const count = Math.ceil(perimeter / 150) + 2 * g.n * Math.ceil(g.backH / 300);
    lines.push({ catalogItemId: 'hw-back-screw-3x16', label: 'Vis ou pointes pour fond 3×16', quantity: count, unit: 'pièce' });
  }

  if (g.H > 1200) {
    lines.push({ catalogItemId: 'hw-anti-tip', label: 'Équerre anti-basculement', quantity: 2, unit: 'pièce', noWaste: true });
  }
  return lines;
}

function emptyDesign(p: CabinetParams, warnings: Warning[]): Design {
  return { outer: { width: p.width, height: p.height, depth: p.depth }, parts: [], hardware: [], warnings, elevation: [], section: [], stocks: [] };
}

function uniqStocks(list: SheetMaterial[]): SheetMaterial[] {
  return list.filter((m, i) => list.findIndex((x) => x.id === m.id) === i);
}

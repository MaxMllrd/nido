import type { Design, ElevationRect, HardwareLine, Material, Mm, Part, SheetMaterial, Solid, Warning } from '../types';
import { generateCorner, type CornerInfo, type CornerParams } from './corner';
import { generateTable, type FurnitureKind, type TableLayout, type TableParams } from './table';
import { area, bounds, bowFront, clean, defaultShape, roundedFrontRect, type CabinetShape, type Pt } from '../shapes';
import { closestThickness, resolveStock } from '../materials';
import { emitFronts, planFronts, type FrontsParams, type FrontsPlan } from './fronts';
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
  /** Formes (arrondis, inclinaisons, pieds découpés). Absent = meuble droit. */
  shape?: CabinetShape;
  /** Portes et tiroirs, colonne par colonne. Absent = meuble ouvert. */
  fronts?: FrontsParams;
  /** Réglages colonne par colonne (mode complet) : largeur, nombre et hauteur des étagères. Absent = colonnes égales. */
  columns?: ColumnSpec[];
  /**
   * Sous-pente : le dessus suit la pente du plafond. `height` est la hauteur du meuble côté bas,
   * `height` du meuble (params.height) celle du côté haut. Côtés qui englobent seulement.
   */
  slope?: { low: 'left' | 'right' | 'back'; height: Mm };
  /** Meuble d'angle en L : une seconde aile le long du mur de droite ou de gauche. */
  corner?: CornerParams;
  /** Sorte de meuble : caisson (par défaut) ou meuble à piètement (table, banc, établi). */
  kind?: FurnitureKind;
  /** Réglages du piètement (table, banc, établi). */
  table?: Partial<TableParams>;
  /** Plinthe le long du mur : encoche à l'arrière, en bas des côtés, pour coller le meuble au mur. */
  wallSkirting?: { height: Mm; depth: Mm };
}

/** Une colonne réglée à la main. Ce qui n'est pas précisé suit le réglage général. */
export interface ColumnSpec {
  /** Largeur intérieure voulue (mm). 0 ou absent : la colonne partage la place restante. */
  width?: Mm;
  /** Nombre d'étagères. Absent : « étagères par colonne ». */
  shelves?: number;
  /** Hauteur du dessous de chaque étagère, depuis le dessus du panneau bas. Absent : réparties également. */
  shelfY?: Mm[];
  /** Penderie : une étagère chapelière en haut et une tringle dessous ; pas d'autre étagère dans la colonne. */
  rail?: boolean;
}

/** Distance entre le dessous du dessus et le dessous de la chapelière d'une penderie. */
export const HAT_SHELF_GAP: Mm = 300;
/** Tringle sous la chapelière (axe). */
export const RAIL_BELOW_SHELF: Mm = 50;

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
  /** Hauteur du dessous de chaque étagère de la première colonne, mesurée depuis le dessus du panneau bas. */
  shelfY: Mm[];
  /** Chaque colonne : bord gauche intérieur, largeur, hauteurs des étagères (toutes, et celles gardées à côté des tiroirs). */
  columns: { x: Mm; width: Mm; shelfY: Mm[]; keptShelfY: Mm[] }[];
  /** Portes et tiroirs placés (vide si le meuble est ouvert). */
  fronts: FrontsPlan;
  /** Sous-pente : angle (degrés), côté bas et hauteur extérieure à gauche et à droite. */
  slope?: { angle: number; low: 'left' | 'right'; left: Mm; right: Mm };
  /** Mansarde vers l'arrière : angle (degrés), hauteur extérieure devant et au fond. */
  slopeBack?: { angle: number; front: Mm; back: Mm };
}

export interface CabinetDesign extends Design {
  layout?: CabinetLayout;
  /** Meubles à piètement : cotes du plateau et des pieds. */
  table?: TableLayout;
  /** Meuble d'angle : les deux ailes, chacune avec ses réglages et son dessin. */
  corner?: CornerInfo;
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
  if (p.kind && p.kind !== 'caisson') return generateTable({ ...p, kind: p.kind }, materials);
  if (p.corner && p.corner.width > 0) return generateCorner(p, materials, generateCabinet);
  const warnings: Warning[] = [];
  const sh: CabinetShape = { ...defaultShape(), ...p.shape };
  // ---------- Sous-pente ----------
  const slopeOk = p.slope && p.slope.height > 0 && p.slope.height < p.height - 1 ? p.slope : null;
  const sl = slopeOk && slopeOk.low !== 'back' ? (slopeOk as { low: 'left' | 'right'; height: Mm }) : null;
  /** Mansarde vers l'arrière : le dessus descend de l'avant (hauteur du meuble) vers le fond. */
  const slb = slopeOk && slopeOk.low === 'back' ? slopeOk : null;
  if ((sl || slb) && p.construction !== 'sides-full') {
    return emptyDesign(p, [{ level: 'error', message: 'La sous-pente demande des côtés qui englobent le dessus et le dessous (Assemblage et réglages fins).' }]);
  }
  if ((sl || slb) && sh.sideProfile !== 'straight') {
    warnings.push({ level: 'info', message: 'Avec une sous-pente, les côtés restent droits : la forme inclinée ou arrondie est ignorée.' });
    sh.sideProfile = 'straight';
  }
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
  // Dessus : hauteur extérieure à gauche et à droite, et dessous du panneau du dessus à chaque x.
  const topLeft = sl && sl.low === 'left' ? sl.height : H;
  const topRight = sl && sl.low === 'right' ? sl.height : H;
  const yTop = (x: Mm): Mm => topLeft + ((topRight - topLeft) * x) / W;
  const slopeAngle = Math.atan2(Math.abs(topRight - topLeft), W);
  const tv = t / Math.cos(slopeAngle); // épaisseur du dessus mesurée à la verticale
  const ceilAt = (x: Mm): Mm => yTop(x) - tv;
  const angleDeg = Math.round((slopeAngle * 180) / Math.PI * 10) / 10;
  if (sl && Math.min(ceilAt(t), ceilAt(W - t)) - y0 < 60) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Sous-pente : le côté bas est trop bas pour garder un espace intérieur.' }]);
  }

  // Mansarde vers l'arrière : hauteur du dessus et de son dessous à chaque profondeur z.
  const hb = slb ? slb.height : H;
  const backAngle = Math.atan2(H - hb, carcassDepth);
  const tvb = t / Math.cos(backAngle);
  const yTopZ = (z: Mm): Mm => H - ((H - hb) * z) / carcassDepth;
  const ceilZ = (z: Mm): Mm => yTopZ(z) - tvb;
  const backDeg = Math.round((backAngle * 180) / Math.PI * 10) / 10;
  if (slb && ceilZ(interiorDepth) - y0 < 60) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Mansarde : le meuble est trop bas au fond pour garder un espace intérieur.' }]);
  }
  /** Remplace le haut horizontal d'un contour (z, y) par la pente de la mansarde. */
  const underSlope = (pts: Pt[], yt: Mm, under: boolean): Pt[] => (slb ? pts.map(([z, y]) => (Math.abs(y - yt) < 0.01 ? ([z, round1(under ? ceilZ(z) : yTopZ(z))] as Pt) : ([z, y] as Pt))) : pts);
  const slopeBackCut = slb ? `haut coupé en pente vers l'arrière à ${backDeg}° (${round1(H)} mm devant, ${round1(hb)} mm au fond)` : undefined;

  if (Wi <= 0 || Hi <= 0 || interiorDepth <= 0) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Les cotes sont trop petites pour l\'épaisseur de panneau choisie.' }]);
  }

  const front = p.edgeBandFront ? (['front'] as const) : ([] as const);
  const parts: Part[] = [];
  const elevation: ElevationRect[] = [];
  const section: ElevationRect[] = [];
  const solids: Solid[] = [];
  let partNo = 0;
  const add = (
    name: string,
    length: Mm,
    width: Mm,
    quantity: number,
    mat: SheetMaterial,
    edges: readonly Part['edgeBanding'][number][],
    notes?: string,
    outline?: Pt[],
  ): string | undefined => {
    if (quantity <= 0) return undefined;
    const id = `P${++partNo}`;
    parts.push({
      id,
      name,
      length: round1(length),
      width: round1(width),
      thickness: mat.thickness,
      materialId: mat.id,
      quantity,
      edgeBanding: [...edges],
      grainLocked: mat.hasGrain,
      notes: joinNotes(notes, edges.length && sh.edgeRound > 0 ? `arêtes avant arrondies R${sh.edgeRound}` : undefined),
      outline,
    });
    return id;
  };

  // ---------- Formes ----------
  // fz(y) : position (depuis la façade) du bord avant des côtés à la hauteur y.
  const topDepth = Math.min(carcassDepth, Math.max(60, sh.topDepth));
  const slope = sh.sideProfile === 'slanted' ? (carcassDepth - topDepth) / H : 0;
  const R = sh.sideProfile === 'rounded' ? Math.max(0, Math.min(sh.sideRadius, carcassDepth * 0.9, H / 2)) : 0;
  if (sh.sideProfile === 'rounded' && R < sh.sideRadius) {
    warnings.push({ level: 'info', message: `Arrondi des côtés limité à ${round1(R)} mm par la profondeur du meuble.` });
  }
  const fz = (y: Mm): Mm => {
    if (slope) return slope * y;
    if (R && y > H - R) {
      const dy = y - (H - R);
      return R - Math.sqrt(Math.max(0, R * R - dy * dy));
    }
    return 0;
  };
  /** Bord avant d'un côté (ou montant) entre yb et yt, du haut vers le bas, en (z, y). */
  const frontEdge = (yb: Mm, yt: Mm): Pt[] => {
    if (!slope && !R) return [
      [0, yt],
      [0, yb],
    ];
    if (slope) return [
      [fz(yt), yt],
      [fz(yb), yb],
    ];
    const pts: Pt[] = [];
    const steps = 14;
    const ya = Math.max(yb, H - R);
    for (let i = 0; i <= steps; i++) {
      const y = yt - ((yt - ya) * i) / steps;
      pts.push([fz(y), y]);
    }
    if (ya > yb) pts.push([0, yb]);
    return pts;
  };
  const shaped = plinth > 0 && p.construction === 'sides-full' && sh.base !== 'plinth';
  const footW = Math.max(20, Math.min(sh.footWidth, carcassDepth / 3, Wi / 3));
  const cutH = Math.max(0, plinth - 15);
  /** Découpe du bas (pieds) le long d'un bord, de a à b, en partant de y = 0 : arc elliptique ou encoche. */
  const baseCut = (a: Mm, b: Mm): Pt[] => {
    if (sh.base === 'feet') return [
      [a, 0],
      [a, cutH],
      [b, cutH],
      [b, 0],
    ];
    const pts: Pt[] = [];
    const c = (a + b) / 2;
    const half = (b - a) / 2;
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const u = -1 + (2 * i) / steps;
      pts.push([c + u * half, cutH * Math.sqrt(Math.max(0, 1 - u * u))]);
    }
    return pts;
  };
  // Plinthe du mur : encoche à l'arrière, en bas des côtés (seulement s'ils descendent au sol).
  const skirtH = p.construction === 'sides-full' && p.wallSkirting ? Math.max(0, p.wallSkirting.height) : 0;
  let skirtD = skirtH > 0 && p.wallSkirting ? Math.max(0, p.wallSkirting.depth) : 0;
  if (skirtD > 0 && shaped && cutH > 5 && skirtD > footW - 5) {
    skirtD = Math.max(0, footW - 5);
    warnings.push({ level: 'info', message: `Encoche de plinthe limitée à ${skirtD} mm de profondeur par la largeur des pieds.` });
  }
  const notch = skirtH > 0 && skirtD > 0;
  /** Contour complet d'un côté en (z, y). */
  const sideOutline = (yb: Mm, yt: Mm, withCut: boolean): Pt[] => {
    const back: Pt[] = notch && yb === 0 ? [[carcassDepth - skirtD, yb], [carcassDepth - skirtD, skirtH], [carcassDepth, skirtH]] : [[carcassDepth, yb]];
    const bottom: Pt[] = withCut && cutH > 5 ? [[fz(yb), yb], ...baseCut(fz(yb) + footW, carcassDepth - footW), ...back] : [[fz(yb), yb], ...back];
    return clean([...bottom, [carcassDepth, yt], ...frontEdge(yb, yt)]);
  };
  /** Passe un contour global (z, y) dans le repère de la pièce (x = hauteur, y = profondeur). */
  const toPart = (pts: Pt[], yb: Mm): { outline: Pt[]; length: Mm; width: Mm } => {
    const b = bounds(pts);
    return { outline: pts.map(([z, y]) => [round1(y - yb), round1(z - b.minX)] as Pt), length: b.h, width: b.w };
  };
  const isRect = (pts: Pt[]) => pts.length === 4 && area(pts) >= bounds(pts).w * bounds(pts).h - 0.5;
  const shapeNote = 'Contour découpé à la scie sauteuse (ou défonceuse et gabarit), voir les gabarits dans Plan et montage';
  const bevel = slope ? Math.round((Math.atan(slope) * 180) / Math.PI) : 0;
  const bevelNote = bevel ? `chant avant chanfreiné à ${bevel}° pour suivre l'inclinaison` : undefined;

  const pushPlan = (role: ElevationRect['role'], partId: string | undefined, pts: Pt[], y: Mm, th: Mm) => solids.push({ role, partId, plane: 'plan', pts, offset: y, thickness: th });
  const planRect = (x0: Mm, x1: Mm, z0: Mm, z1: Mm): Pt[] => [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
  ];

  // ---------- Caisson ----------
  const sideYb = p.construction === 'sides-full' ? 0 : t;
  const sideYt = p.construction === 'sides-full' ? H : H - t;
  const skirtNote = notch ? `encoche ${skirtH} × ${skirtD} mm à l'arrière en bas, pour la plinthe du mur` : undefined;
  const slopeCut = sl ? `haut coupé à ${angleDeg}° pour suivre la pente (côté long à l'extérieur)` : undefined;
  if (!sl) {
    const sidePts = underSlope(sideOutline(sideYb, sideYt, shaped), sideYt, false);
    const sideP = toPart(sidePts, sideYb);
    const sideShaped = !isRect(sidePts);
    const sideId = add('Côté', sideP.length, sideP.width, 2, carcass, front, joinNotes(backNote(p), slopeBackCut, skirtNote, sideShaped && (!slb || notch || shaped) ? shapeNote : undefined), sideShaped ? sideP.outline : undefined);
    solids.push({ role: 'side', partId: sideId, plane: 'side', pts: sidePts, offset: 0, thickness: t });
    solids.push({ role: 'side', partId: sideId, plane: 'side', pts: sidePts, offset: W - t, thickness: t });
    section.push({ x: 0, y: 0, w: carcassDepth, h: H, role: 'side', poly: sidePts });
  } else {
    // Sous-pente : deux côtés de hauteurs différentes, le haut coupé à l'angle de la pente.
    for (const [name, x0, x1] of [
      ['Côté gauche', 0, t],
      ['Côté droit', W - t, W],
    ] as const) {
      const long = Math.max(yTop(x0), yTop(x1));
      const mid = (yTop(x0) + yTop(x1)) / 2;
      const pts = sideOutline(0, mid, shaped);
      const outlinePts = sideOutline(0, long, shaped);
      const sp = toPart(outlinePts, 0);
      const shapedSide = !isRect(outlinePts);
      const id = add(name, sp.length, sp.width, 1, carcass, front, joinNotes(backNote(p), slopeCut, skirtNote, shapedSide ? shapeNote : undefined), shapedSide ? sp.outline : undefined);
      solids.push({ role: 'side', partId: id, plane: 'side', pts, offset: x0, thickness: t });
    }
    section.push({ x: 0, y: 0, w: carcassDepth, h: H, role: 'side', poly: sideOutline(0, H, shaped) });
  }
  if (skirtH > 0 && skirtH > plinth) {
    warnings.push({
      level: 'warning',
      message: `La plinthe du mur (${skirtH} mm) passe plus haut que le dessous du meuble : monte-le sur un socle d'au moins ${Math.ceil(skirtH / 10) * 10} mm, sinon il ne touchera pas le mur.`,
    });
  }

  const topY = H - t;
  const topZ = fz(H);
  const botZ = fz(bottomY + t);
  const topX0 = p.construction === 'sides-full' ? t : 0;
  const topX1 = p.construction === 'sides-full' ? W - t : W;
  const topEdges = p.construction === 'sides-full' ? front : p.edgeBandFront ? (['front', 'left', 'right'] as const) : ([] as const);
  // Dessus qui couvre : coins avant arrondis au choix (vus de dessus).
  const topR = p.construction === 'top-over-sides' ? Math.max(0, sh.topRadius ?? 0) : 0;
  const topOutline = topR > 0 ? roundedFrontRect(topX1 - topX0, carcassDepth - topZ, topR) : undefined;
  const topLen = sl ? Math.hypot(topX1 - topX0, yTop(topX1) - yTop(topX0)) : topX1 - topX0;
  const topPanelDepth = slb ? Math.hypot(carcassDepth - topZ, yTopZ(topZ) - yTopZ(carcassDepth)) : carcassDepth - topZ;
  const topId = add(
    'Dessus',
    topLen,
    topPanelDepth,
    1,
    carcass,
    topEdges,
    joinNotes(
      backNote(p),
      bevelNote,
      sl ? `posé en pente à ${angleDeg}°, bouts coupés à ${angleDeg}°` : undefined,
      slb ? `posé en pente vers l'arrière à ${backDeg}°, chants avant et arrière coupés à ${backDeg}°` : undefined,
      topOutline ? `coins avant arrondis R${round1(Math.min(topR, (topX1 - topX0) / 2, carcassDepth - topZ))}` : undefined,
      topOutline ? shapeNote : undefined,
    ),
    topOutline,
  );
  const botId = add('Dessous', topX1 - topX0, carcassDepth - botZ, 1, carcass, front, joinNotes(backNote(p), bevelNote));
  // Dessus en pente : un parallélogramme vu de face, extrudé sur la profondeur.
  const topPoly: Pt[] = [
    [topX0, yTop(topX0) - tv],
    [topX1, yTop(topX1) - tv],
    [topX1, yTop(topX1)],
    [topX0, yTop(topX0)],
  ];
  if (sl) solids.push({ role: 'top', partId: topId, plane: 'front', pts: topPoly, offset: topZ, thickness: carcassDepth - topZ });
  else if (slb) {
    const topSide: Pt[] = [
      [topZ, round1(ceilZ(topZ))],
      [carcassDepth, round1(ceilZ(carcassDepth))],
      [carcassDepth, round1(yTopZ(carcassDepth))],
      [topZ, round1(yTopZ(topZ))],
    ];
    solids.push({ role: 'top', partId: topId, plane: 'side', pts: topSide, offset: topX0, thickness: topX1 - topX0 });
  } else pushPlan('top', topId, topOutline ? topOutline.map(([px, pz]) => [topX0 + px, topZ + pz] as Pt) : planRect(topX0, topX1, topZ, carcassDepth), topY, t);
  pushPlan('bottom', botId, planRect(topX0, topX1, botZ, carcassDepth), bottomY, t);
  if (slb) section.push({ x: topZ, y: topY, w: carcassDepth - topZ, h: t, role: 'top', poly: [[topZ, ceilZ(topZ)], [carcassDepth, ceilZ(carcassDepth)], [carcassDepth, yTopZ(carcassDepth)], [topZ, yTopZ(topZ)]] });
  else section.push({ x: topZ, y: topY, w: carcassDepth - topZ, h: t, role: 'top' });
  section.push({ x: botZ, y: bottomY, w: carcassDepth - botZ, h: t, role: 'bottom' });

  if (p.construction === 'sides-full') {
    if (sl) {
      elevation.push(
        { x: 0, y: 0, w: t, h: H, role: 'side', poly: [[0, 0], [t, 0], [t, yTop(t)], [0, yTop(0)]] },
        { x: W - t, y: 0, w: t, h: H, role: 'side', poly: [[W - t, 0], [W, 0], [W, yTop(W)], [W - t, yTop(W - t)]] },
        { x: t, y: H - t, w: Wi, h: t, role: 'top', poly: topPoly },
        { x: t, y: bottomY, w: Wi, h: t, role: 'bottom' },
      );
    } else {
      elevation.push(
        { x: 0, y: 0, w: t, h: H, role: 'side' },
        { x: W - t, y: 0, w: t, h: H, role: 'side' },
        { x: t, y: H - t, w: Wi, h: t, role: 'top' },
        { x: t, y: bottomY, w: Wi, h: t, role: 'bottom' },
      );
    }
    if (plinth > 0) {
      if (shaped) {
        // Bandeau en façade, découpé comme les côtés.
        const apron: Pt[] = cutH > 5 ? clean([[t, 0], ...baseCut(t + footW, W - t - footW), [W - t, 0], [W - t, plinth], [t, plinth]]) : planRect(t, W - t, 0, plinth);
        const local = apron.map(([x, y]) => [round1(x - t), round1(y)] as Pt);
        const id = add('Bandeau de socle', Wi, plinth, 1, carcass, front, `Affleurant à l'avant, sous le dessous · ${sh.base === 'arch' ? 'découpe en arc' : 'découpe droite entre les pieds'} · ${shapeNote}`, local);
        elevation.push({ x: t, y: 0, w: Wi, h: plinth, role: 'plinth', poly: apron });
        solids.push({ role: 'plinth', partId: id, plane: 'front', pts: apron, offset: 0, thickness: t });
        section.push({ x: 0, y: 0, w: t, h: plinth, role: 'plinth' });
      } else {
        const id = add('Plinthe', Wi, plinth, 1, carcass, [], `En retrait de ${p.plinthSetback} mm sous le dessous`);
        elevation.push({ x: t, y: 0, w: Wi, h: plinth, role: 'plinth' });
        solids.push({ role: 'plinth', partId: id, plane: 'front', pts: planRect(t, W - t, 0, plinth), offset: p.plinthSetback, thickness: t });
        section.push({ x: p.plinthSetback, y: 0, w: t, h: plinth, role: 'plinth' });
      }
    }
  } else {
    elevation.push(
      { x: 0, y: H - t, w: W, h: t, role: 'top' },
      { x: 0, y: 0, w: W, h: t, role: 'bottom' },
      { x: 0, y: t, w: t, h: H - 2 * t, role: 'side' },
      { x: W - t, y: t, w: t, h: H - 2 * t, role: 'side' },
    );
  }

  // ---------- Colonnes et montants ----------
  const n = Math.max(0, Math.floor(p.dividers));
  const colsRes = columnWidths(p.columns, n, Wi - n * t);
  if (!colsRes.widths) {
    return emptyDesign(p, [...warnings, { level: 'error', message: colsRes.error ?? 'Colonnes impossibles.' }]);
  }
  if (colsRes.warning) warnings.push({ level: 'info', message: colsRes.warning });
  const cols: { x: Mm; w: Mm }[] = [];
  {
    let x = t;
    for (const w of colsRes.widths) {
      cols.push({ x, w });
      x += w + t;
    }
  }
  const colW = cols[0].w;
  const dividerX = cols.slice(0, -1).map((c) => c.x + c.w);
  const zi = interiorDepth; // plan intérieur du fond, depuis la façade
  // ---------- Fond ----------
  if (p.back !== 'none' && backMat) {
    let bx: Mm, by: Mm, bw: Mm, bh: Mm, bz: Mm;
    if (p.back === 'surface') {
      bx = 0;
      by = plinth;
      bw = W;
      bh = (slb ? hb : H) - plinth;
      bz = carcassDepth;
    } else {
      bw = Wi + 2 * p.backEngagement - p.backClearance;
      bh = (slb ? ceilZ(interiorDepth) - y0 : Hi) + 2 * p.backEngagement - p.backClearance;
      bx = t - p.backEngagement + p.backClearance / 2;
      by = y0 - p.backEngagement + p.backClearance / 2;
      bz = p.back === 'groove' ? D - p.grooveOffset - bt : D - bt;
    }
    const label = { rabbet: 'en feuillure', groove: 'en rainure', surface: 'vissé en applique' }[p.back];
    // Fond plus grand qu'un panneau : coupé en plusieurs parties, jointes au milieu des montants.
    const limL = backMat.sheetLength - 20;
    const limW = backMat.sheetWidth - 20;
    const fits = (w: Mm, h: Mm) => Math.max(w, h) <= limL && Math.min(w, h) <= limW;
    const cuts: Mm[] = [];
    if (!sl && !fits(bw, bh) && dividerX.length) {
      let from = bx;
      const centers = dividerX.map((x) => x + t / 2);
      centers.forEach((cx, i) => {
        const next = i + 1 < centers.length ? centers[i + 1] : bx + bw;
        if (!fits(next - from, bh)) {
          cuts.push(cx);
          from = cx;
        }
      });
    }
    if (!sl && cuts.length) {
      const edges = [bx, ...cuts, bx + bw];
      const note = `Fond ${label}, en ${edges.length - 1} parties jointes au milieu des montants (vissées dans le montant)`;
      for (let k = 0; k + 1 < edges.length; k++) {
        const w = edges[k + 1] - edges[k];
        const id = add('Fond', Math.max(w, bh), Math.min(w, bh), 1, backMat, [], note);
        solids.push({ role: 'back', partId: id, plane: 'front', pts: planRect(edges[k], edges[k + 1], by, by + bh), offset: bz, thickness: bt });
      }
      section.push({ x: bz, y: by, w: bt, h: bh, role: 'back' });
    } else if (!sl) {
      const id = add('Fond', Math.max(bw, bh), Math.min(bw, bh), 1, backMat, [], `Fond ${label}`);
      solids.push({ role: 'back', partId: id, plane: 'front', pts: planRect(bx, bx + bw, by, by + bh), offset: bz, thickness: bt });
      section.push({ x: bz, y: by, w: bt, h: bh, role: 'back' });
    } else {
      // Le haut du fond suit la pente : même dépassement au-dessus du dessous du dessus que dans la feuillure.
      const over = bh - Hi; // dépassement total en hauteur (feuillures haut et bas)
      const topAt = (x: Mm) => (p.back === 'surface' ? yTop(x) : ceilAt(x) + over - (y0 - by));
      const poly: Pt[] = [
        [bx, by],
        [bx + bw, by],
        [bx + bw, topAt(bx + bw)],
        [bx, topAt(bx)],
      ];
      const maxH = Math.max(topAt(bx), topAt(bx + bw)) - by;
      // Longueur de la pièce = son plus grand côté (sens du fil du panneau).
      const tall = maxH > bw;
      const local = poly.map(([x, y]) => (tall ? [round1(y - by), round1(x - bx)] : [round1(x - bx), round1(y - by)]) as Pt);
      const id = add('Fond', Math.max(bw, maxH), Math.min(bw, maxH), 1, backMat, [], `Fond ${label}, haut coupé en pente`, local);
      solids.push({ role: 'back', partId: id, plane: 'front', pts: poly, offset: bz, thickness: bt });
      section.push({ x: bz, y: by, w: bt, h: maxH, role: 'back' });
    }
  }

  if (n > 0 && !sl) {
    const divPts = underSlope(clean([[fz(y0), y0], [zi, y0], [zi, y0 + Hi], ...frontEdge(y0, y0 + Hi)]), y0 + Hi, true);
    const dp = toPart(divPts, y0);
    const divShaped = !isRect(divPts);
    const id = add('Montant', dp.length, dp.width, n, carcass, front, slb ? slopeBackCut : divShaped ? shapeNote : bevelNote, divShaped ? dp.outline : undefined);
    for (const x of dividerX) {
      elevation.push({ x, y: y0, w: t, h: Hi, role: 'divider' });
      solids.push({ role: 'divider', partId: id, plane: 'side', pts: divPts, offset: x, thickness: t });
    }
  } else if (n > 0) {
    // Sous-pente : chaque montant a sa hauteur, le haut coupé à l'angle.
    dividerX.forEach((x, i) => {
      const yl = ceilAt(x);
      const yr = ceilAt(x + t);
      const long = Math.max(yl, yr) - y0;
      const mid = (yl + yr) / 2;
      const divPts: Pt[] = [
        [0, y0],
        [zi, y0],
        [zi, mid],
        [0, mid],
      ];
      const id = add(`Montant ${i + 1}`, long, zi, 1, carcass, front, slopeCut);
      elevation.push({ x, y: y0, w: t, h: long, role: 'divider', poly: [[x, y0], [x + t, y0], [x + t, yr], [x, yl]] });
      solids.push({ role: 'divider', partId: id, plane: 'side', pts: divPts, offset: x, thickness: t });
    });
  }

  // ---------- Portes et tiroirs (placement) ----------
  const carcassMaterial = materials.find((m) => m.id === p.carcassMaterialId);
  const boxStock = resolveStock(materials, p.carcassMaterialId, closestThickness(carcassMaterial, 15)) ?? carcass;
  const boxBottom = (backMat && backMat.thickness <= 8 ? backMat : null) ?? resolveStock(materials, 'hdf', 3) ?? backMat ?? carcass;
  const frontsPlan = planFronts({
    fronts: p.fronts,
    W,
    H,
    t,
    tf: t,
    bottomY,
    y0,
    Hi,
    cols,
    interiorDepth,
    straightSides: sh.sideProfile === 'straight',
    topAt: sl ? yTop : undefined,
    ceilAt: sl ? ceilAt : undefined,
  });
  warnings.push(...frontsPlan.warnings);

  // ---------- Étagères ----------
  // Hauteurs de chaque colonne : réparties également, ou placées une à une (mode complet).
  // Sous-pente : chaque colonne s'arrête sous le point le plus bas du dessus au-dessus d'elle ; on retire les étagères qui n'y tiennent plus.
  const colHi = cols.map((col) => (sl ? Math.min(ceilAt(col.x), ceilAt(col.x + col.w)) - y0 : Hi));
  const shelfPlan = cols.map((_, c) => {
    if (p.columns?.[c]?.rail) {
      const y = colHi[c] - HAT_SHELF_GAP - ts;
      if (y < 600) return { ys: [], minGap: 0, error: 'trop basse pour une penderie (il faut au moins 1 m sous le dessus).' };
      return { ys: [y], minGap: y };
    }
    let r = shelfPositions(p.columns?.[c], p.shelvesPerColumn, colHi[c], ts);
    // Étagères réparties automatiquement : on garde au moins 180 mm entre elles dans les colonnes basses.
    if (sl && (r.error || r.warning || (!p.columns?.[c]?.shelfY && r.ys.length > 0 && r.minGap < 180))) {
      const wanted = Math.max(0, Math.floor(p.columns?.[c]?.shelves ?? p.shelvesPerColumn));
      const minGap = 180;
      const fit = Math.max(0, Math.min(wanted, Math.floor((colHi[c] - minGap) / (ts + minGap))));
      r = shelfPositions({ ...p.columns?.[c], shelves: fit, shelfY: undefined }, fit, colHi[c], ts);
      if (fit < wanted) r.warning = `la pente ne laisse la place que pour ${fit} étagère${fit > 1 ? 's' : ''}.`;
    }
    return r;
  });
  for (const [c, sp] of shelfPlan.entries()) {
    if (sp.error) return emptyDesign(p, [...warnings, { level: 'error', message: n > 0 ? `Colonne ${c + 1} : ${sp.error}` : sp.error }]);
    if (sp.warning) warnings.push({ level: 'info', message: n > 0 ? `Colonne ${c + 1} : ${sp.warning}` : sp.warning });
  }
  const s = Math.max(0, ...shelfPlan.map((x) => x.ys.length));
  let lenDelta = 0; // longueur de l'étagère par rapport à la largeur de la colonne
  let shelfInset = 0; // décalage du bord gauche de l'étagère par rapport au bord de la colonne
  let shelfNote: string | undefined;
  if (p.shelfType === 'adjustable') {
    lenDelta = -2 * p.adjustableShelfClearance;
    shelfInset = p.adjustableShelfClearance;
    shelfNote = 'Étagère mobile sur taquets (perçage système 32)';
  } else if (p.fixedShelfJoint === 'dado') {
    lenDelta = 2 * p.dadoDepth;
    shelfInset = -p.dadoDepth;
    shelfNote = `Étagère fixe en rainure de ${p.dadoDepth} mm`;
  } else {
    shelfNote = 'Étagère fixe vissée bout à bout';
  }
  const shelfLen = round1(colW + lenDelta);
  const bow = sh.shelfFront === 'bow' ? Math.max(0, sh.shelfBow) : 0;
  // Façades encastrées : les étagères reculent pour laisser fermer les portes.
  const shelfSetback = frontsPlan.insetDepth ? Math.max(p.shelfSetback, frontsPlan.insetDepth + 2 + bow) : p.shelfSetback;
  /** La colonne garde-t-elle l'étagère à la hauteur y ? (les tiroirs prennent la place des étagères) */
  const keeps = (c: number, y: Mm) => !(y < (frontsPlan.shelfFreeBelow[c] ?? -Infinity));
  const shelfOutline = (L: Mm, d: Mm): Pt[] | undefined => {
    if (sh.shelfFront === 'rounded') return roundedFrontRect(L, d, sh.shelfRadius);
    if (sh.shelfFront === 'bow' && bow > 0) return bowFront(L, d, bow);
    return undefined;
  };
  // Toutes les étagères gardées, colonne par colonne.
  const placed: { c: number; j: number; y: Mm; zf: Mm; d: Mm; len: Mm }[] = [];
  let cutUnderSlope = 0;
  for (const [c, sp] of shelfPlan.entries()) {
    sp.ys.forEach((rel, j) => {
      const y = y0 + rel;
      if (!keeps(c, y)) return;
      const zf = fz(y + ts) + shelfSetback;
      // Mansarde vers l'arrière : l'étagère s'arrête là où son dessus touche le dessous de la pente (10 mm de jeu).
      const zEnd = slb ? Math.min(zi, ((H - tvb - (y + ts)) * carcassDepth) / (H - hb) - 10) : zi;
      if (slb && zEnd - zf < 120) {
        cutUnderSlope++;
        return;
      }
      placed.push({ c, j, y, zf, d: round1(zEnd - zf), len: round1(cols[c].w + lenDelta) });
    });
  }
  if (cutUnderSlope) warnings.push({ level: 'info', message: `Mansarde : ${cutUnderSlope} étagère${cutUnderSlope > 1 ? 's' : ''} du haut retirée${cutUnderSlope > 1 ? 's' : ''}, la pente ne lui laisse pas assez de profondeur.` });
  if (slb && placed.some((x) => x.d < round1(zi - x.zf) - 0.5)) warnings.push({ level: 'info', message: 'Mansarde : les étagères du haut sont moins profondes, elles s\'arrêtent sous la pente.' });
  if (placed.length && Math.min(...placed.map((x) => x.d)) < 80) {
    return emptyDesign(p, [...warnings, { level: 'error', message: 'Les étagères du haut deviennent trop étroites avec cette inclinaison : augmente la profondeur en haut.' }]);
  }
  // Une ligne de débit par taille d'étagère.
  const groupMap = new Map<string, typeof placed>();
  for (const x of placed) {
    const key = `${x.len}|${x.d}`;
    groupMap.set(key, [...(groupMap.get(key) ?? []), x]);
  }
  const groupList = [...groupMap.values()];
  const sameLen = new Set(placed.map((x) => x.len)).size <= 1;
  const sameDepthAll = new Set(placed.map((x) => x.d)).size <= 1;
  const label = (g: typeof placed) => {
    if (groupList.length === 1) return 'Étagère';
    const levelsTxt = [...new Set(g.map((x) => x.j + 1))].sort((a, b) => a - b).join(', ');
    const colsList = [...new Set(g.map((x) => x.c + 1))].sort((a, b) => a - b);
    const colsTxt = `colonne${colsList.length > 1 ? 's' : ''} ${colsList.join(', ')}`;
    if (sameLen) return `Étagère niveau ${levelsTxt}`;
    if (sameDepthAll) return `Étagère ${colsTxt}`;
    return `Étagère ${colsTxt} niveau ${levelsTxt}`;
  };
  const sectionYs = new Set<number>();
  for (const g of groupList) {
    const { d, len } = g[0];
    const outline = shelfOutline(len, d);
    const fNote = sh.shelfFront === 'rounded' ? `coins avant arrondis R${round1(Math.min(sh.shelfRadius, len / 2))}` : bow ? `façade galbée de ${bow} mm` : undefined;
    const id = add(label(g), len, d + bow, g.length, shelfMat!, front, joinNotes(shelfNote, fNote, outline ? shapeNote : undefined), outline);
    for (const l of g) {
      const col = cols[l.c];
      elevation.push({ x: col.x, y: l.y, w: col.w, h: ts, role: 'shelf' });
      const x0 = col.x + shelfInset;
      const base = outline ?? planRect(0, len, 0, d);
      // Contour : y = 0 à l'avant (apex du galbe), décalé à zf - bow.
      solids.push({ role: 'shelf', partId: id, plane: 'plan', pts: base.map(([px, pz]) => [x0 + px, l.zf - bow + pz] as Pt), offset: l.y, thickness: ts });
      const key = round1(l.y);
      if (!sectionYs.has(key)) {
        sectionYs.add(key);
        section.push({ x: l.zf - bow, y: l.y, w: d + bow, h: ts, role: 'shelf' });
      }
    }
  }
  if (bow > shelfSetback + 1) {
    warnings.push({
      level: frontsPlan.items.some((x) => x.kind === 'door') ? 'warning' : 'info',
      message: `Les étagères galbées dépassent de ${round1(bow - shelfSetback)} mm devant les côtés${frontsPlan.items.some((x) => x.kind === 'door') ? ' : les portes ne fermeront pas, augmente le retrait des étagères' : ''}.`,
    });
  }

  // Contrôles
  const widest = Math.max(...cols.filter((_, c) => placed.some((x) => x.c === c)).map((x) => x.w), 0);
  if (placed.length && shelfMat!.maxShelfSpan && widest > shelfMat!.maxShelfSpan) {
    warnings.push({
      level: 'warning',
      message: `Étagères de ${round1(widest)} mm de portée : au-delà de ${shelfMat!.maxShelfSpan} mm en ${shelfMat!.name}, elles risquent de fléchir. Ajoute un montant, épaissis les étagères ou ajoute un renfort.`,
    });
  }
  const minGap = Math.min(...shelfPlan.filter((x) => x.ys.length).map((x) => x.minGap));
  if (Number.isFinite(minGap) && minGap < 150) {
    warnings.push({ level: 'info', message: `Espace entre étagères de ${round1(minGap)} mm seulement.` });
  }
  if (H > 1200 && D < 400) {
    warnings.push({ level: 'info', message: 'Meuble haut et peu profond : fixe-le au mur avec des équerres anti-basculement.' });
  }
  if (sh.edgeRound > 2 && p.edgeBandFront) {
    warnings.push({ level: 'info', message: `Un arrondi de ${sh.edgeRound} mm traverse un chant plaqué fin : garde 1 à 2 mm, ou choisis un bois massif ou un chant épais.` });
  }
  if (plinth > 0 && sh.base !== 'plinth' && p.construction !== 'sides-full') {
    warnings.push({ level: 'info', message: 'Les pieds découpés demandent des côtés qui englobent le dessus et le dessous.' });
  }

  const firstDepth = placed[0]?.d ?? round1(zi - fz(y0) - shelfSetback);
  const layout: CabinetLayout = {
    t,
    shelfThickness: ts,
    backThickness: bt,
    plinth,
    y0,
    innerWidth: Wi,
    innerHeight: Hi,
    columnWidth: round1(colW),
    shelfGap: round1(shelfPlan[0].minGap === Infinity ? Hi : shelfPlan[0].minGap),
    carcassDepth,
    interiorDepth,
    shelfDepth: firstDepth,
    shelfLength: shelfLen,
    dividerX: dividerX.map(round1),
    shelfY: shelfPlan[0].ys.map(round1),
    columns: cols.map((col, c) => ({ x: round1(col.x), width: round1(col.w), shelfY: shelfPlan[c].ys.map(round1), keptShelfY: placed.filter((x) => x.c === c).map((x) => round1(x.y - y0)) })),
    fronts: frontsPlan,
    slope: sl ? { angle: angleDeg, low: sl.low, left: round1(topLeft), right: round1(topRight) } : undefined,
    slopeBack: slb ? { angle: backDeg, front: round1(H), back: round1(hb) } : undefined,
  };

  const shelvesKept = placed.length;
  const hardware = cabinetHardware(p, { n, s, shelves: shelvesKept, H, D, plinth, backW: W, backH: H - plinth });
  const allHardware = [...hardware];
  emitFronts(frontsPlan, { add, front: carcass, box: boxStock, bottom: boxBottom, edgeBand: p.edgeBandFront, tf: t, radius: p.fronts?.radius, corners: p.fronts?.radiusCorners }, { solids, elevation, section, hardware: allHardware });

  // ---------- Penderies ----------
  cols.forEach((col, c) => {
    if (!p.columns?.[c]?.rail) return;
    const hat = shelfPlan[c].ys[0];
    if (hat === undefined) return;
    const ry = y0 + hat - RAIL_BELOW_SHELF;
    const zc = interiorDepth / 2;
    solids.push({ role: 'handle', plane: 'front', pts: [[col.x, ry - 12.5], [col.x + col.w, ry - 12.5], [col.x + col.w, ry + 12.5], [col.x, ry + 12.5]], offset: zc - 12.5, thickness: 25 });
    elevation.push({ x: col.x, y: ry - 12.5, w: col.w, h: 25, role: 'handle' });
    section.push({ x: zc - 12.5, y: ry - 12.5, w: 25, h: 25, role: 'handle' });
    allHardware.push({ catalogItemId: 'hw-rail-25', label: `Tube de penderie Ø25, coupé à ${round1(col.w - 2)} mm`, quantity: 1, unit: 'pièce', noWaste: true });
    allHardware.push({ catalogItemId: 'hw-rail-support', label: 'Supports de tube de penderie', quantity: 2, unit: 'pièce', noWaste: true });
    const under = ry - plinth;
    if (under < 1000) warnings.push({ level: 'warning', message: `Penderie de la colonne ${c + 1} : seulement ${Math.round(under)} mm sous la tringle, trop court même pour des chemises (il faut 1 m).` });
    else warnings.push({ level: 'info', message: `Penderie de la colonne ${c + 1} : ${Math.round(under)} mm sous la tringle (${under >= 1500 ? 'robes et manteaux longs' : under >= 1300 ? 'vestes et manteaux courts' : 'chemises et vestes'}).` });
  });

  return {
    outer: { width: W, height: H, depth: D },
    parts,
    hardware: mergeHardware(allHardware),
    warnings,
    elevation,
    section,
    layout,
    solids,
    stocks: uniqStocks([carcass, shelfMat!, ...(backMat ? [backMat] : []), ...(frontsPlan.items.some((x) => x.kind === 'drawer') ? [boxStock, boxBottom] : [])]),
  };
}

/**
 * Largeurs intérieures des colonnes : celles fixées à la main, le reste partagé également.
 * Si toutes sont fixées, la dernière prend ce qui reste.
 */
export function columnWidths(specs: ColumnSpec[] | undefined, n: number, available: Mm): { widths?: Mm[]; error?: string; warning?: string } {
  const want = Array.from({ length: n + 1 }, (_, c) => (specs?.[c]?.width && specs[c].width! > 0 ? specs[c].width! : 0));
  const fixed = want.reduce((a, w) => a + w, 0);
  const autos = want.filter((w) => !w).length;
  let warning: string | undefined;
  let widths: Mm[];
  if (autos) {
    const each = (available - fixed) / autos;
    widths = want.map((w) => w || each);
  } else {
    widths = [...want];
    const diff = available - fixed;
    if (Math.abs(diff) > 0.5) {
      widths[n] += diff;
      warning = `Les largeurs de colonnes ne tombent pas juste : la dernière colonne fait ${round1(widths[n])} mm.`;
    }
  }
  if (available <= 0 || widths.some((w) => w < 60)) {
    return { error: n > 0 ? `Pas assez de largeur : chaque colonne doit garder au moins 60 mm (place disponible ${round1(Math.max(0, available))} mm pour ${n + 1} colonnes).` : 'Trop de montants pour cette largeur.' };
  }
  return { widths, warning };
}

/**
 * Hauteurs des étagères d'une colonne, depuis le dessus du panneau bas.
 * Placées à la main si les hauteurs sont données (et cohérentes), sinon réparties également.
 */
export function shelfPositions(spec: ColumnSpec | undefined, defaultCount: number, Hi: Mm, ts: Mm): { ys: Mm[]; minGap: Mm; error?: string; warning?: string } {
  const count = Math.max(0, Math.floor(spec?.shelves ?? defaultCount));
  if (!count) return { ys: [], minGap: Infinity };
  const equal = () => {
    const gap = (Hi - count * ts) / (count + 1);
    return Array.from({ length: count }, (_, j) => (j + 1) * gap + j * ts);
  };
  if (spec?.shelfY && spec.shelfY.length === count) {
    const ys = [...spec.shelfY].sort((a, b) => a - b);
    const gaps = ys.map((y, j) => y - (j ? ys[j - 1] + ts : 0));
    gaps.push(Hi - (ys[count - 1] + ts));
    if (gaps.every((g) => g >= 20)) return { ys, minGap: Math.min(...gaps) };
    const gap = (Hi - count * ts) / (count + 1);
    if (gap <= 0) return { ys: [], minGap: 0, error: 'Trop d\'étagères pour cette hauteur.' };
    return { ys: equal(), minGap: gap, warning: 'des étagères se chevauchent ou sortent du meuble : elles sont réparties également.' };
  }
  const gap = (Hi - count * ts) / (count + 1);
  if (gap <= 0) return { ys: [], minGap: 0, error: 'Trop d\'étagères pour cette hauteur.' };
  return { ys: equal(), minGap: gap };
}

/** Une ligne par article (le caisson et les tiroirs peuvent demander les mêmes vis ou la même colle). */
function mergeHardware(lines: HardwareLine[]): HardwareLine[] {
  const out = new Map<string, HardwareLine>();
  for (const h of lines) {
    const cur = out.get(h.catalogItemId);
    if (!cur) out.set(h.catalogItemId, { ...h });
    else if (h.catalogItemId === 'cons-wood-glue') cur.quantity = Math.max(cur.quantity, h.quantity);
    else cur.quantity += h.quantity;
  }
  return [...out.values()];
}

function backNote(p: CabinetParams): string | undefined {
  if (p.back === 'rabbet') return `Feuillure ${p.backEngagement} mm à l'arrière pour le fond`;
  if (p.back === 'groove') return `Rainure ${p.backEngagement} mm à ${p.grooveOffset} mm de l'arrière`;
  return undefined;
}

function cabinetHardware(
  p: CabinetParams,
  g: { n: number; s: number; shelves: number; H: Mm; D: Mm; plinth: Mm; backW: Mm; backH: Mm },
): HardwareLine[] {
  const lines: HardwareLine[] = [];
  const perJoint = g.D <= 300 ? 2 : g.D <= 500 ? 3 : 4;
  const fixedShelves = p.shelfType === 'fixed' ? g.shelves : 0;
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

  if (p.shelfType === 'adjustable' && g.shelves > 0) {
    lines.push({ catalogItemId: 'hw-shelf-pin-5', label: 'Taquets d\'étagère Ø5', quantity: 4 * g.shelves, unit: 'pièce' });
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

function joinNotes(...notes: (string | undefined)[]): string | undefined {
  const list = notes.filter((x): x is string => !!x);
  return list.length ? list.join(' · ') : undefined;
}

function uniqStocks(list: SheetMaterial[]): SheetMaterial[] {
  return list.filter((m, i) => list.findIndex((x) => x.id === m.id) === i);
}

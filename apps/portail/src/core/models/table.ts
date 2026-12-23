/**
 * Meubles à piètement : table, banc et établi.
 * Un plateau posé sur des pieds reliés par des ceintures (traverses hautes), avec, en option,
 * des traverses basses et une tablette basse. Tout se débite dans des panneaux :
 * - pieds carrés : lames de panneau contre-collées (3 × 18 mm = pied de 54 mm) ;
 * - pieds pleins : deux panneaux d'extrémité découpés en arche (banc, table de ferme) ;
 * - plateau d'établi : deux épaisseurs collées pour un plateau lourd et rigide.
 *
 * Repère : x = largeur depuis la gauche, y = hauteur depuis le sol, z = profondeur depuis l'avant.
 */
import { resolveStock } from '../materials';
import type { Design, ElevationRect, HardwareLine, Material, Mm, Part, SheetMaterial, Solid, Warning } from '../types';

export type FurnitureKind = 'caisson' | 'table' | 'banc' | 'etabli';

export interface TableParams {
  /** Pieds carrés contre-collés, ou deux panneaux d'extrémité pleins. */
  legStyle: 'square' | 'panel';
  /** Côté d'un pied carré (arrondi au nombre de lames). */
  legSize: Mm;
  /** Débord du plateau autour du piètement. */
  overhang: Mm;
  /** Hauteur des ceintures sous le plateau. */
  apronHeight: Mm;
  /** Retrait des ceintures par rapport à la face extérieure des pieds. */
  apronSetback: Mm;
  /** Épaisseurs de panneau collées pour le plateau (2 pour un établi). */
  topLayers: 1 | 2;
  /** Traverses basses et tablette basse. */
  lowerShelf: boolean;
  /** Hauteur du dessus de la tablette basse. */
  lowerShelfHeight: Mm;
}

export const TABLE_DEFAULTS: Record<Exclude<FurnitureKind, 'caisson'>, { width: Mm; height: Mm; depth: Mm; table: TableParams }> = {
  table: { width: 1600, height: 750, depth: 800, table: { legStyle: 'square', legSize: 54, overhang: 40, apronHeight: 90, apronSetback: 10, topLayers: 1, lowerShelf: false, lowerShelfHeight: 150 } },
  banc: { width: 1200, height: 450, depth: 320, table: { legStyle: 'panel', legSize: 54, overhang: 60, apronHeight: 80, apronSetback: 0, topLayers: 1, lowerShelf: false, lowerShelfHeight: 120 } },
  etabli: { width: 1500, height: 900, depth: 650, table: { legStyle: 'square', legSize: 72, overhang: 30, apronHeight: 110, apronSetback: 10, topLayers: 2, lowerShelf: true, lowerShelfHeight: 200 } },
};

export const defaultTableParams = (kind: Exclude<FurnitureKind, 'caisson'> = 'table'): TableParams => ({ ...TABLE_DEFAULTS[kind].table });

/** Ce que le générateur de table lit dans les réglages du meuble. */
export interface TableInput {
  kind: Exclude<FurnitureKind, 'caisson'>;
  width: Mm;
  height: Mm;
  depth: Mm;
  carcassMaterialId: string;
  carcassThickness: Mm;
  edgeBandFront: boolean;
  joinery: 'confirmat' | 'screws' | 'dowels' | 'domino';
  table?: Partial<TableParams>;
}

export interface TableLayout {
  t: Mm;
  topThickness: Mm;
  legHeight: Mm;
  legSize: Mm;
  /** Bords extérieurs du piètement (x et z). */
  x0: Mm;
  x1: Mm;
  z0: Mm;
  z1: Mm;
  /** Longueur libre entre les pieds, en largeur et en profondeur. */
  spanX: Mm;
  spanZ: Mm;
  /** Hauteur libre sous la ceinture (jambes). */
  kneeRoom: Mm;
  lowerY?: Mm;
  table: TableParams;
}

export interface TableDesign extends Design {
  table?: TableLayout;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
type Pt = [number, number];
const rect = (a: Mm, b: Mm, c: Mm, d: Mm): Pt[] => [
  [a, c],
  [b, c],
  [b, d],
  [a, d],
];

const LABEL: Record<TableInput['kind'], string> = { table: 'la table', banc: 'le banc', etabli: "l'établi" };

export function generateTable(p: TableInput, materials: Material[]): TableDesign {
  const warnings: Warning[] = [];
  const tp: TableParams = { ...defaultTableParams(p.kind), ...p.table };
  const mat = resolveStock(materials, p.carcassMaterialId, p.carcassThickness);
  const empty = (msg: string): TableDesign => ({ outer: { width: p.width, height: p.height, depth: p.depth }, parts: [], hardware: [], warnings: [{ level: 'error', message: msg }], elevation: [], section: [], stocks: [] });
  if (!mat) return empty('Choisis une matière pour le meuble.');
  const t = mat.thickness;
  const W = p.width;
  const H = p.height;
  const D = p.depth;
  const topT = t * tp.topLayers;
  const legH = H - topT;
  const ov = Math.max(0, tp.overhang);
  const x0 = ov;
  const x1 = W - ov;
  const z0 = ov;
  const z1 = D - ov;
  const square = tp.legStyle === 'square';
  const lamellas = Math.max(2, Math.round(tp.legSize / t));
  const leg = square ? lamellas * t : t;
  if (x1 - x0 < 2 * leg + 100 || z1 - z0 < (square ? 2 * leg + 60 : 120)) return empty('Le plateau est trop petit pour ce débord et ces pieds : réduis le débord ou agrandis le plateau.');
  if (legH < 200) return empty('Le meuble est trop bas pour son plateau.');
  if (square && Math.abs(leg - tp.legSize) > 1) warnings.push({ level: 'info', message: `Pieds de ${leg} mm : ${lamellas} lames de ${t} mm collées.` });

  const parts: Part[] = [];
  const solids: Solid[] = [];
  const elevation: ElevationRect[] = [];
  const section: ElevationRect[] = [];
  const hardware: HardwareLine[] = [];
  let no = 0;
  const edges = (all: boolean): Part['edgeBanding'] => (p.edgeBandFront ? (all ? ['front', 'back', 'left', 'right'] : ['front']) : []);
  const add = (name: string, length: Mm, width: Mm, quantity: number, eb: Part['edgeBanding'], notes?: string, outline?: Pt[]): string => {
    const id = `P${++no}`;
    parts.push({ id, name, length: r1(length), width: r1(width), thickness: t, materialId: mat.id, quantity, edgeBanding: eb, grainLocked: mat.hasGrain, notes, outline });
    return id;
  };

  // ---------- Plateau ----------
  const topId = add(
    tp.topLayers === 2 ? 'Plateau (2 épaisseurs)' : 'Plateau',
    W,
    D,
    tp.topLayers,
    tp.topLayers === 2 ? [] : edges(true),
    tp.topLayers === 2 ? 'Deux panneaux collés face contre face, serrés et vissés par-dessous tous les 200 mm (plateau de ' + topT + ' mm)' : 'Fixé sur les ceintures par des pattes de fixation (le bois doit pouvoir travailler)',
  );
  solids.push({ role: 'top', partId: topId, plane: 'plan', pts: rect(0, W, 0, D), offset: legH, thickness: topT });
  elevation.push({ x: 0, y: legH, w: W, h: topT, role: 'top' });
  section.push({ x: 0, y: legH, w: D, h: topT, role: 'top' });

  const apronH = Math.min(tp.apronHeight, legH * 0.4);
  const apronY = legH - apronH;
  const sb = square ? Math.max(0, Math.min(tp.apronSetback, leg - t)) : 0;
  let kneeRoom = apronY;
  let lowerY: Mm | undefined;

  if (square) {
    // ---------- Pieds contre-collés ----------
    const legId = add('Lame de pied', legH, leg, 4 * lamellas, [], `${lamellas} lames collées par pied (pied de ${leg} × ${leg} mm), serrées au serre-joint, puis poncées`);
    const corners: Pt[] = [
      [x0, z0],
      [x1 - leg, z0],
      [x0, z1 - leg],
      [x1 - leg, z1 - leg],
    ];
    for (const [x, z] of corners) solids.push({ role: 'side', partId: legId, plane: 'plan', pts: rect(x, x + leg, z, z + leg), offset: 0, thickness: legH });
    elevation.push({ x: x0, y: 0, w: leg, h: legH, role: 'side' }, { x: x1 - leg, y: 0, w: leg, h: legH, role: 'side' });
    section.push({ x: z0, y: 0, w: leg, h: legH, role: 'side' }, { x: z1 - leg, y: 0, w: leg, h: legH, role: 'side' });

    // ---------- Ceintures ----------
    const longL = x1 - x0 - 2 * leg;
    const shortL = z1 - z0 - 2 * leg;
    const longId = add('Ceinture longue', longL, apronH, 2, [], 'Entre les pieds, en retrait de ' + sb + ' mm, assemblée par tourillons ou vis de poche');
    const shortId = add('Ceinture courte', shortL, apronH, 2, [], 'Entre les pieds, en retrait de ' + sb + ' mm');
    solids.push(
      { role: 'divider', partId: longId, plane: 'front', pts: rect(x0 + leg, x1 - leg, apronY, legH), offset: z0 + sb, thickness: t },
      { role: 'divider', partId: longId, plane: 'front', pts: rect(x0 + leg, x1 - leg, apronY, legH), offset: z1 - sb - t, thickness: t },
      { role: 'divider', partId: shortId, plane: 'side', pts: rect(z0 + leg, z1 - leg, apronY, legH), offset: x0 + sb, thickness: t },
      { role: 'divider', partId: shortId, plane: 'side', pts: rect(z0 + leg, z1 - leg, apronY, legH), offset: x1 - sb - t, thickness: t },
    );
    elevation.push({ x: x0 + leg, y: apronY, w: longL, h: apronH, role: 'divider' });
    section.push({ x: z0 + leg, y: apronY, w: shortL, h: apronH, role: 'divider' });

    // ---------- Traverses et tablette basses ----------
    if (tp.lowerShelf) {
      const ly = Math.max(60, Math.min(tp.lowerShelfHeight, apronY - 250));
      lowerY = ly;
      const lowH = Math.min(80, apronH);
      const lowLong = add('Traverse basse longue', longL, lowH, 2, [], 'Entre les pieds, le dessus à ' + r1(ly) + ' mm du sol');
      const lowShort = add('Traverse basse courte', shortL, lowH, 2, []);
      const cleat = add('Tasseau de tablette', longL, 30, 2, [], "Vissé à l'intérieur des traverses basses longues, affleurant leur dessus moins l'épaisseur de la tablette");
      const shelfW = z1 - z0 - 2 * sb - 2 * t;
      const shelfId = add('Tablette basse', longL, shelfW, 1, [], 'Posée sur les tasseaux, entre les pieds');
      solids.push(
        { role: 'divider', partId: lowLong, plane: 'front', pts: rect(x0 + leg, x1 - leg, ly - lowH, ly), offset: z0 + sb, thickness: t },
        { role: 'divider', partId: lowLong, plane: 'front', pts: rect(x0 + leg, x1 - leg, ly - lowH, ly), offset: z1 - sb - t, thickness: t },
        { role: 'divider', partId: lowShort, plane: 'side', pts: rect(z0 + leg, z1 - leg, ly - lowH, ly), offset: x0 + sb, thickness: t },
        { role: 'divider', partId: lowShort, plane: 'side', pts: rect(z0 + leg, z1 - leg, ly - lowH, ly), offset: x1 - sb - t, thickness: t },
        { role: 'shelf', partId: shelfId, plane: 'plan', pts: rect(x0 + leg, x1 - leg, z0 + sb + t, z1 - sb - t), offset: ly - t, thickness: t },
      );
      void cleat; // tasseaux cachés : pas dessinés
      elevation.push({ x: x0 + leg, y: ly - lowH, w: longL, h: lowH, role: 'divider' }, { x: x0 + leg, y: ly - t, w: longL, h: t, role: 'shelf' });
      section.push({ x: z0 + leg, y: ly - lowH, w: shortL, h: lowH, role: 'divider' }, { x: z0 + sb + t, y: ly - t, w: shelfW, h: t, role: 'shelf' });
      hardware.push({ catalogItemId: 'hw-screw-4x40', label: 'Vis bois 4×40 (tasseaux et tablette basse)', quantity: Math.ceil(longL / 150) * 2 + 6, unit: 'pièce' });
    }
    // Quincaillerie : tourillons (2 par about de ceinture) ou vis, pattes de plateau, colle.
    const joints = 8 + (tp.lowerShelf ? 8 : 0);
    if (p.joinery === 'dowels' || p.joinery === 'domino') hardware.push({ catalogItemId: p.joinery === 'dowels' ? 'hw-dowel-8x35' : 'hw-domino-5x30', label: p.joinery === 'dowels' ? 'Tourillons 8×35 (2 par about)' : 'Dominos 5×30 (2 par about)', quantity: joints * 2, unit: 'pièce' });
    else hardware.push({ catalogItemId: 'hw-screw-4x50', label: 'Vis 4×50 en biais (vis de poche) pour les ceintures', quantity: joints * 2, unit: 'pièce' });
  } else {
    // ---------- Pieds pleins (panneaux d'extrémité en arche) ----------
    const pw = z1 - z0;
    const arch = Math.min(pw * 0.35, legH * 0.25);
    const foot = Math.max(50, pw * 0.18);
    const outline: Pt[] = [
      [0, 0],
      [0, foot],
      [arch, foot + (pw - 2 * foot) * 0.15],
      [arch, pw - foot - (pw - 2 * foot) * 0.15],
      [0, pw - foot],
      [0, pw],
      [legH, pw],
      [legH, 0],
    ].map(([x, y]) => [r1(x), r1(y)] as Pt);
    const legId = add('Pied', legH, pw, 2, edges(true), 'Panneau d\'extrémité, arche découpée en bas à la scie sauteuse (voir le gabarit)', outline);
    const lx0 = x0;
    const lx1 = x1 - t;
    const legPts = outline.map(([h, w]) => [z0 + w, h] as Pt);
    solids.push({ role: 'side', partId: legId, plane: 'side', pts: legPts, offset: lx0, thickness: t }, { role: 'side', partId: legId, plane: 'side', pts: legPts, offset: lx1, thickness: t });
    elevation.push({ x: lx0, y: 0, w: t, h: legH, role: 'side' }, { x: lx1, y: 0, w: t, h: legH, role: 'side' });
    section.push({ x: z0, y: 0, w: pw, h: legH, role: 'side', poly: outline.map(([h, w]) => [z0 + w, h] as Pt) });
    // Traverse sous le plateau, au milieu, qui raidit et empêche le banc de se mettre en losange.
    const spanL = lx1 - lx0 - t;
    const travId = add('Traverse', spanL, apronH, 1, [], 'Sous le plateau, au milieu de la profondeur, vissée dans les pieds (2 vis 4×50 de chaque côté)');
    const zc = (z0 + z1) / 2 - t / 2;
    solids.push({ role: 'divider', partId: travId, plane: 'front', pts: rect(lx0 + t, lx1, apronY, legH), offset: zc, thickness: t });
    elevation.push({ x: lx0 + t, y: apronY, w: spanL, h: apronH, role: 'divider' });
    section.push({ x: zc, y: apronY, w: t, h: apronH, role: 'divider' });
    if (tp.lowerShelf) {
      const ly = Math.max(60, Math.min(tp.lowerShelfHeight, apronY - 200));
      lowerY = ly;
      const shelfId = add('Tablette basse', spanL, pw - 2 * foot, 1, edges(false), 'Entre les pieds, vissée de l\'extérieur (3 vis 4×50 de chaque côté)');
      solids.push({ role: 'shelf', partId: shelfId, plane: 'plan', pts: rect(lx0 + t, lx1, z0 + foot, z1 - foot), offset: ly - t, thickness: t });
      elevation.push({ x: lx0 + t, y: ly - t, w: spanL, h: t, role: 'shelf' });
      section.push({ x: z0 + foot, y: ly - t, w: pw - 2 * foot, h: t, role: 'shelf' });
    }
    kneeRoom = apronY;
    hardware.push({ catalogItemId: 'hw-screw-4x50', label: 'Vis 4×50 (traverse, tablette)', quantity: 4 + (tp.lowerShelf ? 6 : 0), unit: 'pièce' });
  }

  // Fixation du plateau.
  if (tp.topLayers === 2) hardware.push({ catalogItemId: 'hw-screw-4x30', label: 'Vis 4×30 pour coller-serrer les deux épaisseurs du plateau', quantity: Math.ceil(W / 200) * Math.ceil(D / 200), unit: 'pièce' });
  hardware.push({ catalogItemId: 'hw-screw-4x40', label: 'Vis 4×40 et pattes pour fixer le plateau', quantity: square ? 10 : 6, unit: 'pièce' });
  hardware.push({ catalogItemId: 'cons-wood-glue', label: 'Colle à bois', quantity: 1, unit: 'flacon', noWaste: true });

  // ---------- Contrôles ----------
  const spanX = square ? x1 - x0 - 2 * leg : x1 - x0 - 2 * t;
  const spanZ = z1 - z0 - (square ? 2 * leg : 0);
  const matDef = materials.find((m) => m.id === mat.materialId);
  const span18 = matDef?.maxShelfSpan18 ?? 700;
  // Un plateau vissé sur ceintures se comporte bien mieux qu'une étagère libre : on tolère 1,6 fois sa portée.
  const okSpan = span18 * Math.pow(topT / 18, 1.5) * 1.6;
  // Pieds carrés : le plateau repose sur les ceintures longues, il porte dans la profondeur ; pieds pleins : entre les deux pieds.
  const span = square ? spanZ - 2 * sb : spanX;
  if (span > okSpan) warnings.push({ level: 'warning', message: `Le plateau porte sur ${Math.round(span)} mm entre ses appuis : il risque de fléchir. Prends une épaisseur de plus${p.kind === 'etabli' ? '' : ' ou passe à deux épaisseurs collées'}.` });
  if (p.kind === 'table' && kneeRoom < 620) warnings.push({ level: 'warning', message: `Seulement ${Math.round(kneeRoom)} mm sous la ceinture : il en faut environ 620 pour passer les jambes. Baisse la ceinture ou monte la table.` });
  if (p.kind === 'table' && (H < 700 || H > 790)) warnings.push({ level: 'info', message: 'Une table se fait le plus souvent entre 720 et 760 mm de haut.' });
  if (p.kind === 'etabli' && (H < 800 || H > 1000)) warnings.push({ level: 'info', message: "Règle d'atelier : le plateau d'un établi arrive à la hauteur de ton poignet bras tendu (souvent 850 à 950 mm)." });
  if (p.kind === 'banc' && (H < 400 || H > 500)) warnings.push({ level: 'info', message: 'Un banc se fait le plus souvent entre 430 et 470 mm de haut.' });
  if (p.kind === 'banc' && spanX > 1300 && !tp.lowerShelf) warnings.push({ level: 'info', message: 'Banc long : ajoute la tablette basse, elle raidit le piètement.' });
  if (p.kind === 'etabli' && !tp.lowerShelf) warnings.push({ level: 'info', message: "La tablette basse alourdit l'établi et l'empêche de bouger quand tu rabotes." });
  if (H / Math.min(D, W) > 1.6) warnings.push({ level: 'warning', message: `${LABEL[p.kind][0].toUpperCase()}${LABEL[p.kind].slice(1)} est haut pour sa profondeur : il risque de basculer.` });

  const stocks: SheetMaterial[] = [mat];
  return {
    outer: { width: W, height: H, depth: D },
    parts,
    hardware,
    warnings,
    elevation,
    section,
    stocks,
    solids,
    table: { t, topThickness: topT, legHeight: legH, legSize: leg, x0, x1, z0, z1, spanX, spanZ, kneeRoom, lowerY, table: tp },
  };
}

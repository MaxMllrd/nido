/**
 * Perçages pièce par pièce, au système 32 : taquets d'étagères, embases de charnières,
 * cuvettes de charnières, coulisses de tiroirs et vis d'assemblage du caisson.
 *
 * Chaque pièce physique (côté gauche, côté droit, montant 1, porte 2…) reçoit sa liste de trous,
 * dans le repère de la pièce débitée : x le long de la longueur (sens du fil), y le long de la largeur.
 * Pour un côté ou un montant : x = hauteur depuis le bas de la pièce, y = profondeur depuis la façade.
 * Pour une porte : x = hauteur depuis le bas, y = distance au chant côté charnières.
 */
import type { CabinetDesign, CabinetParams } from './models/cabinet';
import { HINGE_CUP_AXIS, HINGE_EDGE, type DoorItem } from './models/fronts';
import type { Mm } from './types';

/** Pas du système 32 et recul de la première rangée par rapport au chant avant. */
export const SYS32_PITCH: Mm = 32;
export const SYS32_EDGE: Mm = 37;

export type HoleKind = 'taquet' | 'embase' | 'cuvette' | 'coulisse' | 'assemblage';

export interface Hole {
  x: Mm;
  y: Mm;
  /** Diamètre (mm). */
  d: Mm;
  /** Profondeur (mm) ; 0 = traversant. */
  depth: Mm;
  kind: HoleKind;
}

export interface PieceDrilling {
  /** Pièce de la liste de débit. */
  partId: string;
  /** Nom de la pièce physique (« Côté gauche », « Porte 2 »…). */
  label: string;
  /** Face percée, en mots (« face intérieure », « face arrière »…). */
  face: string;
  length: Mm;
  width: Mm;
  holes: Hole[];
}

export const HOLE_LABEL: Record<HoleKind, string> = {
  taquet: 'Taquets Ø5 × 10',
  embase: 'Embases de charnière Ø5 × 12',
  cuvette: 'Cuvettes de charnière Ø35 × 12',
  coulisse: 'Coulisses : avant-trous Ø2,5 × 10',
  assemblage: 'Assemblage du caisson',
};

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Hauteurs des charnières d'une porte (depuis son bas) : 100 mm du haut et du bas, les autres réparties. */
export function hingeHeights(door: Pick<DoorItem, 'y0' | 'y1' | 'hinges' | 'topLeft' | 'topRight' | 'hinge'>): Mm[] {
  // Sous la pente, la charnière haute suit le haut de la porte du côté des charnières.
  const top = door.topLeft !== undefined ? (door.hinge === 'left' ? door.topLeft : door.topRight!) : door.y1;
  const h = top - door.y0;
  const n = Math.max(2, door.hinges);
  const lo = HINGE_EDGE;
  const hi = h - HINGE_EDGE;
  return Array.from({ length: n }, (_, k) => r1(lo + ((hi - lo) * k) / (n - 1)));
}

/** Trous de coulisse (système 32), depuis l'avant de la coulisse. */
export function slideHoles(length: Mm): Mm[] {
  const out = [SYS32_EDGE];
  const mid = SYS32_EDGE + SYS32_PITCH * Math.round((length / 2 - SYS32_EDGE) / SYS32_PITCH);
  const last = SYS32_EDGE + SYS32_PITCH * Math.floor((length - SYS32_EDGE - 20) / SYS32_PITCH);
  for (const v of [mid, last]) if (v > out[out.length - 1] + 40) out.push(v);
  return out;
}

/**
 * Calcule les perçages d'un caisson. Rend une entrée par pièce physique percée,
 * dans l'ordre : côtés, montants, portes.
 */
export function buildDrillings(p: CabinetParams, d: CabinetDesign): PieceDrilling[] {
  const L = d.layout;
  if (!L || !d.parts.length) return [];
  const { t, y0, innerHeight: Hi, interiorDepth } = L;
  const H = d.outer.height;
  const sideYb = p.construction === 'sides-full' ? 0 : t;
  const fr = L.fronts;
  const insetZ = fr.mount === 'inset' ? fr.insetDepth : 0;
  const cols = L.columns;
  const n = cols.length;
  const sl = L.slope;
  /** Hauteur (absolue) du dessous du dessus à l'abscisse x, sous la pente comprise. */
  const ceil = (x: Mm) => {
    if (!sl) return y0 + Hi;
    const W = d.outer.width;
    const top = sl.left + ((sl.right - sl.left) * x) / W;
    return top - t / Math.cos((sl.angle * Math.PI) / 180);
  };

  // Pièces du débit par nom.
  const byName = (name: string) => d.parts.find((x) => x.name === name);
  const sideL = byName('Côté gauche') ?? byName('Côté');
  const sideR = byName('Côté droit') ?? byName('Côté');

  /** Trous percés dans la paroi à l'abscisse xWall, côté colonne c (pour les taquets, coulisses, embases). */
  const wall = (c: number): Hole[] => {
    const holes: Hole[] = [];
    const col = cols[c];
    if (!col) return holes;
    // Taquets : deux rangées à 37 mm de l'avant et de l'arrière, tous les 32 mm, hors zone des tiroirs.
    if (p.shelfType === 'adjustable' && col.keptShelfY.length) {
      const free = fr.shelfFreeBelow[c] ?? 0;
      const lo = Math.max(y0 + 64, free + 32);
      const xLeft = col.x;
      const hiY = Math.min(ceil(xLeft), ceil(xLeft + col.width)) - 64;
      const zs = [insetZ + SYS32_EDGE, interiorDepth - SYS32_EDGE];
      const sb = L.slopeBack;
      /** Mansarde vers l'arrière : la rangée du fond s'arrête plus bas que celle de devant. */
      const hiAt = (z: Mm) => (sb ? Math.min(hiY, sb.front - ((sb.front - sb.back) * z) / L.carcassDepth - t / Math.cos((sb.angle * Math.PI) / 180) - 64) : hiY);
      for (let y = y0 + 64 + SYS32_PITCH * Math.ceil((lo - y0 - 64) / SYS32_PITCH); y <= hiY; y += SYS32_PITCH) {
        for (const z of zs) if (y <= hiAt(z)) holes.push({ x: y, y: z, d: 5, depth: 10, kind: 'taquet' });
      }
    }
    // Coulisses de tiroirs : sur l'axe de la coulisse, depuis l'avant du caisson de tiroir.
    for (const it of fr.items) {
      if (it.kind !== 'drawer' || it.col !== c) continue;
      const axis = y0 + it.slideAxis;
      for (const z of slideHoles(it.box.depth)) holes.push({ x: axis, y: it.box.z0 + z, d: 2.5, depth: 10, kind: 'coulisse' });
    }
    return holes;
  };

  /** Embases de charnière pour les portes de la colonne c dont les charnières sont du côté `side`. */
  const hingePlates = (c: number, side: 'left' | 'right'): Hole[] => {
    const holes: Hole[] = [];
    for (const it of fr.items) {
      if (it.kind !== 'door' || it.col !== c || it.hinge !== side) continue;
      for (const hy of hingeHeights(it)) {
        const y = it.y0 + hy;
        // Embase à deux vis : 37 et 69 mm de l'avant (système 32), centrée sur la cuvette.
        for (const z of [SYS32_EDGE, SYS32_EDGE + SYS32_PITCH]) holes.push({ x: y, y: insetZ + z, d: 5, depth: 12, kind: 'embase' });
      }
    }
    return holes;
  };

  /** Vis d'assemblage dans l'épaisseur d'un panneau horizontal (dessus, dessous, étagère fixe) à la hauteur yMid. */
  const screwRow = (yMid: Mm, depth: Mm, z0 = 0): Hole[] => {
    const d0 = p.joinery === 'confirmat' ? 7 : p.joinery === 'dowels' ? 8 : p.joinery === 'domino' ? 0 : 4;
    if (!d0) return [];
    const zs = depth > 400 ? [50, depth / 2, depth - 50] : [50, depth - 50];
    return zs.map((z) => ({ x: yMid, y: r1(z0 + z), d: d0, depth: p.joinery === 'dowels' ? 12 : 0, kind: 'assemblage' as const }));
  };

  const toSide = (holes: Hole[], yb: Mm): Hole[] => holes.map((h) => ({ ...h, x: r1(h.x - yb), y: r1(h.y) }));
  const out: PieceDrilling[] = [];

  // ---------- Côtés ----------
  const carcassRows: Hole[] = [];
  if (p.construction === 'sides-full') {
    carcassRows.push(...screwRow(L.plinth + t / 2, L.carcassDepth));
    if (!sl) carcassRows.push(...screwRow(H - t / 2, L.carcassDepth));
  }
  const fixedRows = (c: number): Hole[] =>
    p.shelfType === 'fixed' && p.fixedShelfJoint === 'butt' ? (cols[c]?.keptShelfY ?? []).flatMap((y) => screwRow(y0 + y + L.shelfThickness / 2, L.shelfDepth, p.shelfSetback)) : [];
  const sides: { part: typeof sideL; label: string; c: number; side: 'left' | 'right' }[] = [
    { part: sideL, label: 'Côté gauche', c: 0, side: 'left' },
    { part: sideR, label: 'Côté droit', c: n - 1, side: 'right' },
  ];
  for (const s of sides) {
    if (!s.part) continue;
    const holes = [...wall(s.c), ...hingePlates(s.c, s.side), ...carcassRows, ...fixedRows(s.c)];
    out.push({ partId: s.part.id, label: s.label, face: 'face intérieure', length: s.part.length, width: s.part.width, holes: toSide(holes, sideYb) });
  }

  // ---------- Montants ----------
  for (let i = 0; i < n - 1; i++) {
    const part = byName(`Montant ${i + 1}`) ?? byName('Montant');
    if (!part) continue;
    // Taquets traversants : la même rangée sert aux deux colonnes voisines.
    const left = [...wall(i), ...hingePlates(i, 'right'), ...fixedRows(i)];
    const right = [...wall(i + 1), ...hingePlates(i + 1, 'left'), ...fixedRows(i + 1)];
    const key = (h: Hole) => `${h.kind}|${h.x}|${h.y}`;
    const seen = new Set(left.map(key));
    const merged = [...left, ...right.filter((h) => !seen.has(key(h)))].map((h) => (h.kind === 'taquet' ? { ...h, depth: 0 } : h));
    out.push({ partId: part.id, label: `Montant ${i + 1}`, face: 'deux faces (taquets traversants)', length: part.length, width: part.width, holes: toSide(merged, y0) });
  }

  // ---------- Portes ----------
  const door = byName('Porte');
  let k = 0;
  for (const it of fr.items) {
    if (it.kind !== 'door') continue;
    k++;
    const long = (it.topLeft !== undefined ? Math.max(it.topLeft, it.topRight!) : it.y1) - it.y0;
    const part = d.parts.find((x) => x.name === 'Porte' && Math.abs(x.width - (it.x1 - it.x0)) < 0.6 && Math.abs(x.length - long) < 0.6) ?? door;
    if (!part) continue;
    const holes: Hole[] = hingeHeights(it).map((hy) => ({ x: hy, y: HINGE_CUP_AXIS, d: 35, depth: 12, kind: 'cuvette' }));
    out.push({
      partId: part.id,
      label: `Porte ${k} (charnières à ${it.hinge === 'left' ? 'gauche' : 'droite'})`,
      face: 'face arrière, y depuis le chant côté charnières',
      length: part.length,
      width: part.width,
      holes,
    });
  }
  return out;
}

/** Nombre de trous par sorte, pour le résumé. */
export function countHoles(list: PieceDrilling[]): Record<HoleKind, number> {
  const c: Record<HoleKind, number> = { taquet: 0, embase: 0, cuvette: 0, coulisse: 0, assemblage: 0 };
  for (const p of list) for (const h of p.holes) c[h.kind]++;
  return c;
}

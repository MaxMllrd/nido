import type { Mm, Part } from './types';

/**
 * Calepinage : placement des pièces sur des panneaux, en coupes guillotine
 * (chaque coupe traverse le morceau de bout en bout, comme à la scie sur table
 * ou à la scie plongeante sur rail).
 */

export interface StockSheet {
  id: string;
  label: string;
  length: Mm; // axe X, sens du fil
  width: Mm; // axe Y
  /** Nombre disponible (Infinity pour un format acheté en magasin). Les chutes passent en premier. */
  available: number;
}

export interface NestingOptions {
  kerf: Mm; // épaisseur du trait de scie
  trim: Mm; // délignage sur chaque bord du panneau
}

export interface Placement {
  partId: string;
  name: string;
  x: Mm;
  y: Mm;
  /** Étendue sur l'axe X du panneau. */
  dx: Mm;
  /** Étendue sur l'axe Y du panneau. */
  dy: Mm;
  rotated: boolean;
}

export interface NestedSheet {
  stockId: string;
  label: string;
  length: Mm;
  width: Mm;
  placements: Placement[];
  usedArea: number;
  utilization: number; // 0..1
}

export interface NestingResult {
  sheets: NestedSheet[];
  unplaced: { partId: string; name: string; length: Mm; width: Mm }[];
  partsArea: number;
  sheetsArea: number;
  /** Pourcentage de chute sur les panneaux entamés. */
  wastePercent: number;
}

interface Piece {
  partId: string;
  name: string;
  l: Mm;
  w: Mm;
  rotatable: boolean;
}

interface Rect {
  x: Mm;
  y: Mm;
  w: Mm;
  h: Mm;
}

interface OpenSheet {
  stock: StockSheet;
  free: Rect[];
  placements: Placement[];
  usedArea: number;
}

type SortRule = 'area' | 'longest' | 'width' | 'perimeter';
type SplitRule = 'shorter-leftover' | 'longer-leftover' | 'horizontal' | 'vertical';
type FitRule = 'best-area' | 'best-short-side';

export function nestParts(parts: Part[], stocks: StockSheet[], opts: NestingOptions): NestingResult {
  const pieces: Piece[] = [];
  for (const p of parts) {
    for (let i = 0; i < p.quantity; i++) {
      pieces.push({ partId: p.id, name: p.name, l: p.length, w: p.width, rotatable: !p.grainLocked });
    }
  }
  const partsArea = pieces.reduce((a, p) => a + p.l * p.w, 0);

  const sorts: SortRule[] = ['area', 'longest', 'width', 'perimeter'];
  const splits: SplitRule[] = ['shorter-leftover', 'longer-leftover', 'horizontal', 'vertical'];
  const fits: FitRule[] = ['best-area', 'best-short-side'];

  let best: { sheets: OpenSheet[]; unplaced: Piece[] } | null = null;
  let bestScore = -Infinity;
  for (const s of sorts) {
    for (const sp of splits) {
      for (const f of fits) {
        const r = pack(sortPieces(pieces, s), stocks, opts, sp, f);
        const score = scoreResult(r.sheets, r.unplaced);
        if (score > bestScore) {
          bestScore = score;
          best = r;
        }
      }
    }
  }
  // Recherche complémentaire : ordres de placement perturbés (graine fixe, résultat reproductible),
  // tant qu'on n'a pas atteint le minimum théorique de panneaux et dans un budget de temps court.
  const stock = stocks.find((x) => x.available === Infinity) ?? stocks[0];
  const usable = stock ? (stock.length - 2 * opts.trim) * (stock.width - 2 * opts.trim) : 0;
  const lowerBound = usable > 0 ? Math.ceil(partsArea / usable) : 0;
  const rand = mulberry32(pieces.length * 7919 + Math.round(partsArea) % 100000);
  const deadline = now() + 60;
  const base = sortPieces(pieces, 'area');
  for (let it = 0; it < 400 && best && (best.unplaced.length > 0 || best.sheets.length > lowerBound || it < 60) && now() < deadline; it++) {
    const order = [...base];
    const swaps = 1 + Math.floor(rand() * Math.max(1, order.length / 3));
    for (let k = 0; k < swaps; k++) {
      const i = Math.floor(rand() * order.length);
      const j = Math.min(order.length - 1, i + 1 + Math.floor(rand() * 4));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const r = pack(order, stocks, opts, splits[Math.floor(rand() * splits.length)], fits[Math.floor(rand() * fits.length)]);
    const score = scoreResult(r.sheets, r.unplaced);
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  const res = best ?? { sheets: [], unplaced: pieces };

  const sheets: NestedSheet[] = res.sheets.map((s) => ({
    stockId: s.stock.id,
    label: s.stock.label,
    length: s.stock.length,
    width: s.stock.width,
    placements: s.placements,
    usedArea: s.usedArea,
    utilization: s.usedArea / (s.stock.length * s.stock.width),
  }));
  const sheetsArea = sheets.reduce((a, s) => a + s.length * s.width, 0);
  const placedArea = sheets.reduce((a, s) => a + s.usedArea, 0);
  return {
    sheets,
    unplaced: res.unplaced.map((p) => ({ partId: p.partId, name: p.name, length: p.l, width: p.w })),
    partsArea,
    sheetsArea,
    wastePercent: sheetsArea > 0 ? Math.round((1 - placedArea / sheetsArea) * 1000) / 10 : 0,
  };
}

function sortPieces(pieces: Piece[], rule: SortRule): Piece[] {
  const key: Record<SortRule, (p: Piece) => number> = {
    area: (p) => p.l * p.w,
    longest: (p) => Math.max(p.l, p.w),
    width: (p) => Math.min(p.l, p.w),
    perimeter: (p) => p.l + p.w,
  };
  return [...pieces].sort((a, b) => key[rule](b) - key[rule](a) || b.l * b.w - a.l * a.w);
}

/** Moins de panneaux, puis un remplissage le plus concentré possible (grosses chutes réutilisables). */
function scoreResult(sheets: OpenSheet[], unplaced: Piece[]): number {
  const fill = sheets.reduce((a, s) => {
    const u = s.usedArea / (s.stock.length * s.stock.width);
    return a + u * u;
  }, 0);
  return -unplaced.length * 1e6 - sheets.length * 1e3 + fill;
}

function pack(pieces: Piece[], stocks: StockSheet[], opts: NestingOptions, split: SplitRule, fit: FitRule) {
  const sheets: OpenSheet[] = [];
  const unplaced: Piece[] = [];
  const used = new Map<string, number>();
  const ordered = [...stocks].sort((a, b) => (a.available === Infinity ? 1 : 0) - (b.available === Infinity ? 1 : 0));

  for (const piece of pieces) {
    let placed = false;
    // 1. dans un panneau déjà entamé
    let bestCand: { sheet: OpenSheet; idx: number; rot: boolean; score: number } | null = null;
    for (const sheet of sheets) {
      const c = findSpot(sheet.free, piece, opts.kerf, fit);
      if (c && (!bestCand || c.score < bestCand.score)) bestCand = { sheet, ...c };
    }
    if (bestCand) {
      place(bestCand.sheet, bestCand.idx, piece, bestCand.rot, opts.kerf, split);
      placed = true;
    } else {
      // 2. sinon on entame un nouveau panneau
      for (const stock of ordered) {
        if ((used.get(stock.id) ?? 0) >= stock.available) continue;
        const sheet = newSheet(stock, opts);
        const c = findSpot(sheet.free, piece, opts.kerf, fit);
        if (!c) continue;
        used.set(stock.id, (used.get(stock.id) ?? 0) + 1);
        sheets.push(sheet);
        place(sheet, c.idx, piece, c.rot, opts.kerf, split);
        placed = true;
        break;
      }
    }
    if (!placed) unplaced.push(piece);
  }
  return { sheets, unplaced };
}

function newSheet(stock: StockSheet, opts: NestingOptions): OpenSheet {
  // Astuce classique : chaque pièce "consomme" un trait de scie en plus, et la zone utile
  // est agrandie d'un trait pour que la dernière pièce puisse toucher le bord déligné.
  const w = stock.length - 2 * opts.trim + opts.kerf;
  const h = stock.width - 2 * opts.trim + opts.kerf;
  return { stock, free: w > 0 && h > 0 ? [{ x: opts.trim, y: opts.trim, w, h }] : [], placements: [], usedArea: 0 };
}

function findSpot(free: Rect[], p: Piece, kerf: Mm, fit: FitRule) {
  let best: { idx: number; rot: boolean; score: number } | null = null;
  const orientations: { rot: boolean; dx: Mm; dy: Mm }[] = [{ rot: false, dx: p.l, dy: p.w }];
  if (p.rotatable && p.l !== p.w) orientations.push({ rot: true, dx: p.w, dy: p.l });
  free.forEach((r, idx) => {
    for (const o of orientations) {
      const need = { w: o.dx + kerf, h: o.dy + kerf };
      if (need.w <= r.w + 1e-6 && need.h <= r.h + 1e-6) {
        const score =
          fit === 'best-area' ? r.w * r.h - need.w * need.h : Math.min(r.w - need.w, r.h - need.h);
        if (!best || score < best.score) best = { idx, rot: o.rot, score };
      }
    }
  });
  return best as { idx: number; rot: boolean; score: number } | null;
}

function place(sheet: OpenSheet, idx: number, p: Piece, rot: boolean, kerf: Mm, split: SplitRule) {
  const r = sheet.free[idx];
  const dx = rot ? p.w : p.l;
  const dy = rot ? p.l : p.w;
  const w = dx + kerf;
  const h = dy + kerf;
  sheet.placements.push({ partId: p.partId, name: p.name, x: r.x, y: r.y, dx, dy, rotated: rot });
  sheet.usedArea += dx * dy;

  const rightW = r.w - w;
  const topH = r.h - h;
  let horizontalCut: boolean; // true : la coupe traverse toute la largeur du rectangle libre
  switch (split) {
    case 'horizontal':
      horizontalCut = true;
      break;
    case 'vertical':
      horizontalCut = false;
      break;
    case 'shorter-leftover':
      horizontalCut = rightW < topH;
      break;
    case 'longer-leftover':
      horizontalCut = rightW >= topH;
      break;
  }
  const next: Rect[] = [];
  if (horizontalCut) {
    // bande du dessus pleine largeur, reste à droite de la pièce limité à sa hauteur
    if (topH > 0) next.push({ x: r.x, y: r.y + h, w: r.w, h: topH });
    if (rightW > 0) next.push({ x: r.x + w, y: r.y, w: rightW, h });
  } else {
    if (rightW > 0) next.push({ x: r.x + w, y: r.y, w: rightW, h: r.h });
    if (topH > 0) next.push({ x: r.x, y: r.y + h, w, h: topH });
  }
  sheet.free.splice(idx, 1, ...next);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

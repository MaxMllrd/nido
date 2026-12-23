/**
 * Exports techniques sans dépendance : plan coté d'une pièce en SVG, pièces et panneaux calepinés
 * en DXF (R12, lu par tous les logiciels de CNC et de découpe laser) et en SVG.
 * Unités : millimètres. Calques DXF : CONTOUR (découpe), PERCAGE (trous), TEXTE (repères).
 */
import type { Hole, HoleKind, PieceDrilling } from './drilling';
import { HOLE_LABEL } from './drilling';
import type { NestedSheet } from './nesting';
import type { Part } from './types';

type Pt = [number, number];

const fmt = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Contour d'une pièce dans son repère (x le long de la longueur, y le long de la largeur). */
export function partOutline(p: Pick<Part, 'length' | 'width' | 'outline'>): Pt[] {
  return p.outline?.length
    ? p.outline
    : [
        [0, 0],
        [p.length, 0],
        [p.length, p.width],
        [0, p.width],
      ];
}

const HOLE_COLOR: Record<HoleKind, string> = {
  taquet: '#2a6fdb',
  embase: '#b5179e',
  cuvette: '#d1495b',
  coulisse: '#2a9d8f',
  assemblage: '#6c757d',
};

/** Regroupe des valeurs proches (à 0,5 mm) et les trie. */
const distinct = (vals: number[]) => [...new Set(vals.map((v) => Math.round(v * 2) / 2))].sort((a, b) => a - b);

/**
 * Plan coté d'une pièce, en SVG autonome : contour, cotes hors tout, trous avec leur position.
 * Vue de la face percée ; y = 0 en bas (chant avant pour un côté, chant des charnières pour une porte).
 */
export function pieceSvg(p: Pick<Part, 'id' | 'name' | 'length' | 'width' | 'thickness' | 'outline'>, drill?: PieceDrilling, opts: { title?: string } = {}): string {
  const L = p.length;
  const Wd = p.width;
  const holes = drill?.holes ?? [];
  const size = Math.max(L, Wd, 300);
  const font = size * 0.022;
  const stroke = size * 0.0015;
  const gap = font * 1.6;
  const rowsY = distinct(holes.map((h) => h.y));
  const others = holes.filter((h) => h.kind !== 'taquet');
  const colsX = distinct(others.map((h) => h.x));
  const right = rowsY.length ? gap * (rowsY.length + 1.5) : gap * 1.5;
  const below = (colsX.length ? gap * 2.4 : 0) + gap * 2;
  const vx = -gap * 2;
  const vy = -gap * 3.2;
  const vw = L + gap * 2 + right;
  const nKinds = new Set(holes.map((h) => h.kind)).size;
  const vh = Wd + gap * 3.2 + below + (nKinds ? gap * (nKinds * 1.05 + 0.6) : 0);
  const Y = (y: number) => Wd - y;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${Math.round(vw)}mm" height="${Math.round(vh)}mm" font-family="Helvetica, Arial, sans-serif">`);
  o.push(`<title>${esc(opts.title ?? `${p.id} ${p.name}`)}</title>`);
  o.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#fff"/>`);
  const title = opts.title ?? `${p.id} · ${p.name}`;
  o.push(`<text x="0" y="${-gap * 2.2}" font-size="${font * 1.25}" font-weight="700" fill="#111">${esc(title)}</text>`);
  o.push(`<text x="0" y="${-gap * 1.2}" font-size="${font * 0.9}" fill="#555">${fmt(L)} × ${fmt(Wd)} × ${fmt(p.thickness)} mm${drill ? ` · ${esc(drill.face)}` : ''}</text>`);
  // Contour.
  const pts = partOutline(p);
  o.push(`<polygon points="${pts.map(([x, y]) => `${x},${Y(y)}`).join(' ')}" fill="#f1dfc6" stroke="#5a3d22" stroke-width="${stroke * 2}" stroke-linejoin="round"/>`);
  if (p.outline) o.push(`<rect x="0" y="0" width="${L}" height="${Wd}" fill="none" stroke="#aaa" stroke-width="${stroke}" stroke-dasharray="${stroke * 6} ${stroke * 4}"/>`);
  // Trous.
  for (const h of holes) {
    o.push(`<circle cx="${h.x}" cy="${Y(h.y)}" r="${Math.max(h.d / 2, stroke * 2)}" fill="${h.depth === 0 ? HOLE_COLOR[h.kind] : '#fff'}" stroke="${HOLE_COLOR[h.kind]}" stroke-width="${stroke * 1.4}"/>`);
  }
  const dimH = (x0: number, x1: number, y: number, label: string) =>
    `<g stroke="#333" stroke-width="${stroke}"><line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}"/><line x1="${x0}" y1="${y - font * 0.35}" x2="${x0}" y2="${y + font * 0.35}"/><line x1="${x1}" y1="${y - font * 0.35}" x2="${x1}" y2="${y + font * 0.35}"/></g><text x="${(x0 + x1) / 2}" y="${y - font * 0.3}" font-size="${font}" text-anchor="middle" fill="#111">${label}</text>`;
  const dimV = (y0: number, y1: number, x: number, label: string) =>
    `<g stroke="#333" stroke-width="${stroke}"><line x1="${x}" y1="${Y(y0)}" x2="${x}" y2="${Y(y1)}"/><line x1="${x - font * 0.35}" y1="${Y(y0)}" x2="${x + font * 0.35}" y2="${Y(y0)}"/><line x1="${x - font * 0.35}" y1="${Y(y1)}" x2="${x + font * 0.35}" y2="${Y(y1)}"/></g><text x="${x + font * 0.4}" y="${Y((y0 + y1) / 2)}" font-size="${font}" fill="#111" transform="rotate(-90 ${x + font * 0.4} ${Y((y0 + y1) / 2)})" text-anchor="middle" dy="${font * 0.9}">${label}</text>`;
  o.push(dimH(0, L, -gap * 0.4, fmt(L)));
  o.push(dimV(0, Wd, -gap * 1.4, fmt(Wd)));
  // Cotes des rangées de trous (y), depuis le bas, à droite de la pièce.
  rowsY.forEach((y, i) => o.push(dimV(0, y, L + gap * (i + 1), fmt(y))));
  // Cotes cumulées en x des trous hors taquets, sous la pièce.
  if (colsX.length) {
    const yLine = Wd + gap * 1.2;
    o.push(`<line x1="0" y1="${yLine}" x2="${L}" y2="${yLine}" stroke="#333" stroke-width="${stroke}"/>`);
    for (const x of colsX) {
      o.push(`<line x1="${x}" y1="${yLine - font * 0.4}" x2="${x}" y2="${yLine + font * 0.4}" stroke="#333" stroke-width="${stroke}"/>`);
      o.push(`<text x="${x}" y="${yLine + font * 1.3}" font-size="${font * 0.8}" text-anchor="middle" fill="#111" transform="rotate(-45 ${x} ${yLine + font * 1.3})">${fmt(x)}</text>`);
    }
  }
  // Légende.
  if (holes.length) {
    const kinds = [...new Set(holes.map((h) => h.kind))];
    let ly = Wd + below + gap * 0.6;
    const lx = 0;
    for (const k of kinds) {
      const list = holes.filter((h) => h.kind === k);
      let text = `${HOLE_LABEL[k]} : ${list.length}`;
      if (k === 'taquet') {
        const xs = distinct(list.map((h) => h.x));
        text += ` (de ${fmt(xs[0])} à ${fmt(xs[xs.length - 1])}, tous les 32)`;
      }
      if (k === 'assemblage' && list[0]) text += ` (Ø${fmt(list[0].d)}${list[0].depth ? ` × ${fmt(list[0].depth)}` : ' traversant'})`;
      if (list.some((h) => h.depth === 0) && k === 'taquet') text += ', traversants';
      o.push(`<circle cx="${lx + font * 0.4}" cy="${ly - font * 0.35}" r="${font * 0.35}" fill="none" stroke="${HOLE_COLOR[k]}" stroke-width="${stroke * 2}"/>`);
      o.push(`<text x="${lx + font * 1.1}" y="${ly}" font-size="${font * 0.85}" fill="#111">${esc(text)}</text>`);
      ly += gap * 1.05;
    }
  }
  o.push('</svg>');
  return o.join('\n');
}

// ---------------------------------------------------------------- DXF

class Dxf {
  private e: string[] = [];
  private pair(code: number, value: string | number) {
    this.e.push(String(code), typeof value === 'number' ? (Math.round(value * 1000) / 1000).toString() : value);
  }
  line(a: Pt, b: Pt, layer: string) {
    this.pair(0, 'LINE');
    this.pair(8, layer);
    this.pair(10, a[0]);
    this.pair(20, a[1]);
    this.pair(30, 0);
    this.pair(11, b[0]);
    this.pair(21, b[1]);
    this.pair(31, 0);
  }
  poly(pts: Pt[], layer: string) {
    pts.forEach((p, i) => this.line(p, pts[(i + 1) % pts.length], layer));
  }
  circle(c: Pt, r: number, layer: string) {
    this.pair(0, 'CIRCLE');
    this.pair(8, layer);
    this.pair(10, c[0]);
    this.pair(20, c[1]);
    this.pair(30, 0);
    this.pair(40, r);
  }
  text(at: Pt, h: number, s: string, layer = 'TEXTE') {
    this.pair(0, 'TEXT');
    this.pair(8, layer);
    this.pair(10, at[0]);
    this.pair(20, at[1]);
    this.pair(30, 0);
    this.pair(40, h);
    // DXF R12 : texte en ASCII (les accents sont retirés pour les vieux lecteurs).
    this.pair(1, s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?'));
  }
  toString() {
    const layers = ['CONTOUR', 'PERCAGE', 'TEXTE', 'PANNEAU'];
    const colors: Record<string, number> = { CONTOUR: 7, PERCAGE: 1, TEXTE: 3, PANNEAU: 8 };
    const head = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC'];
    const tables = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(layers.length)];
    for (const l of layers) tables.push('0', 'LAYER', '2', l, '70', '0', '62', String(colors[l]), '6', 'CONTINUOUS');
    tables.push('0', 'ENDTAB', '0', 'ENDSEC');
    return [...head, ...tables, '0', 'SECTION', '2', 'ENTITIES', ...this.e, '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');
  }
}

/** Place une pièce (et ses trous) à (ox, oy), éventuellement tournée d'un quart de tour. */
function drawPiece(dx: Dxf, p: Part, holes: Hole[], ox: number, oy: number, rotated = false, label = true) {
  const tr = ([x, y]: Pt): Pt => (rotated ? [ox + y, oy + x] : [ox + x, oy + y]);
  dx.poly(partOutline(p).map(tr), 'CONTOUR');
  for (const h of holes) dx.circle(tr([h.x, h.y]), h.d / 2, 'PERCAGE');
  if (label) {
    const w = rotated ? p.width : p.length;
    const hgt = rotated ? p.length : p.width;
    const th = Math.max(6, Math.min(25, Math.min(w, hgt) * 0.12));
    dx.text([ox + Math.min(20, w * 0.05), oy + hgt / 2 - th / 2], th, `${p.id} ${p.name}`);
  }
}

/**
 * Toutes les pièces à plat, chacune une fois par exemplaire, rangées en lignes.
 * Les trous sont ceux du premier exemplaire percé de la pièce.
 */
export function partsDxf(parts: Part[], drillings: PieceDrilling[] = []): string {
  const dx = new Dxf();
  const spacing = 30;
  const rowMax = 3000;
  let x = 0;
  let y = 0;
  let rowH = 0;
  for (const p of parts) {
    const pieces = drillings.filter((d) => d.partId === p.id);
    for (let i = 0; i < p.quantity; i++) {
      if (x > 0 && x + p.length > rowMax) {
        x = 0;
        y += rowH + spacing;
        rowH = 0;
      }
      drawPiece(dx, p, (pieces[i] ?? pieces[0])?.holes ?? [], x, y);
      x += p.length + spacing;
      rowH = Math.max(rowH, p.width);
    }
  }
  return dx.toString();
}

/** Un panneau calepiné : son contour, et chaque pièce à sa place (prêt pour la CNC). */
export function sheetDxf(sheet: NestedSheet, parts: Part[], drillings: PieceDrilling[] = []): string {
  const dx = new Dxf();
  dx.poly(
    [
      [0, 0],
      [sheet.length, 0],
      [sheet.length, sheet.width],
      [0, sheet.width],
    ],
    'PANNEAU',
  );
  const used = new Map<string, number>();
  for (const pl of sheet.placements) {
    const p = parts.find((x) => x.id === pl.partId);
    if (!p) continue;
    const k = used.get(p.id) ?? 0;
    used.set(p.id, k + 1);
    const pieces = drillings.filter((d) => d.partId === p.id);
    drawPiece(dx, p, (pieces[k] ?? pieces[0])?.holes ?? [], pl.x, pl.y, pl.rotated);
  }
  return dx.toString();
}

/** Un panneau calepiné en SVG (découpe laser, ou simple impression à l'échelle). */
export function sheetSvg(sheet: NestedSheet, parts: Part[], drillings: PieceDrilling[] = []): string {
  const L = sheet.length;
  const Wd = sheet.width;
  const s = Math.max(L, Wd);
  const stroke = s * 0.0008;
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} ${Wd}" width="${L}mm" height="${Wd}mm" font-family="Helvetica, Arial, sans-serif">`];
  o.push(`<rect x="0" y="0" width="${L}" height="${Wd}" fill="none" stroke="#999" stroke-width="${stroke}"/>`);
  const used = new Map<string, number>();
  for (const pl of sheet.placements) {
    const p = parts.find((x) => x.id === pl.partId);
    if (!p) continue;
    const k = used.get(p.id) ?? 0;
    used.set(p.id, k + 1);
    const pieces = drillings.filter((d) => d.partId === p.id);
    const tr = ([x, y]: Pt): Pt => (pl.rotated ? [pl.x + y, Wd - (pl.y + x)] : [pl.x + x, Wd - (pl.y + y)]);
    o.push(`<polygon points="${partOutline(p).map((q) => tr(q).join(',')).join(' ')}" fill="none" stroke="#000" stroke-width="${stroke * 1.5}"/>`);
    for (const h of (pieces[k] ?? pieces[0])?.holes ?? []) {
      const [cx, cy] = tr([h.x, h.y]);
      o.push(`<circle cx="${cx}" cy="${cy}" r="${h.d / 2}" fill="none" stroke="#d00" stroke-width="${stroke}"/>`);
    }
    const th = Math.max(8, Math.min(30, Math.min(pl.dx, pl.dy) * 0.12));
    o.push(`<text x="${pl.x + Math.min(20, pl.dx * 0.05)}" y="${Wd - pl.y - pl.dy / 2 + th / 2}" font-size="${th}" fill="#0a0">${esc(`${p.id} ${p.name}`)}</text>`);
  }
  o.push('</svg>');
  return o.join('\n');
}

/** Vue de face simplifiée du meuble (SVG autonome), pour la feuille de route PDF. */
export function elevationSvg(rects: { x: number; y: number; w: number; h: number; role: string; poly?: [number, number][] }[], width: number, height: number): string {
  const pad = Math.max(width, height) * 0.04;
  const stroke = Math.max(width, height) * 0.002;
  const Y = (y: number) => height - y;
  const fill: Record<string, string> = { door: '#ecd3ae', drawer: '#ecd3ae', handle: '#5b5148', back: '#b98a5e', shelf: '#e6c79f', divider: '#c99a68', plinth: '#a8794e' };
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}">`, `<rect x="${-pad}" y="${-pad}" width="${width + 2 * pad}" height="${height + 2 * pad}" fill="#fff"/>`];
  for (const r of rects) {
    const f = fill[r.role] ?? '#d9b48a';
    if (r.poly) o.push(`<polygon points="${r.poly.map(([x, y]) => `${x},${Y(y)}`).join(' ')}" fill="${f}" stroke="#6b4a2b" stroke-width="${stroke}"/>`);
    else o.push(`<rect x="${r.x}" y="${Y(r.y + r.h)}" width="${r.w}" height="${r.h}" fill="${f}" stroke="#6b4a2b" stroke-width="${stroke}"/>`);
  }
  o.push('</svg>');
  return o.join('\n');
}

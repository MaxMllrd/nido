import type { Mm } from './types';

/** Point 2D [x, y] en millimètres. */
export type Pt = [number, number];

/** Nombre de segments utilisés pour approcher un quart de cercle. Assez fin pour l'œil et la 3D, léger à calculer. */
const ARC_SEGMENTS = 10;

/**
 * Formes du meuble : tout ce qui sort du « tout carré ».
 * Les valeurs par défaut donnent le meuble droit classique.
 */
export interface CabinetShape {
  /** Profil des côtés vus de profil. */
  sideProfile: 'straight' | 'slanted' | 'rounded';
  /** Côtés inclinés : profondeur en haut du meuble (la profondeur en bas reste celle du meuble). */
  topDepth: Mm;
  /** Côtés arrondis : rayon du coin avant haut. */
  sideRadius: Mm;
  /** Bord avant des étagères vu de dessus. */
  shelfFront: 'straight' | 'rounded' | 'bow';
  /** Rayon des coins avant des étagères. */
  shelfRadius: Mm;
  /** Flèche du galbe (de combien le milieu avance). */
  shelfBow: Mm;
  /** Forme du socle quand il y a une hauteur de socle. */
  base: 'plinth' | 'arch' | 'feet';
  /** Largeur des pieds pour les socles découpés. */
  footWidth: Mm;
  /** Arrondi des arêtes visibles à la défonceuse (0 = arêtes vives). */
  edgeRound: Mm;
  /** Coins avant du dessus arrondis, vus de dessus (dessus qui couvre les côtés). 0 = coins vifs. */
  topRadius?: Mm;
}

export const defaultShape = (): CabinetShape => ({
  sideProfile: 'straight',
  topDepth: 200,
  sideRadius: 120,
  shelfFront: 'straight',
  shelfRadius: 40,
  shelfBow: 30,
  base: 'plinth',
  footWidth: 60,
  edgeRound: 0,
});

export function isShaped(s: CabinetShape): boolean {
  return s.sideProfile !== 'straight' || s.shelfFront !== 'straight' || s.base !== 'plinth' || s.edgeRound > 0 || (s.topRadius ?? 0) > 0;
}

/** Points d'un arc de cercle (angles en radians, sens direct), extrémités comprises. */
export function arc(cx: number, cy: number, r: number, a0: number, a1: number, segments = ARC_SEGMENTS): Pt[] {
  const n = Math.max(2, Math.ceil((segments * Math.abs(a1 - a0)) / (Math.PI / 2)));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/**
 * Arc qui passe par les deux extrémités (x0, y) et (x1, y) et dont le milieu est décalé de `sag`
 * (positif = vers les y croissants). Sert aux galbes et aux découpes en arc.
 */
export function sagArc(x0: number, x1: number, y: number, sag: number, segments = 16): Pt[] {
  const half = Math.abs(x1 - x0) / 2;
  if (Math.abs(sag) < 0.01 || half < 0.01) return [
    [x0, y],
    [x1, y],
  ];
  const s = Math.abs(sag);
  const r = (half * half + s * s) / (2 * s);
  const cx = (x0 + x1) / 2;
  const dir = Math.sign(sag);
  const cy = y - dir * (r - s);
  const pts: Pt[] = [];
  for (let i = 0; i <= segments; i++) {
    const x = x0 + ((x1 - x0) * i) / segments;
    const dx = x - cx;
    pts.push([x, cy + dir * Math.sqrt(Math.max(0, r * r - dx * dx))]);
  }
  pts[0] = [x0, y];
  pts[segments] = [x1, y];
  return pts;
}

/** Boîte englobante d'un contour. */
export function bounds(pts: Pt[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

/** Surface d'un polygone (valeur absolue), pour estimer la matière enlevée. */
export function area(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/** Retire les points consécutifs quasi identiques. */
export function clean(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > 0.05 || Math.abs(last[1] - p[1]) > 0.05) out.push([round2(p[0]), round2(p[1])]);
  }
  if (out.length > 2) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) <= 0.05 && Math.abs(a[1] - b[1]) <= 0.05) out.pop();
  }
  return out;
}

function round2(v: number) {
  return Math.round(v * 100) / 100;
}

/** Rectangle aux coins avant arrondis (vue de dessus d'une étagère : x = longueur, y = profondeur, avant en y = 0). */
export function roundedFrontRect(L: number, D: number, r: number): Pt[] {
  const rr = Math.max(0, Math.min(r, L / 2, D));
  if (rr < 0.5) return rect(L, D);
  return clean([
    ...arc(rr, rr, rr, Math.PI, 1.5 * Math.PI),
    ...arc(L - rr, rr, rr, 1.5 * Math.PI, 2 * Math.PI),
    [L, D],
    [0, D],
  ]);
}

/** Étagère galbée : le bord avant avance de `bow` au milieu. Avant en y = 0, arrière en y = D + bow. */
export function bowFront(L: number, D: number, bow: number): Pt[] {
  const front = sagArc(0, L, bow, -bow);
  return clean([...front, [L, D + bow], [0, D + bow]]);
}

export function rect(w: number, h: number): Pt[] {
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
}

/** Quels coins arrondir sur une façade : tous, ou seulement ceux du haut. */
export type CornerSet = 'all' | 'top';

/**
 * Rectangle aux coins arrondis (comme l'outil « arrondir les angles » d'un logiciel de dessin).
 * Coins listés dans le sens direct à partir du bas gauche ; un rayon trop grand est limité à la moitié du petit côté.
 */
export function roundedRect(x0: number, x1: number, y0: number, y1: number, r: number, corners: CornerSet = 'all'): Pt[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  if (rr < 0.5) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const low = corners === 'all';
  return clean([
    ...(low ? arc(x0 + rr, y0 + rr, rr, Math.PI, 1.5 * Math.PI) : [[x0, y0] as Pt]),
    ...(low ? arc(x1 - rr, y0 + rr, rr, 1.5 * Math.PI, 2 * Math.PI) : [[x1, y0] as Pt]),
    ...arc(x1 - rr, y1 - rr, rr, 0, 0.5 * Math.PI),
    ...arc(x0 + rr, y1 - rr, rr, 0.5 * Math.PI, Math.PI),
  ]);
}

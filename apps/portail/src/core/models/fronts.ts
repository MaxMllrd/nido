import { roundedRect, type CornerSet } from '../shapes';
import type { ElevationRect, HardwareLine, Mm, SheetMaterial, Solid, Warning } from '../types';
import { round1 } from '../niche';

/**
 * Portes et tiroirs d'un caisson, colonne par colonne.
 * Le caisson calcule ses cotes, puis ce module place les façades, dimensionne les tiroirs
 * (coulisses à billes) et ajoute la quincaillerie. Les pièces mobiles portent un `move`
 * pour que l'aperçu 3D puisse les ouvrir.
 */

export interface ColumnFront {
  /** open : rien ; doors : porte(s) sur toute la hauteur ; drawers : tiroirs sur toute la hauteur ; mixed : tiroirs en bas, porte au-dessus. */
  kind: 'open' | 'doors' | 'drawers' | 'mixed';
  drawers: number;
  /** Hauteur d'une façade de tiroir quand il y a une porte au-dessus. */
  drawerHeight: Mm;
  /**
   * Hauteurs des façades de tiroir, de bas en haut (mode complet). Tiroirs seuls : proportions
   * (ex. 3, 2, 2, 1 pour des tiroirs de plus en plus bas vers le haut). Avec une porte : hauteurs en mm.
   */
  heights?: Mm[];
  /**
   * Côté des charnières pour une porte seule (une colonne large reçoit deux portes).
   * auto : charnières côté extérieur du meuble, pour que les poignées se retrouvent vers le centre
   * (deux colonnes de portes s'ouvrent comme une armoire).
   */
  hinge: 'left' | 'right' | 'auto';
}

export interface FrontsParams {
  /** overlay : façades en applique devant le caisson ; inset : façades encastrées dans le caisson. */
  mount: 'overlay' | 'inset';
  /** Une entrée par colonne, de gauche à droite. Une colonne sans entrée reste ouverte. */
  columns: ColumnFront[];
  /** Arrondi des coins des portes et façades de tiroir (0 = coins vifs). */
  radius?: Mm;
  /** Coins arrondis : tous, ou seulement ceux du haut. */
  radiusCorners?: CornerSet;
}

export const defaultColumnFront = (): ColumnFront => ({ kind: 'open', drawers: 3, drawerHeight: 180, hinge: 'auto' });

/**
 * Côté des charnières d'une porte seule dans la colonne c (colonnes 0..last).
 * En auto : moitié gauche du meuble charnières à gauche, moitié droite à droite, les poignées
 * vont donc vers le centre ; la colonne du milieu (nombre impair) s'ouvre vers la gauche.
 */
export function hingeSide(h: ColumnFront['hinge'], c: number, last: number): 'left' | 'right' {
  if (h === 'left' || h === 'right') return h;
  return 2 * c > last ? 'right' : 'left';
}

/** Jeu entre deux façades (et avec le bord du caisson pour les façades encastrées). */
export const FRONT_GAP: Record<FrontsParams['mount'], Mm> = { overlay: 3, inset: 2 };
/** Au-delà de cette largeur, une ouverture reçoit deux portes. */
export const MAX_SINGLE_DOOR: Mm = 600;
/** Jeu de chaque côté d'un tiroir pour des coulisses à billes. */
export const SLIDE_CLEARANCE: Mm = 12.7;
/** Longueurs de coulisses vendues. */
export const SLIDE_LENGTHS: Mm[] = [250, 300, 350, 400, 450, 500, 550, 600];
/** Axe des cuvettes de charnière depuis le chant de la porte. */
export const HINGE_CUP_AXIS: Mm = 22.5;
/** Cuvettes à cette distance du haut et du bas de la porte. */
export const HINGE_EDGE: Mm = 100;

export type HingeType = 'full' | 'half' | 'inset';

export interface DoorItem {
  kind: 'door';
  col: number;
  x0: Mm;
  x1: Mm;
  y0: Mm;
  y1: Mm;
  hinge: 'left' | 'right';
  hingeType: HingeType;
  hinges: number;
  /** Sous-pente : haut de la porte à gauche et à droite (la porte est un trapèze). */
  topLeft?: Mm;
  topRight?: Mm;
}

export interface DrawerItem {
  kind: 'drawer';
  col: number;
  x0: Mm;
  x1: Mm;
  y0: Mm;
  y1: Mm;
  /** Caisson du tiroir : x de gauche, bas (dessous du fond), hauteur totale, avant (z) et longueur. */
  box: { x0: Mm; width: Mm; yb: Mm; height: Mm; z0: Mm; depth: Mm };
  /** Hauteur de l'axe de la coulisse, depuis le dessus du panneau bas. */
  slideAxis: Mm;
}

export type FrontItem = DoorItem | DrawerItem;

export interface FrontsPlan {
  items: FrontItem[];
  /** Par colonne : les étagères qui commencent sous cette hauteur (absolue) sont retirées (place des tiroirs). */
  shelfFreeBelow: Mm[];
  /** Épaisseur des façades encastrées (0 en applique) : les étagères doivent reculer d'autant. */
  insetDepth: Mm;
  slideLength: Mm;
  mount: FrontsParams['mount'];
  warnings: Warning[];
}

export interface FrontsInput {
  fronts?: FrontsParams;
  W: Mm;
  H: Mm;
  t: Mm;
  /** Épaisseur des façades. */
  tf: Mm;
  /** Bas du panneau bas (hauteur du socle). */
  bottomY: Mm;
  y0: Mm;
  Hi: Mm;
  /** Colonnes : bord gauche intérieur et largeur. */
  cols: { x: Mm; w: Mm }[];
  /** Profondeur utile, de la façade du caisson au fond. */
  interiorDepth: Mm;
  /** Les côtés sont-ils droits (pas inclinés ni arrondis) ? */
  straightSides: boolean;
  /** Sous-pente : hauteur du dessus (extérieur) et de son dessous à chaque x. Absent = dessus horizontal. */
  topAt?: (x: Mm) => Mm;
  ceilAt?: (x: Mm) => Mm;
}


export function planFronts(i: FrontsInput): FrontsPlan {
  const empty: FrontsPlan = { items: [], shelfFreeBelow: [], insetDepth: 0, slideLength: 0, mount: i.fronts?.mount ?? 'overlay', warnings: [] };
  const f = i.fronts;
  if (!f || !f.columns.some((c) => c && c.kind !== 'open')) return empty;
  if (!i.straightSides) {
    return { ...empty, warnings: [{ level: 'info', message: 'Les portes et tiroirs demandent des côtés droits : ils sont ignorés avec des côtés inclinés ou arrondis.' }] };
  }
  const warnings: Warning[] = [];
  const g = FRONT_GAP[f.mount];
  const inset = f.mount === 'inset';
  const items: FrontItem[] = [];
  const shelfFreeBelow: Mm[] = [];

  // Coulisses : la plus longue qui tient dans la profondeur (derrière la façade si elle est encastrée).
  const room = i.interiorDepth - (inset ? i.tf : 0) - 5;
  const slideLength = [...SLIDE_LENGTHS].reverse().find((l) => l <= room) ?? 0;

  const n = i.cols.length - 1;
  for (let c = 0; c <= n; c++) {
    const cf = f.columns[c];
    shelfFreeBelow[c] = -Infinity;
    if (!cf || cf.kind === 'open') continue;
    const cl = i.cols[c].x;
    const colW = i.cols[c].w;
    const cr = cl + colW;
    // Ouverture couverte par les façades de la colonne.
    const x0 = inset ? cl + g : c === 0 ? g / 2 : cl - i.t / 2 + g / 2;
    const x1 = inset ? cr - g : c === n ? i.W - g / 2 : cr + i.t / 2 - g / 2;
    const yB = inset ? i.y0 + g : i.bottomY + g / 2;
    // Haut de l'ouverture à chaque x : horizontal, ou en pente sous un dessus incliné.
    const topOf = (x: Mm): Mm => (inset ? (i.ceilAt ? i.ceilAt(x) : i.y0 + i.Hi) - g : (i.topAt ? i.topAt(x) : i.H) - g / 2);
    const sloped = !!(i.topAt && i.ceilAt);
    // Tiroirs : sous le point le plus bas de l'ouverture.
    const yT = Math.min(topOf(x0), topOf(x1));
    const label = n > 0 ? `colonne ${c + 1}` : 'le meuble';

    let kind = cf.kind;
    let k = Math.max(1, Math.min(8, Math.round(cf.drawers || 1)));
    const wantsDrawers = kind === 'drawers' || kind === 'mixed';
    if (wantsDrawers && (!slideLength || colW < 150)) {
      warnings.push({ level: 'warning', message: `Pas de tiroir possible dans ${label} : ${!slideLength ? `il faut au moins ${SLIDE_LENGTHS[0] + 5} mm de profondeur utile` : 'la colonne est trop étroite'}. Une porte est posée à la place.` });
      kind = 'doors';
    }

    let doorFrom = yB;
    if (kind === 'drawers' || kind === 'mixed') {
      // Hauteurs des façades, de bas en haut.
      const custom = cf.heights && cf.heights.length >= k && cf.heights.slice(0, k).every((h) => h > 0) ? cf.heights.slice(0, k) : null;
      /** Tiroirs sur toute la hauteur : hauteurs choisies prises comme proportions, sinon égales. */
      const fill = (count: number): Mm[] => {
        const r = yT - yB - (count - 1) * g;
        const base = custom && custom.length >= count ? custom.slice(0, count) : Array(count).fill(1);
        const sum = base.reduce((a, x) => a + x, 0);
        return base.map((x) => (r * x) / sum);
      };
      let hs: Mm[];
      if (kind === 'drawers') {
        hs = fill(k);
      } else {
        hs = custom ? custom.map((h) => Math.max(80, h)) : Array(k).fill(Math.max(80, cf.drawerHeight || 180));
        // Il faut garder au moins 200 mm pour la porte.
        const fits = (m: number) => hs.slice(0, m).reduce((a, h) => a + h + g, 0) <= yT - yB - 200;
        let maxK = k;
        while (maxK > 0 && !fits(maxK)) maxK--;
        if (maxK < 1) {
          warnings.push({ level: 'warning', message: `Plus assez de hauteur pour une porte au-dessus des tiroirs dans ${label} : la colonne n'a que des tiroirs.` });
          kind = 'drawers';
          hs = fill(k);
        } else if (k > maxK) {
          warnings.push({ level: 'info', message: `Ces ${k} tiroirs ne laissent pas de place pour la porte dans ${label} : ${maxK} tiroir${maxK > 1 ? 's' : ''}.` });
          k = maxK;
          hs = hs.slice(0, k);
        }
      }
      const tooLow = Math.min(...hs);
      if (tooLow < 80) {
        warnings.push({ level: 'warning', message: `Façade de tiroir de ${round1(tooLow)} mm dans ${label} : c'est trop bas, mets moins de tiroirs.` });
      }
      const boxW = Math.floor((colW - 2 * SLIDE_CLEARANCE) * 2) / 2;
      const interiorTop = i.ceilAt ? Math.min(i.ceilAt(cl), i.ceilAt(cr)) : i.y0 + i.Hi;
      let lowBox = false;
      let fy = yB;
      for (let j = 0; j < k; j++) {
        const fy0 = fy;
        const fy1 = fy0 + hs[j];
        fy = fy1 + g;
        // Place intérieure du tiroir : de son bas (ou du panneau bas) jusqu'au tiroir suivant.
        const iy0 = Math.max(fy0, i.y0);
        const iy1 = Math.min(fy1 + g, interiorTop);
        const yb = iy0 + 10;
        const height = Math.floor((iy1 - iy0 - 10 - 25) / 5) * 5;
        if (height < 50) lowBox = true;
        items.push({
          kind: 'drawer',
          col: c,
          x0: round1(x0),
          x1: round1(x1),
          y0: round1(fy0),
          y1: round1(fy1),
          box: { x0: round1(cl + SLIDE_CLEARANCE), width: boxW, yb: round1(yb), height: Math.max(50, height), z0: inset ? i.tf : 0, depth: slideLength },
          slideAxis: round1(yb + Math.max(50, height) / 2 - i.y0),
        });
      }
      if (lowBox) warnings.push({ level: 'warning', message: `Tiroirs très bas dans ${label} : leur caisson fait moins de 50 mm de haut.` });
      if (kind === 'drawers') {
        shelfFreeBelow[c] = Infinity;
      } else {
        doorFrom = fy;
        shelfFreeBelow[c] = doorFrom + 20;
      }
    }

    if (kind === 'doors' || kind === 'mixed') {
      const h = (sloped ? Math.max(topOf(x0), topOf(x1)) : yT) - doorFrom;
      const hinges = h <= 900 ? 2 : h <= 1600 ? 3 : h <= 2000 ? 4 : 5;
      if (h > 2200) warnings.push({ level: 'warning', message: `Porte de ${round1(h)} mm de haut dans ${label} : au-delà de 2,2 m elle risque de vriller, coupe-la en deux portes superposées (ajoute un tiroir ou une étagère fixe).` });
      const outerHinge = (side: 'left' | 'right'): HingeType => (inset ? 'inset' : (side === 'left' ? c === 0 : c === n) ? 'full' : 'half');
      const door = (dx0: Mm, dx1: Mm, side: 'left' | 'right'): DoorItem => ({
        kind: 'door',
        col: c,
        x0: round1(dx0),
        x1: round1(dx1),
        y0: round1(doorFrom),
        y1: round1(sloped ? Math.min(topOf(dx0), topOf(dx1)) : yT),
        hinge: side,
        hingeType: outerHinge(side),
        hinges,
        ...(sloped ? { topLeft: round1(topOf(dx0)), topRight: round1(topOf(dx1)) } : {}),
      });
      if (sloped && Math.min(topOf(x0), topOf(x1)) - doorFrom < 150) {
        warnings.push({ level: 'warning', message: `Sous la pente, la porte de ${label} devient trop basse d'un côté : laisse cette colonne ouverte ou mets moins de tiroirs.` });
      }
      if (x1 - x0 > MAX_SINGLE_DOOR) {
        const mid = (x0 + x1) / 2;
        items.push(door(x0, mid - g / 2, 'left'), door(mid + g / 2, x1, 'right'));
      } else {
        items.push(door(x0, x1, hingeSide(cf.hinge, c, n)));
      }
    }
  }
  return { items, shelfFreeBelow, insetDepth: inset ? i.tf : 0, slideLength, mount: f.mount, warnings };
}

type AddPart = (
  name: string,
  length: Mm,
  width: Mm,
  quantity: number,
  mat: SheetMaterial,
  edges: readonly ('front' | 'back' | 'left' | 'right')[],
  notes?: string,
  outline?: [number, number][],
) => string | undefined;

/**
 * Ajoute les pièces, volumes 3D, vues 2D et la quincaillerie des façades et des tiroirs.
 * Les pièces identiques sont regroupées (une seule ligne de débit, quantité cumulée).
 */
export function emitFronts(
  plan: FrontsPlan,
  ctx: { add: AddPart; front: SheetMaterial; box: SheetMaterial; bottom: SheetMaterial; edgeBand: boolean; tf: Mm; radius?: Mm; corners?: CornerSet },
  out: { solids: Solid[]; elevation: ElevationRect[]; section: ElevationRect[]; hardware: HardwareLine[] },
): void {
  if (!plan.items.length) return;
  const { tf } = ctx;
  const rad = Math.max(0, ctx.radius ?? 0);
  const cornerNote = `coins ${ctx.corners === 'top' ? 'du haut ' : ''}arrondis R${round1(rad)} (gabarit et défonceuse à copier, ou ponceuse à bande), chant souple`;
  const allEdges = ctx.edgeBand ? (['front', 'back', 'left', 'right'] as const) : ([] as const);
  // Regroupe les pièces de même nom et mêmes cotes.
  type Pts = [number, number][];
  const pending = new Map<string, { name: string; l: Mm; w: Mm; q: number; mat: SheetMaterial; edges: readonly ('front' | 'back' | 'left' | 'right')[]; notes?: string; outline?: Pts; refs: Solid[] }>();
  const part = (name: string, l: Mm, w: Mm, q: number, mat: SheetMaterial, edges: readonly ('front' | 'back' | 'left' | 'right')[], notes: string | undefined, solids: Solid[], outline?: Pts) => {
    const key = `${name}|${round1(l)}|${round1(w)}|${mat.id}|${outline ? JSON.stringify(outline) : ''}`;
    const cur = pending.get(key);
    if (cur) {
      cur.q += q;
      cur.refs.push(...solids);
    } else pending.set(key, { name, l, w, q, mat, edges, notes, outline, refs: [...solids] });
  };
  const rect = (x0: Mm, x1: Mm, y0: Mm, y1: Mm): [number, number][] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  // Face avant des façades (z depuis la façade du caisson, négatif = devant).
  const outerZ = plan.mount === 'overlay' ? -tf : 0;
  const frontOffset = plan.mount === 'overlay' ? -tf : 0;
  const handleOffset = outerZ - 25;

  const hingeCount: Record<HingeType, number> = { full: 0, half: 0, inset: 0 };
  let handles = 0;
  let drawers = 0;
  const slides = new Map<Mm, number>();
  let bottomScrews = 0;
  let no = 0;

  for (const it of plan.items) {
    const id = `${it.kind}-${++no}`;
    const w = it.x1 - it.x0;
    const h = it.y1 - it.y0;
    if (it.kind === 'door') {
      const move = { id, kind: 'hinge' as const, x: it.hinge === 'left' ? it.x0 : it.x1, dir: it.hinge === 'left' ? (1 as const) : (-1 as const) };
      // Sous la pente, la porte est un trapèze : son haut suit le dessus.
      const tl = it.topLeft ?? it.y1;
      const tr = it.topRight ?? it.y1;
      const trapeze = it.topLeft !== undefined;
      const doorPts: Pts = trapeze
        ? [
            [it.x0, it.y0],
            [it.x1, it.y0],
            [it.x1, tr],
            [it.x0, tl],
          ]
        : rad > 0
          ? roundedRect(it.x0, it.x1, it.y0, it.y1, rad, ctx.corners)
          : rect(it.x0, it.x1, it.y0, it.y1);
      const rounded = !trapeze && rad > 0;
      const face: Solid = { role: 'door', plane: 'front', pts: doorPts, offset: frontOffset, thickness: tf, move };
      // Poignée verticale côté ouverture, à hauteur de main (vers 1 m du sol) quand la porte est haute.
      const hy = Math.min(it.y1 - 120, Math.max(it.y0 + 120, h > 900 ? 1000 : (it.y0 + it.y1) / 2));
      const hx = it.hinge === 'left' ? it.x1 - 40 : it.x0 + 40;
      const handle: Solid = { role: 'handle', plane: 'front', pts: rect(hx - 6, hx + 6, hy - 64, hy + 64), offset: handleOffset, thickness: 25, move };
      out.solids.push(face, handle);
      const longH = Math.max(tl, tr) - it.y0;
      part(
        'Porte',
        trapeze ? longH : h,
        w,
        1,
        ctx.front,
        allEdges,
        `${it.hinges} charnières : cuvettes Ø35 × 12 mm, axe à ${String(HINGE_CUP_AXIS).replace('.', ',')} mm du chant côté charnières, à ${HINGE_EDGE} mm du haut et du bas${trapeze ? ' · haut coupé en pente' : ''}${rounded ? ` · ${cornerNote}` : ''}`,
        [face],
        // Contour dans le repère de la pièce : x le long de la hauteur, y le long de la largeur.
        trapeze || rounded ? doorPts.map(([x, y]) => [round1(y - it.y0), round1(x - it.x0)] as [number, number]) : undefined,
      );
      out.elevation.push(trapeze || rounded ? { x: it.x0, y: it.y0, w, h: longH, role: 'door', hinge: it.hinge, poly: doorPts } : { x: it.x0, y: it.y0, w, h, role: 'door', hinge: it.hinge }, { x: hx - 6, y: hy - 64, w: 12, h: 128, role: 'handle' });
      out.section.push({ x: outerZ, y: it.y0, w: tf, h, role: 'door' });
      hingeCount[it.hingeType] += it.hinges;
      handles++;
    } else {
      drawers++;
      const b = it.box;
      const travel = Math.round(b.depth * 0.85);
      const move = { id, kind: 'slide' as const, travel };
      const dPts = rad > 0 ? roundedRect(it.x0, it.x1, it.y0, it.y1, rad, ctx.corners) : rect(it.x0, it.x1, it.y0, it.y1);
      const face: Solid = { role: 'drawer', plane: 'front', pts: dPts, offset: frontOffset, thickness: tf, move };
      const hy = Math.min(it.y1 - 30, it.y0 + h * 0.62);
      const cx = (it.x0 + it.x1) / 2;
      const handle: Solid = { role: 'handle', plane: 'front', pts: rect(cx - 64, cx + 64, hy - 6, hy + 6), offset: handleOffset, thickness: 25, move };
      const bt = ctx.box.thickness;
      const bb = ctx.bottom.thickness;
      const sideH = b.height - bb;
      const yb = b.yb + bb;
      const sideL: Solid = { role: 'drawer-box', plane: 'side', pts: rect(b.z0, b.z0 + b.depth, yb, yb + sideH), offset: b.x0, thickness: bt, move };
      const sideR: Solid = { ...sideL, offset: b.x0 + b.width - bt };
      const fb: Solid = { role: 'drawer-box', plane: 'front', pts: rect(b.x0 + bt, b.x0 + b.width - bt, yb, yb + sideH), offset: b.z0, thickness: bt, move };
      const bk: Solid = { ...fb, offset: b.z0 + b.depth - bt };
      const bottom: Solid = { role: 'drawer-box', plane: 'plan', pts: rect(b.x0, b.x0 + b.width, b.z0, b.z0 + b.depth), offset: b.yb, thickness: bb, move };
      out.solids.push(face, handle, sideL, sideR, fb, bk, bottom);
      part('Façade de tiroir', w, h, 1, ctx.front, allEdges, `Vissée de l'intérieur sur l'avant du tiroir (4 vis 4×30)${rad > 0 ? ` · ${cornerNote}` : ''}`, [face], rad > 0 ? dPts.map(([x, y]) => [round1(x - it.x0), round1(y - it.y0)] as [number, number]) : undefined);
      part('Côté de tiroir', b.depth, sideH, 2, ctx.box, [], `Coulisse de ${b.depth} mm vissée dessus, alignée en bas et à l'avant`, [sideL, sideR]);
      part('Avant et arrière de tiroir', b.width - 2 * bt, sideH, 2, ctx.box, [], 'Entre les côtés, collé et vissé (2 vis 4×40 par angle)', [fb, bk]);
      part('Fond de tiroir', b.width, b.depth, 1, ctx.bottom, [], 'Vissé sous le tiroir tous les 100 mm', [bottom]);
      out.elevation.push(rad > 0 ? { x: it.x0, y: it.y0, w, h, role: 'drawer', poly: dPts } : { x: it.x0, y: it.y0, w, h, role: 'drawer' }, { x: cx - 64, y: hy - 6, w: 128, h: 12, role: 'handle' });
      out.section.push({ x: outerZ, y: it.y0, w: tf, h, role: 'drawer' });
      handles++;
      slides.set(b.depth, (slides.get(b.depth) ?? 0) + 1);
      bottomScrews += Math.ceil((2 * (b.width + b.depth)) / 100);
    }
  }

  for (const p of pending.values()) {
    const partId = ctx.add(p.name, p.l, p.w, p.q, p.mat, p.edges, p.notes, p.outline);
    for (const s of p.refs) s.partId = partId;
  }

  const hw = out.hardware;
  const hingeLabel: Record<HingeType, string> = {
    full: 'Charnière invisible Ø35 en applique',
    half: 'Charnière invisible Ø35 en demi-applique',
    inset: 'Charnière invisible Ø35 encloisonnée',
  };
  for (const k of ['full', 'half', 'inset'] as HingeType[]) {
    if (hingeCount[k]) hw.push({ catalogItemId: `hw-hinge-${k}`, label: hingeLabel[k], quantity: hingeCount[k], unit: 'pièce', noWaste: true });
  }
  for (const [len, q] of slides) hw.push({ catalogItemId: `hw-slide-${len}`, label: `Coulisses à billes ${len} mm, sortie totale`, quantity: q, unit: 'paire', noWaste: true });
  if (handles) hw.push({ catalogItemId: 'hw-handle', label: 'Poignée de meuble', quantity: handles, unit: 'pièce', noWaste: true });
  const hingesTotal = hingeCount.full + hingeCount.half + hingeCount.inset;
  const small = hingesTotal * 4 + drawers * 12;
  if (small) hw.push({ catalogItemId: 'hw-screw-3.5x16', label: 'Vis 3,5×16 pour charnières et coulisses', quantity: small, unit: 'pièce' });
  if (drawers) {
    hw.push({ catalogItemId: 'hw-screw-4x40', label: 'Vis bois 4×40 (caissons de tiroir)', quantity: drawers * 8, unit: 'pièce' });
    hw.push({ catalogItemId: 'hw-screw-4x30', label: 'Vis bois 4×30 (façades de tiroir)', quantity: drawers * 4, unit: 'pièce' });
    hw.push({ catalogItemId: 'hw-back-screw-3x16', label: 'Vis ou pointes pour fond 3×16', quantity: bottomScrews, unit: 'pièce' });
    hw.push({ catalogItemId: 'cons-wood-glue', label: 'Colle à bois', quantity: 1, unit: 'flacon', noWaste: true });
  }
}

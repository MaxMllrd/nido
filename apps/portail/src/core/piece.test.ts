import { describe, expect, it } from 'vitest';
import { defaultCatalog, defaultMaterials } from './catalog';
import { defaultCabinetParams, generateCabinet, type CabinetParams } from './models/cabinet';
import { defaultColumnFront } from './models/fronts';
import { computeProject, createProject } from './project';

const mats = defaultMaterials;
const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({
  ...defaultCabinetParams('ctp-peuplier', 18, 'ctp-peuplier', 5),
  width: 1200,
  height: 2000,
  depth: 400,
  dividers: 2,
  shelvesPerColumn: 4,
  ...over,
});

describe('sous-pente', () => {
  const slope: CabinetParams['slope'] = { low: 'right', height: 1000 };

  it('deux côtés de hauteurs différentes, un dessus en pente plus long', () => {
    const d = generateCabinet(base({ slope }), mats);
    expect(d.warnings.filter((w) => w.level === 'error')).toEqual([]);
    const left = d.parts.find((p) => p.name === 'Côté gauche')!;
    const right = d.parts.find((p) => p.name === 'Côté droit')!;
    expect(left.length).toBe(2000);
    expect(right.length).toBeCloseTo(1015, 0);
    const top = d.parts.find((p) => p.name === 'Dessus')!;
    expect(top.length).toBeGreaterThan(1164);
    expect(top.notes).toMatch(/pente/);
    expect(d.layout!.slope).toMatchObject({ low: 'right', left: 2000, right: 1000 });
  });

  it('montants et étagères suivent la pente', () => {
    const d = generateCabinet(base({ slope: { low: 'right', height: 800 } }), mats);
    const divs = d.parts.filter((p) => p.name.startsWith('Montant'));
    expect(divs).toHaveLength(2);
    expect(divs[0].length).toBeGreaterThan(divs[1].length);
    const cols = d.layout!.columns;
    // Moins d'étagères là où c'est bas.
    expect(cols[2].shelfY.length).toBeLessThan(cols[0].shelfY.length);
    expect(d.warnings.some((w) => w.message.includes('la pente ne laisse'))).toBe(true);
    // Le fond a un contour en pente.
    expect(d.parts.find((p) => p.name === 'Fond')!.outline).toHaveLength(4);
  });

  it('les portes deviennent des trapèzes sous la pente', () => {
    const d = generateCabinet(base({ slope, fronts: { mount: 'overlay', columns: [0, 1, 2].map(() => ({ ...defaultColumnFront(), kind: 'doors' as const })) } }), mats);
    const doors = d.layout!.fronts.items.filter((x) => x.kind === 'door');
    expect(doors.every((x) => x.kind === 'door' && x.topLeft! > x.topRight!)).toBe(true);
    expect(d.parts.filter((p) => p.name === 'Porte').every((p) => p.outline?.length === 4)).toBe(true);
  });

  it('niche en sous-pente : le meuble suit les deux hauteurs', () => {
    const pr = createProject();
    pr.useNiche = true;
    pr.niche = { ...pr.niche, heightLeft: 2400, heightRight: 1200, followSlope: true };
    const r = computeProject(pr, mats, defaultCatalog);
    expect(r.design.layout!.slope).toMatchObject({ left: 2390, right: 1190 });
    expect(r.guide.steps.some((s) => s.items.some((i) => i.includes('Sous-pente')))).toBe(true);
  });

  it('refusée avec un dessus qui couvre les côtés', () => {
    const d = generateCabinet(base({ slope, construction: 'top-over-sides' }), mats);
    expect(d.warnings.some((w) => w.level === 'error')).toBe(true);
  });
});

describe('plinthe du mur', () => {
  it('encoche à l\'arrière des côtés, et conseil de socle si besoin', () => {
    const d = generateCabinet(base({ wallSkirting: { height: 80, depth: 15 } }), mats);
    const side = d.parts.find((p) => p.name === 'Côté')!;
    expect(side.outline).toBeDefined();
    expect(side.notes).toMatch(/encoche 80 × 15/);
    expect(d.warnings.some((w) => w.message.includes('socle d\'au moins 80'))).toBe(true);
    const ok = generateCabinet(base({ wallSkirting: { height: 80, depth: 15 }, plinthHeight: 100 }), mats);
    expect(ok.warnings.some((w) => w.message.includes('plinthe du mur'))).toBe(false);
  });
});

describe('mansarde vers l’arrière', () => {
  it('coupe les côtés, incline le dessus, raccourcit le fond et les étagères du haut', () => {
    const p: CabinetParams = { ...defaultCabinetParams(), width: 900, height: 2000, depth: 600, dividers: 1, shelvesPerColumn: 5, slope: { low: 'back', height: 1200 } };
    const d = generateCabinet(p, defaultMaterials);
    expect(d.warnings.filter((w) => w.level === 'error')).toEqual([]);
    const side = d.parts.find((x) => x.name === 'Côté')!;
    expect(side.outline).toBeDefined();
    expect(side.notes).toMatch(/pente vers l'arrière/);
    const top = d.parts.find((x) => x.name === 'Dessus')!;
    expect(top.width).toBeGreaterThan(600);
    const back = d.parts.find((x) => x.name === 'Fond')!;
    expect(Math.max(back.length, back.width)).toBeLessThan(1250);
    const shelves = d.parts.filter((x) => x.name.startsWith('Étagère'));
    expect(new Set(shelves.map((x) => x.width)).size).toBeGreaterThan(1);
    expect(d.layout!.slopeBack).toMatchObject({ front: 2000, back: 1200 });
  });
});

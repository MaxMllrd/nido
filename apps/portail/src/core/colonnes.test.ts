import { describe, expect, it } from 'vitest';
import { defaultCatalog, defaultMaterials } from './catalog';
import { columnWidths, defaultCabinetParams, generateCabinet, shelfPositions, type CabinetParams } from './models/cabinet';
import { defaultColumnFront } from './models/fronts';
import { applyStyle, PRESETS, progressiveHeights } from './presets';
import { computeProject, createProject } from './project';

const mats = defaultMaterials;
const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({
  ...defaultCabinetParams('ctp-peuplier', 18, 'ctp-peuplier', 5),
  width: 1000,
  height: 1800,
  depth: 300,
  dividers: 1,
  shelvesPerColumn: 3,
  ...over,
});

describe('colonnes réglées une à une', () => {
  it('une largeur fixée, les autres se partagent le reste', () => {
    expect(columnWidths([{ width: 300 }], 2, 964 - 36)).toEqual({ widths: [300, 314, 314], warning: undefined });
    expect(columnWidths([{ width: 300 }, { width: 300 }], 1, 946).warning).toMatch(/dernière colonne fait 646/);
    expect(columnWidths([{ width: 900 }], 1, 946).error).toBeTruthy();
  });

  it('montants, étagères et vue de face suivent les largeurs choisies', () => {
    const d = generateCabinet(base({ columns: [{ width: 300 }] }), mats);
    const L = d.layout!;
    expect(L.columns.map((c) => c.width)).toEqual([300, 646]);
    expect(L.dividerX).toEqual([318]);
    const shelves = d.parts.filter((p) => p.name.startsWith('Étagère'));
    // Étagères mobiles : 1 mm de jeu de chaque côté.
    expect(shelves.map((p) => [p.name, p.length, p.quantity])).toEqual([
      ['Étagère colonne 1', 298, 3],
      ['Étagère colonne 2', 644, 3],
    ]);
  });

  it('nombre et hauteur des étagères colonne par colonne', () => {
    const d = generateCabinet(base({ columns: [{ shelves: 1, shelfY: [400] }, { shelves: 5 }] }), mats);
    const L = d.layout!;
    expect(L.columns[0].shelfY).toEqual([400]);
    expect(L.columns[1].shelfY).toHaveLength(5);
    expect(d.parts.filter((p) => p.name.startsWith('Étagère')).reduce((a, p) => a + p.quantity, 0)).toBe(6);
    expect(d.elevation.filter((r) => r.role === 'shelf').some((r) => r.y === L.y0 + 400)).toBe(true);
  });

  it('des hauteurs impossibles reviennent à une répartition égale, avec un message', () => {
    const r = shelfPositions({ shelves: 2, shelfY: [100, 105] }, 2, 1000, 18);
    expect(r.ys).toEqual([(1000 - 36) / 3, (1000 - 36) / 3 * 2 + 18]);
    expect(r.warning).toBeTruthy();
  });

  it('le guide donne les hauteurs de chaque colonne quand elles diffèrent', () => {
    const pr = createProject();
    pr.model.params = { ...pr.model.params, shelfType: 'fixed', columns: [{ shelves: 1, shelfY: [500] }, { shelves: 2 }] };
    const r = computeProject(pr, mats, defaultCatalog);
    const step = r.guide.steps.find((s) => s.title === 'Poser les étagères fixes')!;
    expect(step.items[0]).toMatch(/colonne 1 : 500 mm ; colonne 2 :/);
  });
});

describe('tiroirs sur mesure', () => {
  it('hauteurs en proportions pour une colonne de tiroirs', () => {
    const d = generateCabinet(base({ dividers: 0, depth: 450, shelvesPerColumn: 0, fronts: { mount: 'overlay', columns: [{ ...defaultColumnFront(), kind: 'drawers', drawers: 3, heights: [2, 1, 1] }] } }), mats);
    const h = d.layout!.fronts.items.map((x) => x.y1 - x.y0);
    expect(Math.abs(h[0] - 2 * h[1])).toBeLessThan(0.5);
    expect(Math.abs(h[1] - h[2])).toBeLessThan(0.5);
  });

  it('hauteurs en mm sous une porte', () => {
    const d = generateCabinet(base({ dividers: 0, depth: 450, fronts: { mount: 'overlay', columns: [{ ...defaultColumnFront(), kind: 'mixed', drawers: 2, heights: [250, 150] }] } }), mats);
    const items = d.layout!.fronts.items;
    expect(items.filter((x) => x.kind === 'drawer').map((x) => x.y1 - x.y0)).toEqual([250, 150]);
    expect(items.find((x) => x.kind === 'door')!.y0).toBeCloseTo(1.5 + 253 + 153, 1);
  });

  it('hauteurs progressives : les plus hautes en bas', () => {
    expect(progressiveHeights(4)).toEqual([1.75, 1.5, 1.25, 1]);
  });
});

describe('dessus arrondi et modèles', () => {
  it('coins du dessus arrondis quand le dessus couvre les côtés', () => {
    const d = generateCabinet(base({ construction: 'top-over-sides', shape: { ...applyStyle(undefined, 'classic', 300), topRadius: 60 } }), mats);
    const top = d.parts.find((p) => p.name === 'Dessus')!;
    expect(top.outline?.length).toBeGreaterThan(8);
    expect(top.notes).toMatch(/R60/);
  });

  it('chaque modèle du mode simple donne un meuble sans erreur', () => {
    for (const pr of PRESETS) {
      const d = generateCabinet({ ...base(), ...pr.params }, mats);
      expect(d.warnings.filter((w) => w.level === 'error'), pr.id).toEqual([]);
      expect(d.parts.length, pr.id).toBeGreaterThan(2);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { defaultCatalog, defaultMaterials } from './catalog';
import { defaultCabinetParams, generateCabinet, type CabinetParams } from './models/cabinet';
import { TABLE_DEFAULTS } from './models/table';
import { computeProject, createProject } from './project';
import { PRESETS } from './presets';

const mats = defaultMaterials;
const base = (over: Partial<CabinetParams> = {}): CabinetParams => ({ ...defaultCabinetParams(), ...over });
const tableP = (kind: 'table' | 'banc' | 'etabli', over: Partial<CabinetParams> = {}) =>
  base({ kind, width: TABLE_DEFAULTS[kind].width, height: TABLE_DEFAULTS[kind].height, depth: TABLE_DEFAULTS[kind].depth, table: { ...TABLE_DEFAULTS[kind].table }, ...over });

describe('table, banc, établi', () => {
  it('table : plateau, 4 pieds contre-collés, 4 ceintures', () => {
    const d = generateCabinet(tableP('table'), mats);
    expect(d.warnings.filter((w) => w.level === 'error')).toEqual([]);
    const q = (n: string) => d.parts.filter((x) => x.name === n).reduce((a, x) => a + x.quantity, 0);
    expect(q('Plateau')).toBe(1);
    expect(q('Lame de pied')).toBe(12); // 3 lames de 18 par pied
    expect(q('Ceinture longue')).toBe(2);
    expect(q('Ceinture courte')).toBe(2);
    const leg = d.parts.find((x) => x.name === 'Lame de pied')!;
    expect(leg.length).toBe(750 - 18);
    expect(d.table!.kneeRoom).toBeGreaterThan(620);
  });

  it("établi : plateau en deux épaisseurs, tablette basse, pas d'alerte de flèche", () => {
    const d = generateCabinet(tableP('etabli'), mats);
    expect(d.parts.find((x) => x.name.startsWith('Plateau'))!.quantity).toBe(2);
    expect(d.parts.some((x) => x.name === 'Tablette basse')).toBe(true);
    expect(d.table!.topThickness).toBe(36);
    expect(d.warnings.some((w) => /fléchir/.test(w.message))).toBe(false);
  });

  it('banc : deux pieds pleins découpés, une traverse', () => {
    const d = generateCabinet(tableP('banc'), mats);
    const pied = d.parts.find((x) => x.name === 'Pied')!;
    expect(pied.quantity).toBe(2);
    expect(pied.outline!.length).toBeGreaterThan(4);
    expect(d.parts.some((x) => x.name === 'Traverse')).toBe(true);
  });

  it('prévient quand la table est trop basse pour les jambes', () => {
    const d = generateCabinet(tableP('table', { height: 650, table: { ...TABLE_DEFAULTS.table.table, apronHeight: 120 } }), mats);
    expect(d.warnings.some((w) => /jambes/.test(w.message))).toBe(true);
  });

  it('calcule tout le projet (débit, achats, guide) pour chaque modèle', () => {
    for (const pr of PRESETS) {
      const p = createProject(pr.label);
      p.model.params = { ...p.model.params, ...pr.params };
      const r = computeProject(p, mats, defaultCatalog);
      expect(r.warnings.filter((w) => w.level === 'error'), pr.id).toEqual([]);
      expect(r.guide.steps.length, pr.id).toBeGreaterThan(3);
      expect(r.cutList.rows.length, pr.id).toBeGreaterThan(2);
    }
  });
});

describe('dressing et meuble d’angle', () => {
  it('penderie : une chapelière, une tringle et ses supports', () => {
    const d = generateCabinet(base({ width: 1000, height: 2200, depth: 600, dividers: 1, columns: [{ rail: true }, {}] }), mats);
    expect(d.layout!.columns[0].shelfY).toHaveLength(1);
    expect(d.hardware.some((h) => h.catalogItemId === 'hw-rail-25')).toBe(true);
    expect(d.warnings.some((w) => /sous la tringle/.test(w.message))).toBe(true);
  });

  it("meuble d'angle : deux ailes, pièces préfixées, aile B tournée en 3D", () => {
    const p = base({ width: 1600, height: 900, depth: 400, dividers: 2, columns: [{}, {}, { width: 420 }], corner: { side: 'right', width: 1000 } });
    const d = generateCabinet(p, mats);
    expect(d.corner!.wings).toHaveLength(2);
    expect(d.parts.some((x) => x.name.startsWith('Aile A · '))).toBe(true);
    expect(d.parts.some((x) => x.name.startsWith('Aile B · '))).toBe(true);
    expect(new Set(d.parts.map((x) => x.id)).size).toBe(d.parts.length);
    expect(d.solids!.some((s) => s.place?.rotY === -Math.PI / 2)).toBe(true);
    expect(d.outer.depth).toBe(1400);
    const proj = createProject('angle');
    proj.model.params = p;
    const r = computeProject(proj, mats, defaultCatalog);
    expect(r.drillings.some((x) => x.label.startsWith('Aile B'))).toBe(true);
    expect(r.guide.steps.some((s) => s.title === 'Assembler les deux ailes')).toBe(true);
  });
});

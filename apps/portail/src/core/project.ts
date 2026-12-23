import type { CatalogItem } from './catalog';
import { buildCutList, type CutList } from './cutlist';
import { fitNiche, round1, type Niche, type NicheFit } from './niche';
import { nestParts, type NestingOptions, type NestingResult } from './nesting';
import { defaultCabinetParams, generateCabinet, type CabinetDesign, type CabinetParams } from './models/cabinet';
import { buildAssemblyGuide, type AssemblyGuide } from './assembly';
import { buildDrillings, type PieceDrilling } from './drilling';
import { buildShoppingList, type ShoppingList } from './shopping';
import type { Material, Warning } from './types';
import { splitLegacyId } from './materials';
import { stockSheetNestingId, stockSheetsFor, type Stock } from './stock';

export const PROJECT_SCHEMA_VERSION = 2;

/**
 * Modèles de meubles disponibles. Chaque nouveau modèle (établi, tiroirs, table…)
 * ajoute une entrée à cette union et une fonction `generate`.
 */
export type ModelSpec = { type: 'cabinet'; params: CabinetParams };

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** Dimensionner le meuble à partir de la niche plutôt qu'avec des cotes saisies à la main. */
  useNiche: boolean;
  niche: Niche;
  model: ModelSpec;
  nesting: NestingOptions;
  /** Taux de perte appliqué à la liste d'achat (0.1 = 10 %). */
  wasteRate: number;
  notes: string;
  /** Avancement à l'atelier (mode compagnon) : pièces coupées, étapes faites, articles achetés. */
  progress?: ProjectProgress;
}

export interface ProjectProgress {
  cut: string[];
  steps: number[];
  bought: string[];
}

export interface ProjectResult {
  fit: NicheFit | null;
  design: CabinetDesign;
  guide: AssemblyGuide;
  cutList: CutList;
  nesting: Map<string, NestingResult>;
  shopping: ShoppingList;
  /** Perçages pièce par pièce (système 32). */
  drillings: PieceDrilling[];
  warnings: Warning[];
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function createProject(name = 'Nouveau meuble'): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    useNiche: false,
    niche: {
      widthTop: 1205,
      widthMiddle: 1200,
      widthBottom: 1198,
      heightLeft: 2400,
      heightRight: 2405,
      depth: 350,
      sideClearance: 3,
      topClearance: 10,
    },
    model: { type: 'cabinet', params: { ...defaultCabinetParams(), width: 1000, height: 1800, depth: 320, dividers: 1, shelvesPerColumn: 4 } },
    nesting: { kerf: 3, trim: 5 },
    wasteRate: 0.1,
    notes: '',
  };
}

export function computeProject(project: Project, materials: Material[], catalog: CatalogItem[], stock?: Stock): ProjectResult {
  const warnings: Warning[] = [];
  let fit: NicheFit | null = null;
  let params = project.model.params;

  if (project.useNiche && (!params.kind || params.kind === 'caisson')) {
    fit = fitNiche(project.niche);
    warnings.push(...fit.warnings);
    if (fit.width > 0) {
      params = { ...params, width: fit.width, height: fit.height };
      // Sous-pente : le meuble prend la hauteur des deux côtés, son dessus suit la pente.
      const n = project.niche;
      if (n.followSlope && n.heightLeft > 0 && n.heightRight > 0 && Math.abs(n.heightLeft - n.heightRight) >= 10) {
        const high = round1(Math.max(n.heightLeft, n.heightRight) - n.topClearance);
        const low = round1(Math.min(n.heightLeft, n.heightRight) - n.topClearance);
        params = { ...params, height: high, slope: { low: n.heightLeft < n.heightRight ? 'left' : 'right', height: low }, construction: 'sides-full' };
      }
      if (params.depth > fit.depth) {
        warnings.push({ level: 'warning', message: `Le meuble (${params.depth} mm) est plus profond que la niche (${fit.depth} mm) : il dépassera.` });
      }
    }
  }

  const design = generateCabinet(params, materials);
  warnings.push(...design.warnings);
  const stocks = design.stocks;

  const cutList = buildCutList(design.parts, stocks);
  const nesting = new Map<string, NestingResult>();
  for (const m of cutList.byMaterial) {
    const mat = stocks.find((x) => x.id === m.materialId);
    if (!mat) continue;
    const parts = design.parts.filter((p) => p.materialId === mat.id);
    // Le stock passe en premier (chutes avant panneaux entiers), puis les panneaux à acheter.
    const fromStock = mat.materialId ? stockSheetsFor(stock, mat.materialId, mat.thickness) : [];
    const ordered = [...fromStock].sort((a, b) => (a.kind === 'offcut' ? 0 : 1) - (b.kind === 'offcut' ? 0 : 1) || a.length * a.width - b.length * b.width);
    const res = nestParts(
      parts,
      [
        ...ordered.map((s) => ({ id: stockSheetNestingId(s), label: `${s.kind === 'offcut' ? 'Chute du stock' : 'Panneau du stock'} ${s.length}×${s.width}`, length: s.length, width: s.width, available: s.quantity })),
        { id: mat.id, label: `${mat.sheetLength}×${mat.sheetWidth}`, length: mat.sheetLength, width: mat.sheetWidth, available: Infinity },
      ],
      project.nesting,
    );
    nesting.set(mat.id, res);
    for (const u of res.unplaced) {
      warnings.push({ level: 'error', message: `La pièce « ${u.name} » (${u.length}×${u.width}) ne rentre pas dans un panneau ${mat.sheetLength}×${mat.sheetWidth} de ${mat.name}.` });
    }
  }

  const shopping = buildShoppingList({ cutList, nesting, hardware: design.hardware, materials: stocks, catalog, wasteRate: project.wasteRate, stock });
  const guide = buildAssemblyGuide(params, design, { nesting, outOfSquare: fit ? Math.max(fit.outOfSquareWidth, fit.outOfSquareHeight) : 0 });
  const drillings = design.corner
    ? design.corner.wings.flatMap((w) => buildDrillings(w.params, w.design).map((x) => ({ ...x, partId: w.ids.get(x.partId) ?? x.partId, label: `${w.label} · ${x.label}` })))
    : buildDrillings(params, design);
  return { fit, design, guide, cutList, nesting, shopping, drillings, warnings };
}

/** Fichier de projet portable (.diay.json) : le projet plus les matières et prix qu'il utilise. */
export interface ProjectFile {
  format: 'diay-project';
  schemaVersion: number;
  exportedAt: string;
  project: Project;
  materials: Material[];
  catalog: CatalogItem[];
}

export function exportProjectFile(project: Project, materials: Material[], catalog: CatalogItem[]): ProjectFile {
  const p = project.model.params;
  const ids = new Set([p.carcassMaterialId, p.shelfMaterialId, p.backMaterialId]);
  const usedMaterials = materials.filter((m) => ids.has(m.id));
  const usedIds = new Set(usedMaterials.map((m) => m.edgeBandItemId).filter(Boolean) as string[]);
  return {
    format: 'diay-project',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    project,
    materials: usedMaterials,
    catalog: catalog.filter((c) => usedIds.has(c.id) || c.category === 'hardware' || c.category === 'consumable'),
  };
}

export function parseProjectFile(text: string): ProjectFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Ce fichier n\'est pas un projet dIAy valide (JSON illisible).');
  }
  const f = data as Partial<ProjectFile>;
  if (!f || f.format !== 'diay-project' || !f.project) {
    throw new Error('Ce fichier n\'est pas un projet dIAy.');
  }
  if ((f.schemaVersion ?? 0) > PROJECT_SCHEMA_VERSION) {
    throw new Error('Ce projet a été créé avec une version plus récente de dIAy.');
  }
  return {
    format: 'diay-project',
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: f.exportedAt ?? new Date().toISOString(),
    project: migrateProject(f.project),
    materials: (f.materials ?? []).filter((m) => Array.isArray((m as Material).thicknesses)),
    catalog: f.catalog ?? [],
  };
}

/** Point d'entrée des migrations de schéma : complète les champs manquants avec les valeurs par défaut. */
export function migrateProject(p: Project): Project {
  const base = createProject(p.name);
  const params = { ...base.model.params, ...p.model?.params };
  if ((p.schemaVersion ?? 1) < 2) {
    // v1 : un identifiant par matière ET épaisseur (« ctp-peuplier-18 »). v2 : matériau + épaisseur séparés.
    const c = splitLegacyId(params.carcassMaterialId);
    if (c) Object.assign(params, { carcassMaterialId: c.materialId, carcassThickness: c.thickness });
    const b = splitLegacyId(params.backMaterialId);
    if (b) Object.assign(params, { backMaterialId: b.materialId, backThickness: b.thickness });
    params.shelfMaterialId = 'same';
    params.shelfThickness = 0;
  }
  return {
    ...base,
    ...p,
    niche: { ...base.niche, ...p.niche },
    nesting: { ...base.nesting, ...p.nesting },
    model: { type: 'cabinet', params },
    schemaVersion: PROJECT_SCHEMA_VERSION,
  };
}

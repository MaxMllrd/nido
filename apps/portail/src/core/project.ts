import type { CatalogItem } from './catalog';
import { buildCutList, type CutList } from './cutlist';
import { fitNiche, type Niche, type NicheFit } from './niche';
import { nestParts, type NestingOptions, type NestingResult } from './nesting';
import { defaultCabinetParams, generateCabinet, type CabinetDesign, type CabinetParams } from './models/cabinet';
import { buildAssemblyGuide, type AssemblyGuide } from './assembly';
import { buildShoppingList, type ShoppingList } from './shopping';
import type { SheetMaterial, Warning } from './types';

export const PROJECT_SCHEMA_VERSION = 1;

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
}

export interface ProjectResult {
  fit: NicheFit | null;
  design: CabinetDesign;
  guide: AssemblyGuide;
  cutList: CutList;
  nesting: Map<string, NestingResult>;
  shopping: ShoppingList;
  warnings: Warning[];
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function createProject(name = 'Nouveau meuble', materials: SheetMaterial[] = []): Project {
  const now = new Date().toISOString();
  const carcass = materials.find((m) => m.thickness >= 15)?.id ?? 'ctp-peuplier-18';
  const back = materials.find((m) => m.thickness <= 8)?.id ?? 'ctp-peuplier-5';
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
    model: { type: 'cabinet', params: { ...defaultCabinetParams(carcass, back), width: 1000, height: 1800, depth: 320, dividers: 1, shelvesPerColumn: 4 } },
    nesting: { kerf: 3, trim: 5 },
    wasteRate: 0.1,
    notes: '',
  };
}

export function computeProject(project: Project, materials: SheetMaterial[], catalog: CatalogItem[]): ProjectResult {
  const warnings: Warning[] = [];
  let fit: NicheFit | null = null;
  let params = project.model.params;

  if (project.useNiche) {
    fit = fitNiche(project.niche);
    warnings.push(...fit.warnings);
    if (fit.width > 0) {
      params = { ...params, width: fit.width, height: fit.height };
      if (params.depth > fit.depth) {
        warnings.push({ level: 'warning', message: `Le meuble (${params.depth} mm) est plus profond que la niche (${fit.depth} mm) : il dépassera.` });
      }
    }
  }

  const design = generateCabinet(params, materials);
  warnings.push(...design.warnings);

  const cutList = buildCutList(design.parts, materials);
  const nesting = new Map<string, NestingResult>();
  for (const m of cutList.byMaterial) {
    const mat = materials.find((x) => x.id === m.materialId);
    if (!mat) continue;
    const parts = design.parts.filter((p) => p.materialId === mat.id);
    const res = nestParts(parts, [{ id: mat.id, label: `${mat.sheetLength}×${mat.sheetWidth}`, length: mat.sheetLength, width: mat.sheetWidth, available: Infinity }], project.nesting);
    nesting.set(mat.id, res);
    for (const u of res.unplaced) {
      warnings.push({ level: 'error', message: `La pièce « ${u.name} » (${u.length}×${u.width}) ne rentre pas dans un panneau ${mat.sheetLength}×${mat.sheetWidth} de ${mat.name}.` });
    }
  }

  const shopping = buildShoppingList({ cutList, nesting, hardware: design.hardware, materials, catalog, wasteRate: project.wasteRate });
  const guide = buildAssemblyGuide(params, design, materials, { nesting, outOfSquare: fit ? Math.max(fit.outOfSquareWidth, fit.outOfSquareHeight) : 0 });
  return { fit, design, guide, cutList, nesting, shopping, warnings };
}

/** Fichier de projet portable (.diay.json) : le projet plus les matières et prix qu'il utilise. */
export interface ProjectFile {
  format: 'diay-project';
  schemaVersion: number;
  exportedAt: string;
  project: Project;
  materials: SheetMaterial[];
  catalog: CatalogItem[];
}

export function exportProjectFile(project: Project, materials: SheetMaterial[], catalog: CatalogItem[]): ProjectFile {
  const p = project.model.params;
  const usedMaterials = materials.filter((m) => m.id === p.carcassMaterialId || m.id === p.backMaterialId);
  const usedIds = new Set(usedMaterials.flatMap((m) => [m.catalogItemId, m.edgeBandItemId]).filter(Boolean) as string[]);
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
    materials: f.materials ?? [],
    catalog: f.catalog ?? [],
  };
}

/** Point d'entrée des migrations de schéma : complète les champs manquants avec les valeurs par défaut. */
export function migrateProject(p: Project): Project {
  const base = createProject(p.name);
  return {
    ...base,
    ...p,
    niche: { ...base.niche, ...p.niche },
    nesting: { ...base.nesting, ...p.nesting },
    model: { type: 'cabinet', params: { ...base.model.params, ...p.model?.params } },
    schemaVersion: PROJECT_SCHEMA_VERSION,
  };
}

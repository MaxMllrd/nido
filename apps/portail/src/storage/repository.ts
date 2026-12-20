import { defaultCatalog, defaultMaterials, type CatalogItem } from '../core/catalog';
import { migrateProject, type Project } from '../core/project';
import type { SheetMaterial } from '../core/types';

/**
 * Stockage des projets et de l'atelier (matières, catalogue de prix).
 *
 * Aujourd'hui : stockage local du navigateur (fonctionne hors connexion, sur iPhone comme sur Windows).
 * Demain : une implémentation `CloudRepository` (compte en ligne) avec la même interface
 * pour synchroniser les projets entre appareils. Le reste de l'appli ne change pas.
 */
export interface Workshop {
  materials: SheetMaterial[];
  catalog: CatalogItem[];
}

export interface Repository {
  listProjects(): Project[];
  saveProject(p: Project): void;
  deleteProject(id: string): void;
  loadWorkshop(): Workshop;
  saveWorkshop(w: Workshop): void;
}

const KEY_PROJECTS = 'diay.projects.v1';
const KEY_WORKSHOP = 'diay.workshop.v1';

export class LocalRepository implements Repository {
  constructor(private store: Storage = window.localStorage) {}

  listProjects(): Project[] {
    const raw = this.read<Project[]>(KEY_PROJECTS) ?? [];
    return raw.map(migrateProject).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  saveProject(p: Project): void {
    const all = (this.read<Project[]>(KEY_PROJECTS) ?? []).filter((x) => x.id !== p.id);
    all.push(p);
    this.write(KEY_PROJECTS, all);
  }

  deleteProject(id: string): void {
    this.write(KEY_PROJECTS, (this.read<Project[]>(KEY_PROJECTS) ?? []).filter((x) => x.id !== id));
  }

  loadWorkshop(): Workshop {
    const w = this.read<Workshop>(KEY_WORKSHOP);
    if (!w) return { materials: structuredClone(defaultMaterials), catalog: structuredClone(defaultCatalog) };
    // Ajoute les nouveautés du catalogue par défaut sans écraser les prix de l'utilisateur.
    const catalog = [...w.catalog, ...defaultCatalog.filter((d) => !w.catalog.some((c) => c.id === d.id))];
    return { materials: w.materials, catalog };
  }

  saveWorkshop(w: Workshop): void {
    this.write(KEY_WORKSHOP, w);
  }

  private read<T>(key: string): T | null {
    try {
      const v = this.store.getItem(key);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  }

  private write(key: string, v: unknown) {
    this.store.setItem(key, JSON.stringify(v));
  }
}

import { defaultCatalog, defaultMaterials, type CatalogItem } from '../core/catalog';
import { migrateProject, type Project } from '../core/project';
import type { Material } from '../core/types';
import type { Stock } from '../core/stock';

/**
 * Stockage des projets et de l'atelier (matières, catalogue de prix).
 *
 * Aujourd'hui : stockage local du navigateur (fonctionne hors connexion, sur iPhone comme sur Windows).
 * Demain : une implémentation `CloudRepository` (compte en ligne) avec la même interface
 * pour synchroniser les projets entre appareils. Le reste de l'appli ne change pas.
 */
export interface Workshop {
  materials: Material[];
  catalog: CatalogItem[];
  /** Stock de l'atelier (synchronisé avec le reste de l'atelier). */
  stock?: Stock;
  /** Date de dernière modification (ISO), pour la synchronisation. */
  updatedAt?: string;
}

/** Trace d'un projet supprimé, pour propager la suppression aux autres appareils. */
export interface Tombstone {
  id: string;
  deletedAt: string;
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
const KEY_DELETED = 'diay.deleted.v1';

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
    this.removeLocal(id);
    const t = this.listDeleted().filter((x) => x.id !== id);
    t.push({ id, deletedAt: new Date().toISOString() });
    this.write(KEY_DELETED, t);
  }

  /** Retire un projet de cet appareil sans laisser de trace (suppression venue d'un autre appareil). */
  removeLocal(id: string): void {
    this.write(KEY_PROJECTS, (this.read<Project[]>(KEY_PROJECTS) ?? []).filter((x) => x.id !== id));
  }

  listDeleted(): Tombstone[] {
    return this.read<Tombstone[]>(KEY_DELETED) ?? [];
  }

  clearDeleted(ids: string[]): void {
    this.write(KEY_DELETED, this.listDeleted().filter((t) => !ids.includes(t.id)));
  }

  /** Atelier tel qu'enregistré, ou null s'il n'a jamais été modifié sur cet appareil. */
  storedWorkshop(): Workshop | null {
    return this.read<Workshop>(KEY_WORKSHOP);
  }

  loadWorkshop(): Workshop {
    const w = this.read<Workshop>(KEY_WORKSHOP);
    if (!w) return { materials: structuredClone(defaultMaterials), catalog: structuredClone(defaultCatalog) };
    // Ajoute les nouveautés du catalogue par défaut sans écraser les prix de l'utilisateur.
    const catalog = [...w.catalog, ...defaultCatalog.filter((d) => !w.catalog.some((c) => c.id === d.id))];
    // Ancien format (une matière par épaisseur) : on repart des matériaux par défaut.
    const materials = w.materials?.length && w.materials.every((m) => Array.isArray(m.thicknesses)) ? w.materials : structuredClone(defaultMaterials);
    return { materials, catalog: catalog.filter((c) => c.category !== 'sheet'), stock: w.stock, updatedAt: w.updatedAt };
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

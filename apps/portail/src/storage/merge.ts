import type { Project } from '../core/project';
import type { Tombstone } from './repository';

/** Ligne de la table `projects` côté serveur. */
export interface RemoteProject {
  id: string;
  data: Project;
  updated_at: string;
  deleted: boolean;
}

export interface MergePlan {
  /** Projets à enregistrer sur cet appareil (plus récents sur le serveur). */
  pull: Project[];
  /** Projets à retirer de cet appareil (supprimés ailleurs). */
  removeLocal: string[];
  /** Projets à envoyer au serveur (plus récents ici). */
  push: Project[];
  /** Suppressions à envoyer au serveur. */
  pushDeletes: Tombstone[];
  /** Traces de suppression traitées, à effacer. */
  clearTombstones: string[];
}

const t = (iso: string) => new Date(iso).getTime();

/**
 * Fusion « la modification la plus récente gagne », projet par projet.
 * Fonction pure : testée sans réseau.
 */
export function planMerge(local: Project[], remote: RemoteProject[], tombstones: Tombstone[]): MergePlan {
  const plan: MergePlan = { pull: [], removeLocal: [], push: [], pushDeletes: [], clearTombstones: [] };
  const L = new Map(local.map((p) => [p.id, p]));
  const R = new Map(remote.map((r) => [r.id, r]));
  const T = new Map(tombstones.map((x) => [x.id, x]));
  const ids = new Set([...L.keys(), ...R.keys(), ...T.keys()]);

  for (const id of ids) {
    const l = L.get(id);
    const r = R.get(id);
    const tomb = T.get(id);

    if (tomb) {
      if (!r || r.deleted) {
        plan.clearTombstones.push(id);
      } else if (t(r.updated_at) > t(tomb.deletedAt)) {
        // Modifié ailleurs après la suppression ici : on le récupère.
        plan.pull.push(r.data);
        plan.clearTombstones.push(id);
      } else {
        plan.pushDeletes.push(tomb);
      }
      continue;
    }

    if (l && r) {
      if (r.deleted) {
        if (t(l.updatedAt) > t(r.updated_at)) plan.push.push(l);
        else plan.removeLocal.push(id);
      } else if (t(l.updatedAt) > t(r.updated_at)) {
        plan.push.push(l);
      } else if (t(r.updated_at) > t(l.updatedAt)) {
        plan.pull.push(r.data);
      }
    } else if (l) {
      plan.push.push(l);
    } else if (r && !r.deleted) {
      plan.pull.push(r.data);
    }
  }
  return plan;
}

import { describe, expect, it } from 'vitest';
import { createProject, type Project } from '../core/project';
import { planMerge, type RemoteProject } from './merge';

const proj = (id: string, updatedAt: string): Project => ({ ...createProject(id), id, updatedAt });
const remote = (p: Project, deleted = false): RemoteProject => ({ id: p.id, data: p, updated_at: p.updatedAt, deleted });

describe('fusion de la synchronisation', () => {
  it('envoie les projets locaux inconnus du serveur et récupère les projets distants', () => {
    const a = proj('a', '2026-12-20T10:00:00Z');
    const b = proj('b', '2026-12-20T10:00:00Z');
    const plan = planMerge([a], [remote(b)], []);
    expect(plan.push.map((p) => p.id)).toEqual(['a']);
    expect(plan.pull.map((p) => p.id)).toEqual(['b']);
  });

  it('la modification la plus récente gagne', () => {
    const oldA = proj('a', '2026-12-20T10:00:00Z');
    const newA = proj('a', '2026-12-20T11:00:00Z');
    expect(planMerge([newA], [remote(oldA)], []).push).toHaveLength(1);
    expect(planMerge([oldA], [remote(newA)], []).pull).toHaveLength(1);
    const same = planMerge([oldA], [remote(oldA)], []);
    expect(same.push.length + same.pull.length).toBe(0);
  });

  it('propage une suppression locale', () => {
    const a = proj('a', '2026-12-20T10:00:00Z');
    const plan = planMerge([], [remote(a)], [{ id: 'a', deletedAt: '2026-12-20T12:00:00Z' }]);
    expect(plan.pushDeletes.map((x) => x.id)).toEqual(['a']);
  });

  it('récupère un projet modifié ailleurs après sa suppression ici', () => {
    const a = proj('a', '2026-12-20T13:00:00Z');
    const plan = planMerge([], [remote(a)], [{ id: 'a', deletedAt: '2026-12-20T12:00:00Z' }]);
    expect(plan.pull).toHaveLength(1);
    expect(plan.clearTombstones).toEqual(['a']);
  });

  it('retire ici un projet supprimé ailleurs', () => {
    const a = proj('a', '2026-12-20T10:00:00Z');
    const del = { ...remote(proj('a', '2026-12-20T12:00:00Z')), deleted: true };
    expect(planMerge([a], [del], []).removeLocal).toEqual(['a']);
  });
});

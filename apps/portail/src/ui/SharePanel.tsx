import { useCallback, useEffect, useState } from 'react';
import { newId, type Project } from '../core/project';
import type { CloudSync } from '../storage/sync';
import { Section } from './fields';

/**
 * Partage d'un projet avec un groupe Nido (couple, amis…), en lecture seule, et liste des projets
 * que les autres m'ont partagés. Un projet partagé n'est jamais recopié tout seul dans mon compte :
 * « Copier dans mes projets » crée une copie indépendante, à moi.
 */
export function SharePanel({ sync, project, onCopy }: { sync: CloudSync; project: Project; onCopy: (p: Project) => void }) {
  const [groupes, setGroupes] = useState<{ id: string; nom: string }[] | null>(null);
  const [partages, setPartages] = useState<{ id: string; groupe_id: string | null }[]>([]);
  const [recus, setRecus] = useState<Project[]>([]);
  const [groupe, setGroupe] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const relire = useCallback(async () => {
    try {
      const [g, p, r] = await Promise.all([sync.groupes(), sync.partagesDuProjet(project.id), sync.projetsPartagesAvecMoi()]);
      setGroupes(g);
      setPartages(p);
      setRecus(r);
    } catch (e) {
      setGroupes([]);
      setMsg({ ok: false, text: (e as Error).message });
    }
  }, [sync, project.id]);

  useEffect(() => {
    void relire();
  }, [relire]);

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: ok });
      await relire();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const nomGroupe = (id: string | null) => groupes?.find((g) => g.id === id)?.nom ?? 'un groupe';

  return (
    <Section title="Partage">
      {groupes === null ? (
        <p className="muted">Chargement…</p>
      ) : groupes.length === 0 ? (
        <p className="muted">
          Pour montrer un projet à ton couple ou à des amis, crée d’abord un groupe dans <a href="/#groupes">Nido › Groupes</a>. Ils pourront le voir
          et en faire une copie, jamais modifier le tien.
        </p>
      ) : (
        <>
          <p className="muted">Partager « {project.name} » en lecture seule. Les autres projets restent privés.</p>
          <div className="actions">
            <select value={groupe} onChange={(e) => setGroupe(e.target.value)} aria-label="Groupe">
              <option value="">Choisir un groupe</option>
              {groupes.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nom}
                </option>
              ))}
            </select>
            <button disabled={!groupe || busy} onClick={() => void run(() => sync.partagerProjet(project.id, groupe), 'Projet partagé.')}>
              Partager
            </button>
          </div>
          {partages.map((p) => (
            <p key={p.id}>
              Partagé avec <strong>{nomGroupe(p.groupe_id)}</strong>{' '}
              <button className="link" disabled={busy} onClick={() => void run(() => sync.retirerPartage(p.id), 'Partage retiré.')}>
                Retirer
              </button>
            </p>
          ))}
        </>
      )}

      {recus.length > 0 && (
        <>
          <h3>Partagés avec moi</h3>
          {recus.map((p) => (
            <p key={p.id}>
              {p.name}{' '}
              <button
                className="link"
                onClick={() => {
                  const now = new Date().toISOString();
                  onCopy({ ...structuredClone(p), id: newId(), name: `${p.name} (copie)`, createdAt: now, updatedAt: now });
                }}
              >
                Copier dans mes projets
              </button>
            </p>
          ))}
        </>
      )}
      {msg && <p className={`warn ${msg.ok ? 'warn-info' : 'warn-error'}`}>{msg.text}</p>}
    </Section>
  );
}

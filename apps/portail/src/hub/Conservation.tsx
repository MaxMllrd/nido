import { useCallback, useEffect, useState } from 'react';
import { hub } from './auth';
import { signaler, surveiller } from '../lib/serveur';

/** Durées de conservation des journaux (table core_conservation, migration core_conservation). */
export type Duree = { cible: string; jours: number; description: string };

export const CHOIX_JOURS = [30, 90, 180, 365, 730, 1095, 1825];

export function libelleJours(j: number): string {
  if (j % 365 === 0) return j === 365 ? '1 an' : `${j / 365} ans`;
  if (j % 30 === 0 && j < 365) return `${j / 30} mois`;
  return `${j} jours`;
}

/** Les durées, ou null tant que la migration n'est pas appliquée (la section se cache). */
export function useDurees(): [Duree[] | null, () => void] {
  const [durees, setDurees] = useState<Duree[] | null>(null);
  const charger = useCallback(
    () =>
      hub()
        .from('core_conservation')
        .select('cible, jours, description')
        .order('jours')
        .then(({ data, error }) => setDurees(error ? null : ((data as Duree[]) ?? []))),
    [],
  );
  useEffect(() => {
    const s = surveiller(charger, { sujets: ['core.conservation'] });
    return () => s.arreter();
  }, [charger]);
  const relire = useCallback(() => signaler('core.conservation'), []);
  return [durees, relire];
}

/** Pour chaque utilisateur (Confidentialité) : combien de temps Nido garde ses traces. */
export function MesDurees() {
  const [durees] = useDurees();
  if (!durees || durees.length === 0) return null;
  return (
    <details>
      <summary>Combien de temps Nido garde mes traces</summary>
      <ul className="p-journal">
        {durees.map((d) => (
          <li key={d.cible}>
            {d.description} : <strong>{libelleJours(d.jours)}</strong>
          </li>
        ))}
      </ul>
      <p className="p-muted">Au-delà, elles sont effacées automatiquement chaque nuit. Tes projets, documents et réglages ne sont jamais concernés.</p>
    </details>
  );
}

/** Pour l'admin (onglet Sécurité) : régler les durées et purger tout de suite. */
export function ReglageDurees() {
  const [durees, relire] = useDurees();
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  if (!durees) return null;

  const regler = async (cible: string, jours: number) => {
    setMsg(null);
    const { error } = await hub().rpc('core_regler_conservation', { p_cible: cible, p_jours: jours });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: 'Durée enregistrée.' });
    relire();
  };
  const purger = async () => {
    setMsg(null);
    const { data, error } = await hub().rpc('core_purger_maintenant');
    if (error) return setMsg({ ok: false, t: error.message });
    const total = Object.values((data as Record<string, number>) ?? {}).reduce((a, b) => a + b, 0);
    setMsg({ ok: true, t: total === 0 ? 'Rien à effacer.' : `${total} ligne(s) effacée(s).` });
  };

  return (
    <section className="p-section">
      <div className="p-section-head">
        <h2>Durées de conservation</h2>
        <p>Les journaux plus anciens sont effacés chaque nuit (RGPD : on ne garde que le nécessaire).</p>
      </div>
      {durees.map((d) => (
        <label className="p-field" key={d.cible}>
          <span>{d.description}</span>
          <select className="p-select" value={d.jours} onChange={(e) => void regler(d.cible, Number(e.target.value))}>
            {[...new Set([...CHOIX_JOURS, d.jours])]
              .sort((a, b) => a - b)
              .map((j) => (
                <option key={j} value={j}>
                  {libelleJours(j)}
                </option>
              ))}
          </select>
        </label>
      ))}
      <button className="p-btn ghost small" onClick={() => void purger()}>
        Effacer maintenant ce qui a dépassé sa durée
      </button>
      {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
    </section>
  );
}

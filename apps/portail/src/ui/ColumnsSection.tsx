import type { CabinetLayout, CabinetParams, ColumnSpec } from '../core/models/cabinet';
import { NumberField, Section, SelectField, Toggle } from './fields';

/**
 * Mode complet : l'intérieur colonne par colonne.
 * Largeur de chaque colonne (ou partage automatique), nombre d'étagères et hauteur de chacune.
 */
export function ColumnsSection({ params: p, setP, layout }: { params: CabinetParams; setP: (patch: Partial<CabinetParams>) => void; layout?: CabinetLayout }) {
  const n = Math.max(0, Math.floor(p.dividers));
  const specs: ColumnSpec[] = Array.from({ length: n + 1 }, (_, c) => ({ ...p.columns?.[c] }));
  const save = (list: ColumnSpec[]) => setP({ columns: list.some((x) => x.width || x.shelves !== undefined || x.shelfY) ? list : undefined });
  const setCol = (c: number, patch: Partial<ColumnSpec>) => save(specs.map((x, i) => (i === c ? { ...x, ...patch } : x)));
  const custom = specs.some((x) => x.width || x.shelves !== undefined || x.shelfY);

  return (
    <Section title="Intérieur">
      <div className="fields">
        <NumberField
          label="Montants verticaux"
          unit=""
          value={p.dividers}
          onChange={(v) => {
            const d = Math.max(0, Math.min(9, Math.round(v)));
            // Les largeurs fixées n'ont plus de sens si le nombre de colonnes change.
            setP({ dividers: d, columns: p.columns?.slice(0, d + 1).map((x) => ({ ...x, width: undefined })) });
          }}
        />
        <NumberField label="Étagères / colonne" unit="" value={p.shelvesPerColumn} onChange={(v) => setP({ shelvesPerColumn: Math.max(0, Math.round(v)), columns: p.columns?.map((x) => ({ ...x, shelves: undefined, shelfY: undefined })) })} />
        <SelectField
          label="Étagères"
          value={p.shelfType}
          onChange={(v) => setP({ shelfType: v })}
          options={[
            { value: 'adjustable', label: 'Mobiles (taquets)' },
            { value: 'fixed', label: 'Fixes' },
          ]}
        />
        {p.shelfType === 'fixed' && (
          <SelectField
            label="Fixation"
            value={p.fixedShelfJoint}
            onChange={(v) => setP({ fixedShelfJoint: v })}
            options={[
              { value: 'butt', label: 'Vissées bout à bout' },
              { value: 'dado', label: 'En rainure' },
            ]}
          />
        )}
      </div>

      <p className="muted small">
        Règle chaque colonne : sa largeur (vide intérieur), son nombre d'étagères et leur hauteur, mesurée du dessus du plancher du meuble jusqu'au dessous de l'étagère.
      </p>

      <div className="col-cards">
        {specs.map((spec, c) => {
          const lc = layout?.columns[c];
          const count = spec.shelves ?? p.shelvesPerColumn;
          const ys = lc?.shelfY ?? [];
          return (
            <details className="col-card" key={c} open={n === 0 || undefined}>
              <summary>
                <strong>{n > 0 ? `Colonne ${c + 1}` : 'Le meuble'}</strong>
                <span className="muted small">
                  {lc ? `${lc.width} mm` : ''} · {spec.rail ? 'penderie' : `${count} étagère${count > 1 ? 's' : ''}`}
                  {lc && lc.keptShelfY.length < ys.length ? ` (${ys.length - lc.keptShelfY.length} à la place des tiroirs)` : ''}
                  {spec.width ? ' · largeur fixée' : ''}
                  {spec.shelfY ? ' · hauteurs choisies' : ''}
                </span>
              </summary>
              <div className="fields">
                {n > 0 && (
                  <NumberField
                    label="Largeur"
                    value={spec.width || lc?.width || 0}
                    step={5}
                    onChange={(v) => setCol(c, { width: v > 0 ? v : undefined })}
                    hint={spec.width ? 'fixée à la main' : 'partagée automatiquement'}
                  />
                )}
                {!spec.rail && <NumberField label="Étagères" unit="" value={count} onChange={(v) => setCol(c, { shelves: Math.max(0, Math.min(20, Math.round(v))), shelfY: undefined })} />}
              </div>
              <Toggle label="Penderie (chapelière et tringle)" checked={!!spec.rail} onChange={(v) => setCol(c, { rail: v || undefined, shelfY: undefined })} />
              {!spec.rail && ys.length > 0 && (
                <div className="fields shelf-list">
                  {/* Du haut vers le bas, comme on regarde le meuble. */}
                  {ys
                    .map((y, k) => ({ y, k }))
                    .reverse()
                    .map(({ y, k }) => (
                      <NumberField
                        key={k}
                        label={`Étagère ${k + 1}${k === 0 ? ' (en bas)' : k === ys.length - 1 ? ' (en haut)' : ''}`}
                        value={y}
                        step={10}
                        onChange={(v) => setCol(c, { shelves: count, shelfY: ys.map((x, i) => (i === k ? v : x)) })}
                      />
                    ))}
                </div>
              )}
              <div className="chip-row">
                {spec.width ? (
                  <button type="button" className="small" onClick={() => setCol(c, { width: undefined })}>
                    Largeur automatique
                  </button>
                ) : null}
                {spec.shelfY ? (
                  <button type="button" className="small" onClick={() => setCol(c, { shelfY: undefined })}>
                    Répartir les étagères également
                  </button>
                ) : null}
                {n > 0 && (
                  <button type="button" className="small" onClick={() => save(specs.map((x) => ({ ...x, shelves: count, shelfY: spec.shelfY ? [...ys] : undefined })))}>
                    Mêmes étagères partout
                  </button>
                )}
              </div>
            </details>
          );
        })}
      </div>
      {custom && (
        <button type="button" className="small" onClick={() => setP({ columns: undefined })}>
          Revenir à des colonnes égales
        </button>
      )}
    </Section>
  );
}

import type { CabinetParams } from '../core/models/cabinet';
import { defaultColumnFront, MAX_SINGLE_DOOR, type ColumnFront, type FrontsParams } from '../core/models/fronts';
import type { FrontsPlan } from '../core/models/fronts';
import { NumberField, Section, Segmented, SelectField } from './fields';

/**
 * Portes et tiroirs, colonne par colonne : ouverte, porte(s), tiroirs, ou tiroirs en bas et porte au-dessus.
 * Une colonne large reçoit automatiquement deux portes.
 */
export function FrontsSection({ params, setP, plan }: { params: CabinetParams; setP: (patch: Partial<CabinetParams>) => void; plan?: FrontsPlan }) {
  const n = Math.max(0, Math.floor(params.dividers));
  const f: FrontsParams = params.fronts ?? { mount: 'overlay', columns: [] };
  const cols: ColumnFront[] = Array.from({ length: n + 1 }, (_, c) => ({ ...defaultColumnFront(), ...f.columns[c] }));
  const set = (patch: Partial<FrontsParams>) => setP({ fronts: { ...f, columns: cols, ...patch } });
  const setCol = (c: number, patch: Partial<ColumnFront>) => set({ columns: cols.map((x, i) => (i === c ? { ...x, ...patch } : x)) });
  const any = cols.some((c) => c.kind !== 'open');
  const doorsIn = (c: number) => plan?.items.filter((x) => x.kind === 'door' && x.col === c).length ?? 0;

  return (
    <Section title="Portes et tiroirs">
      {n > 0 && (
        <div className="row-actions">
          <span className="muted small">Pour toutes les colonnes :</span>
          {(
            [
              ['open', 'Ouvertes'],
              ['doors', 'Portes'],
              ['drawers', 'Tiroirs'],
            ] as [ColumnFront['kind'], string][]
          ).map(([k, label]) => (
            <button key={k} type="button" className="small" onClick={() => set({ columns: cols.map((x) => ({ ...x, kind: k })) })}>
              {label}
            </button>
          ))}
        </div>
      )}
      {cols.map((cf, c) => (
        <div className="fields front-col" key={c}>
          <SelectField
            label={n > 0 ? `Colonne ${c + 1}` : 'Façade'}
            value={cf.kind}
            onChange={(v) => setCol(c, { kind: v })}
            options={[
              { value: 'open', label: 'Ouverte' },
              { value: 'doors', label: 'Porte' },
              { value: 'drawers', label: 'Tiroirs' },
              { value: 'mixed', label: 'Tiroirs + porte' },
            ]}
          />
          {(cf.kind === 'drawers' || cf.kind === 'mixed') && (
            <NumberField label="Tiroirs" unit="" value={cf.drawers} onChange={(v) => setCol(c, { drawers: Math.max(1, Math.min(8, Math.round(v))) })} />
          )}
          {cf.kind === 'mixed' && <NumberField label="Hauteur d'un tiroir" value={cf.drawerHeight} step={10} onChange={(v) => setCol(c, { drawerHeight: v })} hint="façade" />}
          {(cf.kind === 'doors' || cf.kind === 'mixed') &&
            (doorsIn(c) > 1 ? (
              <p className="muted small front-note">Deux portes : l'ouverture dépasse {MAX_SINGLE_DOOR} mm de large.</p>
            ) : (
              <SelectField
                label="Charnières"
                value={cf.hinge}
                onChange={(v) => setCol(c, { hinge: v })}
                options={[
                  { value: 'left', label: 'À gauche' },
                  { value: 'right', label: 'À droite' },
                ]}
              />
            ))}
        </div>
      ))}
      {any && (
        <>
          <Segmented
            value={f.mount}
            onChange={(v) => set({ mount: v })}
            options={[
              { value: 'overlay', label: 'En applique (devant le caisson)' },
              { value: 'inset', label: 'Encastrées (dans le caisson)' },
            ]}
          />
          <p className="muted small">
            Charnières invisibles Ø35 et coulisses à billes sortie totale{plan?.slideLength ? ` de ${plan.slideLength} mm` : ''}. Dans l'aperçu 3D, touche une porte ou un tiroir pour l'ouvrir.
          </p>
        </>
      )}
    </Section>
  );
}

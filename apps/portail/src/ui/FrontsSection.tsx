import type { CabinetParams } from '../core/models/cabinet';
import { defaultColumnFront, MAX_SINGLE_DOOR, type ColumnFront, type FrontsParams, type FrontsPlan } from '../core/models/fronts';
import { progressiveHeights } from '../core/presets';
import { NumberField, Section, Segmented, SelectField } from './fields';

/**
 * Portes et tiroirs, colonne par colonne : ouverte, porte(s), tiroirs, ou tiroirs en bas et porte au-dessus.
 * Une colonne large reçoit automatiquement deux portes.
 * Mode simple : le type de façade et le nombre de tiroirs. Mode complet : hauteur de chaque tiroir,
 * côté des charnières, pose en applique ou encastrée.
 */
export function FrontsSection({ params, setP, plan, simple }: { params: CabinetParams; setP: (patch: Partial<CabinetParams>) => void; plan?: FrontsPlan; simple?: boolean }) {
  const n = Math.max(0, Math.floor(params.dividers));
  const f: FrontsParams = params.fronts ?? { mount: 'overlay', columns: [] };
  const cols: ColumnFront[] = Array.from({ length: n + 1 }, (_, c) => ({ ...defaultColumnFront(), ...f.columns[c] }));
  const set = (patch: Partial<FrontsParams>) => setP({ fronts: { ...f, columns: cols, ...patch } });
  const setCol = (c: number, patch: Partial<ColumnFront>) => set({ columns: cols.map((x, i) => (i === c ? { ...x, ...patch } : x)) });
  const any = cols.some((c) => c.kind !== 'open');
  const doorsIn = (c: number) => plan?.items.filter((x) => x.kind === 'door' && x.col === c).length ?? 0;
  /** Hauteurs réelles des façades de tiroir de la colonne, de bas en haut. */
  const drawerHeights = (c: number) => (plan?.items.filter((x) => x.kind === 'drawer' && x.col === c) ?? []).map((x) => Math.round((x.y1 - x.y0) * 10) / 10);

  return (
    <Section title="Portes et tiroirs">
      {n > 0 && (
        <div className="chip-row">
          <span className="muted small">Pour toutes les colonnes :</span>
          {(
            [
              ['open', 'Ouvertes'],
              ['doors', 'Portes'],
              ['drawers', 'Tiroirs'],
            ] as [ColumnFront['kind'], string][]
          ).map(([k, label]) => (
            <button key={k} type="button" className="small" onClick={() => set({ columns: cols.map((x) => ({ ...x, kind: k, heights: undefined })) })}>
              {label}
            </button>
          ))}
        </div>
      )}
      {cols.map((cf, c) => {
        const hs = drawerHeights(c);
        const drawersKind = cf.kind === 'drawers' || cf.kind === 'mixed';
        const progressive = !!cf.heights && cf.heights.length >= cf.drawers && progressiveHeights(cf.drawers).every((x, i) => Math.abs(x - cf.heights![i]) < 0.01);
        const heightMode = !cf.heights ? 'equal' : progressive ? 'progressive' : 'custom';
        return (
          <div className="front-col" key={c}>
            <div className="fields">
              <SelectField
                label={n > 0 ? `Colonne ${c + 1}` : 'Façade'}
                value={cf.kind}
                onChange={(v) => setCol(c, { kind: v, heights: undefined })}
                options={[
                  { value: 'open', label: 'Ouverte' },
                  { value: 'doors', label: 'Porte' },
                  { value: 'drawers', label: 'Tiroirs' },
                  { value: 'mixed', label: 'Tiroirs + porte' },
                ]}
              />
              {drawersKind && <NumberField label="Tiroirs" unit="" value={cf.drawers} onChange={(v) => setCol(c, { drawers: Math.max(1, Math.min(8, Math.round(v))), heights: undefined })} />}
              {!simple && cf.kind === 'mixed' && !cf.heights && <NumberField label="Hauteur d'un tiroir" value={cf.drawerHeight} step={10} onChange={(v) => setCol(c, { drawerHeight: v })} hint="façade" />}
              {!simple &&
                (cf.kind === 'doors' || cf.kind === 'mixed') &&
                (doorsIn(c) > 1 ? (
                  <p className="muted small front-note">Deux portes : l'ouverture dépasse {MAX_SINGLE_DOOR} mm de large.</p>
                ) : (
                  <SelectField
                    label="Charnières"
                    value={cf.hinge}
                    onChange={(v) => setCol(c, { hinge: v })}
                    options={[
                      { value: 'auto', label: 'Auto (poignées vers le centre)' },
                      { value: 'left', label: 'À gauche' },
                      { value: 'right', label: 'À droite' },
                    ]}
                  />
                ))}
            </div>
            {!simple && drawersKind && hs.length > 1 && (
              <div className="drawer-heights">
                <Segmented
                  value={heightMode}
                  onChange={(v) => {
                    if (v === 'equal') setCol(c, { heights: undefined });
                    else if (v === 'progressive') setCol(c, { heights: progressiveHeights(cf.drawers) });
                    else setCol(c, { heights: [...hs] });
                  }}
                  options={[
                    { value: 'equal' as const, label: 'Égales' },
                    // Sous une porte, les hauteurs sont en millimètres : pas de proportions.
                    ...(cf.kind === 'drawers' ? [{ value: 'progressive' as const, label: 'Plus hautes en bas' }] : []),
                    { value: 'custom' as const, label: 'Sur mesure' },
                  ]}
                />
                {heightMode === 'custom' ? (
                  <div className="fields shelf-list">
                    {hs
                      .map((h, j) => ({ h, j }))
                      .reverse()
                      .map(({ h, j }) => (
                        <NumberField
                          key={j}
                          label={`Tiroir ${j + 1}${j === 0 ? ' (en bas)' : j === hs.length - 1 ? ' (en haut)' : ''}`}
                          value={h}
                          step={5}
                          onChange={(v) => setCol(c, { heights: resizeOne(hs, j, v, cf.kind === 'drawers') })}
                        />
                      ))}
                  </div>
                ) : (
                  <p className="muted small">Façades de bas en haut : {hs.join(', ')} mm.</p>
                )}
              </div>
            )}
          </div>
        );
      })}
      {any && !simple && (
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
            Charnières invisibles Ø35 et coulisses à billes sortie totale{plan?.slideLength ? ` de ${plan.slideLength} mm` : ''}. Sur le dessin de face, la pointe du triangle en pointillés montre le côté des charnières ; la poignée est de l'autre côté. Dans l'aperçu 3D, touche une porte ou un tiroir pour l'ouvrir.
          </p>
        </>
      )}
      {any && simple && <p className="muted small">Dans l'aperçu 3D, touche une porte ou un tiroir pour l'ouvrir.</p>}
    </Section>
  );
}

/**
 * Change la hauteur d'un tiroir. Tiroirs sur toute la hauteur : les autres se partagent le reste
 * en gardant leurs proportions. Sous une porte : seul ce tiroir change.
 */
function resizeOne(hs: number[], j: number, v: number, fill: boolean): number[] {
  if (!fill) return hs.map((h, i) => (i === j ? v : h));
  const total = hs.reduce((a, h) => a + h, 0);
  const rest = total - v;
  const others = total - hs[j];
  if (rest <= 0 || others <= 0) return hs;
  return hs.map((h, i) => (i === j ? v : Math.round(((h * rest) / others) * 10) / 10));
}

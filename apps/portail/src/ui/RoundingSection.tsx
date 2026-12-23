import type { CabinetParams } from '../core/models/cabinet';
import { defaultShape, type CabinetShape, type CornerSet } from '../core/shapes';
import { Section, Segmented } from './fields';

type SetP = (patch: Partial<CabinetParams>) => void;

/** Curseur de rayon avec sa valeur, comme l'outil « arrondir les angles » d'un logiciel de dessin. */
function RadiusField(props: { label: string; value: number; max: number; onChange: (v: number) => void; hint?: string; step?: number }) {
  const v = Math.max(0, Math.round(props.value));
  return (
    <label className="radius-field">
      <span className="radius-head">
        <span>{props.label}</span>
        <svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
          <rect x="3" y="3" width="22" height="22" rx={Math.min(11, (v / Math.max(1, props.max)) * 11)} fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      </span>
      <span className="radius-inputs">
        <input type="range" min={0} max={props.max} step={props.step ?? 1} value={Math.min(v, props.max)} onChange={(e) => props.onChange(Number(e.target.value))} aria-label={props.label} />
        <span className="radius-num">
          <input type="number" min={0} value={v} onChange={(e) => props.onChange(Math.max(0, Number(e.target.value) || 0))} aria-label={`${props.label} (mm)`} />
          <span className="muted small">mm</span>
        </span>
      </span>
      {props.hint && <span className="muted small">{props.hint}</span>}
    </label>
  );
}

/**
 * Tous les arrondis du meuble au même endroit : coins des portes et tiroirs, coin avant des côtés,
 * coins du dessus, coins des étagères, arêtes. 0 = angle vif.
 */
export function RoundingSection({ params: p, setP, simple }: { params: CabinetParams; setP: SetP; simple: boolean }) {
  const sh: CabinetShape = { ...defaultShape(), ...p.shape };
  const set = (patch: Partial<CabinetShape>) => setP({ shape: { ...sh, ...patch } });
  const hasFronts = !!p.fronts?.columns.some((c) => c && c.kind !== 'open');
  const sideR = sh.sideProfile === 'rounded' ? sh.sideRadius : 0;
  const shelfR = sh.shelfFront === 'rounded' ? sh.shelfRadius : 0;
  const slope = !!p.slope;
  return (
    <Section title="Arrondis">
      <p className="muted small">Fais glisser pour arrondir un angle ; 0 = angle vif. Le débit, les gabarits et la 3D suivent.</p>
      <div className="radius-grid">
        {hasFronts && (
          <div>
            <RadiusField label="Coins des portes et tiroirs" value={p.fronts?.radius ?? 0} max={120} onChange={(v) => setP({ fronts: { ...p.fronts!, radius: v } })} />
            {(p.fronts?.radius ?? 0) > 0 && (
              <Segmented<CornerSet>
                value={p.fronts?.radiusCorners ?? 'all'}
                onChange={(v) => setP({ fronts: { ...p.fronts!, radiusCorners: v } })}
                options={[
                  { value: 'all', label: 'Les 4 coins' },
                  { value: 'top', label: 'Coins du haut' },
                ]}
              />
            )}
          </div>
        )}
        {!simple && (
          <RadiusField
            label="Coin avant haut des côtés"
            value={sideR}
            max={Math.round(Math.min(p.depth * 0.9, 400))}
            step={5}
            onChange={(v) => set(v > 0 ? { sideProfile: 'rounded', sideRadius: v } : { sideProfile: sh.sideProfile === 'rounded' ? 'straight' : sh.sideProfile })}
            hint={slope ? 'Sans effet avec un plafond en pente.' : sh.sideProfile === 'slanted' ? 'Remplace les côtés inclinés.' : 'Vu de profil.'}
          />
        )}
        {!simple && (
          <div>
            <RadiusField
              label="Coins avant du dessus"
              value={p.construction === 'top-over-sides' ? sh.topRadius ?? 0 : 0}
              max={Math.round(Math.min(p.depth, 300))}
              step={5}
              onChange={(v) => setP({ shape: { ...sh, topRadius: v }, ...(v > 0 && p.construction !== 'top-over-sides' ? { construction: 'top-over-sides' as const, slope: undefined } : {}) })}
              hint={p.construction === 'top-over-sides' ? 'Vus de dessus.' : 'Le dessus passera par-dessus les côtés pour pouvoir être arrondi.'}
            />
          </div>
        )}
        {!simple && (
          <RadiusField
            label="Coins avant des étagères"
            value={shelfR}
            max={150}
            step={5}
            onChange={(v) => set(v > 0 ? { shelfFront: 'rounded', shelfRadius: v } : { shelfFront: sh.shelfFront === 'rounded' ? 'straight' : sh.shelfFront })}
            hint={sh.shelfFront === 'bow' ? 'Remplace le galbe.' : 'Vus de dessus.'}
          />
        )}
        <RadiusField label="Arêtes (défonceuse)" value={sh.edgeRound} max={12} onChange={(v) => set({ edgeRound: v })} hint="Arrondi des bords visibles, fraise quart-de-rond." />
      </div>
    </Section>
  );
}

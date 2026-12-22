import type { ReactNode } from 'react';
import type { CabinetParams } from '../core/models/cabinet';
import { defaultShape, type CabinetShape } from '../core/shapes';
import { NumberField, Section } from './fields';

/**
 * Formes du meuble, choisies avec des vignettes : on voit la forme avant de la choisir,
 * et seules les cotes utiles à la forme choisie s'affichent.
 */
export function ShapeSection({ params, setP }: { params: CabinetParams; setP: (patch: Partial<CabinetParams>) => void }) {
  const sh: CabinetShape = { ...defaultShape(), ...params.shape };
  const set = (patch: Partial<CabinetShape>) => setP({ shape: { ...sh, ...patch } });
  const canFeet = params.construction === 'sides-full';

  return (
    <Section title="Formes">
      <ShapeRow label="Côtés (vus de profil)">
        <ShapeCard on={sh.sideProfile === 'straight'} label="Droits" onClick={() => set({ sideProfile: 'straight' })}>
          <path d="M8 4h16v32H8z" />
        </ShapeCard>
        <ShapeCard on={sh.sideProfile === 'slanted'} label="Inclinés" onClick={() => set({ sideProfile: 'slanted' })}>
          <path d="M16 4h8v32H6z" />
        </ShapeCard>
        <ShapeCard on={sh.sideProfile === 'rounded'} label="Arrondis" onClick={() => set({ sideProfile: 'rounded' })}>
          <path d="M18 4h6v32H8V14A10 10 0 0 1 18 4z" />
        </ShapeCard>
      </ShapeRow>
      {sh.sideProfile === 'slanted' && (
        <div className="fields">
          <NumberField label="Profondeur en haut" value={sh.topDepth} onChange={(v) => set({ topDepth: v })} hint={`en bas : ${params.depth} mm`} />
        </div>
      )}
      {sh.sideProfile === 'rounded' && (
        <div className="fields">
          <NumberField label="Rayon de l'arrondi" value={sh.sideRadius} step={10} onChange={(v) => set({ sideRadius: v })} hint="coin avant du haut" />
        </div>
      )}

      <ShapeRow label="Avant des étagères (vu de dessus)">
        <ShapeCard on={sh.shelfFront === 'straight'} label="Droit" onClick={() => set({ shelfFront: 'straight' })}>
          <path d="M4 14h32v14H4z" />
        </ShapeCard>
        <ShapeCard on={sh.shelfFront === 'rounded'} label="Coins ronds" onClick={() => set({ shelfFront: 'rounded' })}>
          <path d="M4 28V20a6 6 0 0 1 6-6h20a6 6 0 0 1 6 6v8z" />
        </ShapeCard>
        <ShapeCard on={sh.shelfFront === 'bow'} label="Galbé" onClick={() => set({ shelfFront: 'bow' })}>
          <path d="M4 28V16Q20 6 36 16v12z" />
        </ShapeCard>
      </ShapeRow>
      {sh.shelfFront === 'rounded' && (
        <div className="fields">
          <NumberField label="Rayon des coins" value={sh.shelfRadius} step={5} onChange={(v) => set({ shelfRadius: v })} />
        </div>
      )}
      {sh.shelfFront === 'bow' && (
        <div className="fields">
          <NumberField label="Galbe au milieu" value={sh.shelfBow} step={5} onChange={(v) => set({ shelfBow: v })} hint="de combien le milieu avance" />
        </div>
      )}

      {canFeet && (
        <>
          <ShapeRow label="Socle">
            <ShapeCard on={params.plinthHeight === 0} label="Aucun" onClick={() => setP({ plinthHeight: 0 })}>
              <path d="M8 6h24v28H8z" />
            </ShapeCard>
            <ShapeCard on={params.plinthHeight > 0 && sh.base === 'plinth'} label="Plinthe" onClick={() => setP({ plinthHeight: params.plinthHeight || 80, shape: { ...sh, base: 'plinth' } })}>
              <path d="M8 6h24v22H8zM11 28h18v6H11z" />
            </ShapeCard>
            <ShapeCard on={params.plinthHeight > 0 && sh.base === 'arch'} label="Pieds en arc" onClick={() => setP({ plinthHeight: params.plinthHeight || 100, shape: { ...sh, base: 'arch' } })}>
              <path d="M8 6h24v28h-4Q20 22 12 34H8z" />
            </ShapeCard>
            <ShapeCard on={params.plinthHeight > 0 && sh.base === 'feet'} label="Pieds droits" onClick={() => setP({ plinthHeight: params.plinthHeight || 100, shape: { ...sh, base: 'feet' } })}>
              <path d="M8 6h24v28h-4v-6H12v6H8z" />
            </ShapeCard>
          </ShapeRow>
          {params.plinthHeight > 0 && (
            <div className="fields">
              <NumberField label="Hauteur du socle" value={params.plinthHeight} onChange={(v) => setP({ plinthHeight: v })} />
              {sh.base === 'plinth' ? (
                <NumberField label="Retrait plinthe" value={params.plinthSetback} onChange={(v) => setP({ plinthSetback: v })} />
              ) : (
                <NumberField label="Largeur des pieds" value={sh.footWidth} step={5} onChange={(v) => set({ footWidth: v })} />
              )}
            </div>
          )}
        </>
      )}

      <ShapeRow label="Arêtes">
        <ShapeCard on={sh.edgeRound === 0} label="Vives" onClick={() => set({ edgeRound: 0 })}>
          <path d="M8 8h24v24H8z" />
        </ShapeCard>
        {[2, 6, 10].map((r) => (
          <ShapeCard key={r} on={sh.edgeRound === r} label={`Arrondi ${r}`} onClick={() => set({ edgeRound: r })}>
            <rect x="8" y="8" width="24" height="24" rx={r / 1.4 + 1} />
          </ShapeCard>
        ))}
      </ShapeRow>

      {params.construction === 'top-over-sides' ? (
        <>
          <ShapeRow label="Coins du dessus (vus de dessus)">
            <ShapeCard on={!(sh.topRadius ?? 0)} label="Vifs" onClick={() => set({ topRadius: 0 })}>
              <path d="M6 12h28v18H6z" />
            </ShapeCard>
            {[30, 80, 150].map((r) => (
              <ShapeCard key={r} on={sh.topRadius === r} label={`R${r}`} onClick={() => set({ topRadius: r })}>
                <path d={`M6 30V${12 + r / 18}a${r / 18} ${r / 18} 0 0 1 ${r / 18} -${r / 18}h${28 - (2 * r) / 18}a${r / 18} ${r / 18} 0 0 1 ${r / 18} ${r / 18}V30z`} />
              </ShapeCard>
            ))}
          </ShapeRow>
          {(sh.topRadius ?? 0) > 0 && (
            <div className="fields">
              <NumberField label="Rayon des coins" value={sh.topRadius ?? 0} step={5} onChange={(v) => set({ topRadius: v })} />
            </div>
          )}
        </>
      ) : (
        <p className="muted small">Pour arrondir les coins du dessus, choisis « Dessus qui couvre » dans Assemblage et réglages fins.</p>
      )}
    </Section>
  );
}

export function ShapeRow(props: { label: string; children: ReactNode }) {
  return (
    <div className="shape-row">
      <span className="shape-row-label">{props.label}</span>
      <div className="shape-cards" role="radiogroup" aria-label={props.label}>
        {props.children}
      </div>
    </div>
  );
}

export function ShapeCard(props: { on: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={props.on} className={`shape-card ${props.on ? 'on' : ''}`} onClick={props.onClick}>
      <svg viewBox="0 0 40 40" aria-hidden>
        {props.children}
      </svg>
      <span>{props.label}</span>
    </button>
  );
}

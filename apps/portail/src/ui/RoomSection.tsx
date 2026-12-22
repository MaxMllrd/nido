import type { CabinetParams } from '../core/models/cabinet';
import type { Niche } from '../core/niche';
import { NumberField, Section, SelectField, Toggle } from './fields';

/**
 * Adapter le meuble à la pièce : plafond en pente (sous-pente) et plinthe le long du mur.
 * En mode niche, la pente vient des deux hauteurs mesurées.
 */
export function RoomSection(props: { params: CabinetParams; setP: (patch: Partial<CabinetParams>) => void; useNiche: boolean; niche: Niche; setN: (patch: Partial<Niche>) => void }) {
  const { params: p, setP, useNiche, niche, setN } = props;
  const slopeOn = useNiche ? !!niche.followSlope : !!p.slope;
  const skirtOn = !!p.wallSkirting;

  return (
    <Section title="Adapter à la pièce">
      <Toggle
        label="Plafond en pente (sous-pente)"
        checked={slopeOn}
        onChange={(v) => {
          if (useNiche) setN({ followSlope: v });
          else setP(v ? { slope: { low: 'right', height: Math.round(p.height * 0.55) }, construction: 'sides-full' } : { slope: undefined });
        }}
      />
      {slopeOn && useNiche && (
        <p className="muted small">
          Le meuble suit les deux hauteurs de la niche : {niche.heightLeft} mm à gauche, {niche.heightRight} mm à droite (moins le jeu en haut).
        </p>
      )}
      {slopeOn && !useNiche && p.slope && (
        <div className="fields">
          <SelectField
            label="Côté bas"
            value={p.slope.low}
            onChange={(v) => setP({ slope: { ...p.slope!, low: v } })}
            options={[
              { value: 'left', label: 'À gauche' },
              { value: 'right', label: 'À droite' },
            ]}
          />
          <NumberField label="Hauteur côté bas" value={p.slope.height} step={10} onChange={(v) => setP({ slope: { ...p.slope!, height: v } })} hint={`côté haut : ${p.height} mm`} />
        </div>
      )}
      <Toggle label="Plinthe le long du mur (encoche à l'arrière des côtés)" checked={skirtOn} onChange={(v) => setP({ wallSkirting: v ? { height: 80, depth: 15 } : undefined })} />
      {skirtOn && p.wallSkirting && (
        <div className="fields">
          <NumberField label="Hauteur de la plinthe" value={p.wallSkirting.height} step={5} onChange={(v) => setP({ wallSkirting: { ...p.wallSkirting!, height: v } })} />
          <NumberField label="Épaisseur" value={p.wallSkirting.depth} onChange={(v) => setP({ wallSkirting: { ...p.wallSkirting!, depth: v } })} />
        </div>
      )}
      {skirtOn && p.wallSkirting && p.wallSkirting.height > p.plinthHeight && (
        <div className="chip-row">
          <span className="muted small">Le meuble doit être surélevé au-dessus de la plinthe :</span>
          <button type="button" className="small" onClick={() => setP({ plinthHeight: Math.ceil(p.wallSkirting!.height / 10) * 10, construction: 'sides-full' })}>
            Ajouter un socle de {Math.ceil(p.wallSkirting.height / 10) * 10} mm
          </button>
        </div>
      )}
    </Section>
  );
}

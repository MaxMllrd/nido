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
        label="Plafond en pente (sous-pente, mansarde)"
        checked={slopeOn}
        onChange={(v) => {
          if (useNiche) setN({ followSlope: v });
          else setP(v ? { slope: { low: 'right', height: Math.round(p.height * 0.55) }, construction: 'sides-full', corner: undefined } : { slope: undefined });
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
              { value: 'back', label: 'Au fond (mansarde)' },
            ]}
          />
          <NumberField
            label={p.slope.low === 'back' ? 'Hauteur au fond' : 'Hauteur côté bas'}
            value={p.slope.height}
            step={10}
            onChange={(v) => setP({ slope: { ...p.slope!, height: v } })}
            hint={p.slope.low === 'back' ? `devant : ${p.height} mm (la hauteur du meuble)` : `côté haut : ${p.height} mm`}
          />
        </div>
      )}
      <Toggle
        label="Meuble d'angle (en L, dans le coin de la pièce)"
        checked={!!p.corner}
        onChange={(v) => setP(v ? { corner: { side: 'right', width: Math.max(600, Math.round(p.width * 0.6 / 10) * 10) }, slope: undefined } : { corner: undefined })}
      />
      {p.corner && (
        <>
          <div className="fields">
            <SelectField
              label="Retour"
              value={p.corner.side}
              onChange={(v) => setP({ corner: { ...p.corner!, side: v } })}
              options={[
                { value: 'right', label: 'Le long du mur de droite' },
                { value: 'left', label: 'Le long du mur de gauche' },
              ]}
            />
            <NumberField label="Longueur du retour" value={p.corner.width} step={10} onChange={(v) => setP({ corner: { ...p.corner!, width: v } })} hint="depuis la façade de l'aile du fond" />
            <NumberField label="Profondeur du retour" value={p.corner.depth || p.depth} onChange={(v) => setP({ corner: { ...p.corner!, depth: v === p.depth ? undefined : v } })} />
          </div>
          <p className="muted small">L'aile du fond (A) garde les réglages du meuble ; le retour (B) reprend le bois, les étagères et les façades de sa première colonne. La 3D montre les deux ailes.</p>
        </>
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

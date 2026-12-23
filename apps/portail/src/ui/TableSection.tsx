import { closestThickness } from '../core/materials';
import type { CabinetParams } from '../core/models/cabinet';
import { defaultTableParams, TABLE_DEFAULTS, type FurnitureKind, type TableParams } from '../core/models/table';
import type { Material } from '../core/types';
import { NumberField, Section, Segmented, SelectField, ThicknessField, Toggle } from './fields';

type SetP = (patch: Partial<CabinetParams>) => void;
type TableKind = Exclude<FurnitureKind, 'caisson'>;

const KIND_HINT: Record<TableKind, string> = {
  table: 'Plateau sur quatre pieds reliés par des ceintures.',
  banc: 'Plateau étroit sur deux pieds pleins en arche, ou sur quatre pieds.',
  etabli: "Plateau épais en deux couches, gros pieds et tablette basse qui l'alourdit.",
};

/** Change de sorte de meuble en reprenant des cotes et des réglages adaptés. */
export function kindPatch(kind: FurnitureKind, p: CabinetParams): Partial<CabinetParams> {
  if (kind === 'caisson') return { kind: 'caisson' };
  const d = TABLE_DEFAULTS[kind];
  return { kind, width: d.width, height: d.height, depth: d.depth, table: { ...d.table }, plinthHeight: 0, carcassThickness: Math.max(p.carcassThickness, 18) };
}

/** Sorte de meuble : caisson ou meuble à piètement. */
export function KindSwitch({ params: p, setP }: { params: CabinetParams; setP: SetP }) {
  return (
    <Section title="Sorte de meuble">
      <Segmented
        value={p.kind ?? 'caisson'}
        onChange={(k) => setP(kindPatch(k, p))}
        options={[
          { value: 'caisson', label: 'Caisson' },
          { value: 'table', label: 'Table' },
          { value: 'banc', label: 'Banc' },
          { value: 'etabli', label: 'Établi' },
        ]}
      />
    </Section>
  );
}

/** Réglages d'une table, d'un banc ou d'un établi. */
export function TableSection({ params: p, setP, materials, simple }: { params: CabinetParams; setP: SetP; materials: Material[]; simple: boolean }) {
  const kind = (p.kind ?? 'table') as TableKind;
  const t: TableParams = { ...defaultTableParams(kind), ...p.table };
  const setT = (patch: Partial<TableParams>) => setP({ table: { ...t, ...patch } });
  const byId = (id: string) => materials.find((m) => m.id === id);
  const mat = byId(p.carcassMaterialId);
  return (
    <>
      <Section title="Bois">
        <div className="fields fields-wood">
          <SelectField
            label="Matériau"
            value={p.carcassMaterialId}
            onChange={(v) => setP({ carcassMaterialId: v, carcassThickness: closestThickness(byId(v), p.carcassThickness) })}
            options={materials.map((m) => ({ value: m.id, label: m.name }))}
          />
          <ThicknessField label="Épaisseur" material={mat} value={p.carcassThickness} onChange={(v) => setP({ carcassThickness: v })} />
        </div>
        <Toggle label="Chant sur les bords visibles" checked={p.edgeBandFront} onChange={(v) => setP({ edgeBandFront: v })} />
      </Section>
      <Section title="Piètement">
        <p className="muted small">{KIND_HINT[kind]}</p>
        <Segmented
          value={t.legStyle}
          onChange={(v) => setT({ legStyle: v })}
          options={[
            { value: 'square', label: 'Quatre pieds carrés' },
            { value: 'panel', label: 'Deux pieds pleins' },
          ]}
        />
        <div className="fields">
          {t.legStyle === 'square' && <NumberField label="Section des pieds" value={t.legSize} step={p.carcassThickness} onChange={(v) => setT({ legSize: v })} hint={`${Math.max(2, Math.round(t.legSize / p.carcassThickness))} lames de ${p.carcassThickness} mm collées`} />}
          <NumberField label="Débord du plateau" value={t.overhang} onChange={(v) => setT({ overhang: v })} />
          {!simple && <NumberField label={t.legStyle === 'square' ? 'Hauteur des ceintures' : 'Hauteur de la traverse'} value={t.apronHeight} step={5} onChange={(v) => setT({ apronHeight: v })} />}
          {!simple && t.legStyle === 'square' && <NumberField label="Retrait des ceintures" value={t.apronSetback} onChange={(v) => setT({ apronSetback: v })} hint="depuis la face des pieds" />}
        </div>
        <Toggle label="Plateau en deux épaisseurs collées" checked={t.topLayers === 2} onChange={(v) => setT({ topLayers: v ? 2 : 1 })} />
        <Toggle label="Tablette basse" checked={t.lowerShelf} onChange={(v) => setT({ lowerShelf: v })} />
        {t.lowerShelf && !simple && (
          <div className="fields">
            <NumberField label="Hauteur de la tablette" value={t.lowerShelfHeight} step={10} onChange={(v) => setT({ lowerShelfHeight: v })} hint="dessus, depuis le sol" />
          </div>
        )}
        {!simple && (
          <SelectField
            label="Assemblage des ceintures"
            value={p.joinery === 'confirmat' ? 'screws' : p.joinery}
            onChange={(v) => setP({ joinery: v })}
            options={[
              { value: 'screws', label: 'Vis de poche' },
              { value: 'dowels', label: 'Tourillons' },
              { value: 'domino', label: 'Dominos' },
            ]}
          />
        )}
      </Section>
    </>
  );
}

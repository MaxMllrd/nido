import { closestThickness } from '../core/materials';
import { SAME, type CabinetParams } from '../core/models/cabinet';
import type { FrontsPlan } from '../core/models/fronts';
import { applyBase, applyStyle, baseOf, PRESETS, styleOf, type SimpleBase, type SimpleStyle } from '../core/presets';
import type { Material } from '../core/types';
import { NumberField, Section, SelectField, ThicknessField } from './fields';
import { FrontsSection } from './FrontsSection';
import { ShapeCard, ShapeRow } from './ShapeSection';

type SetP = (patch: Partial<CabinetParams>) => void;

/** Vignettes des modèles (silhouette de face). */
const PRESET_ICONS: Record<string, string> = {
  bibliotheque: 'M10 4h20v32H10zM10 12h20M10 20h20M10 28h20M20 4v32',
  commode: 'M6 12h28v22H6zM6 18h28M6 24h28M6 29h28M17 15h6M17 21h6M17 26.5h6M17 31.5h6M8 34v3M32 34v3',
  buffet: 'M3 14h34v18H3zM14 14v18M26 14v18M14 20h12M14 26h12M11 21v4M29 21v4M5 32v3M35 32v3',
  armoire: 'M9 3h22v34H9zM20 3v34M17 18v5M23 18v5',
  'meuble-tv': 'M2 20h36v10H2zM14 20v10M26 20v10M14 25h12M5 30v5M35 30v5',
  chevet: 'M11 12h18v18H11zM11 19h18M17 15.5h6M13 30v6M27 30v6',
  dressing: 'M3 4h34v32H3zM14 4v32M26 4v32M3 10h11M26 10h11M5 12h7M28 12h7M14 12h12M14 18h12M14 24h12M14 30h12',
  angle: 'M3 10h22v14H3zM25 10l10 6v14l-10-6zM10 10v14M18 10v14M3 24l10 6h22',
  table: 'M3 14h34v3H3zM6 17v19M34 17v19M8 17h24v3H8z',
  banc: 'M3 20h34v3H3zM7 23v12M33 23v12M7 35h3M30 35h3M10 23h20',
  etabli: 'M2 12h36v5H2zM5 17v19M35 17v19M5 30h30v2H5z',
};

function Presets({ params, setP }: { params: CabinetParams; setP: SetP }) {
  // Un modèle est « choisi » tant que ses cotes principales n'ont pas bougé.
  const current = PRESETS.find((x) => (x.params.kind ?? 'caisson') === (params.kind ?? 'caisson') && x.params.width === params.width && x.params.height === params.height && x.params.depth === params.depth && (x.params.kind !== 'caisson' || x.params.dividers === params.dividers));
  return (
    <Section title="Quel meuble ?">
      <ShapeRow label="Pars d'un modèle, puis mets tes cotes">
        {PRESETS.map((pr) => (
          <ShapeCard key={pr.id} on={current?.id === pr.id} label={pr.label} onClick={() => setP(pr.params)}>
            <path d={PRESET_ICONS[pr.id]} fill="none" strokeWidth={1.6} />
          </ShapeCard>
        ))}
      </ShapeRow>
      {current && <p className="muted small">{current.hint}. Change les cotes ci-dessous : tout le reste suit.</p>}
    </Section>
  );
}

function Rest({ params: p, setP, materials, plan }: { params: CabinetParams; setP: SetP; materials: Material[]; plan?: FrontsPlan }) {
  const byId = (id: string) => materials.find((m) => m.id === id);
  const mat = byId(p.carcassMaterialId);
  const style = styleOf(p.shape);
  const base = baseOf(p);
    const hasFronts = !!p.fronts?.columns.some((c) => c && c.kind !== 'open');
  const setStyle = (s: SimpleStyle) => setP({ shape: applyStyle(p.shape, s, p.depth, hasFronts) });
  const setBase = (b: SimpleBase) => setP(applyBase(p, b));

  return (
    <>
      <Section title="Bois">
        <div className="fields fields-wood">
          <SelectField
            label="Matériau"
            value={p.carcassMaterialId}
            // En mode simple, les étagères suivent le meuble.
            onChange={(v) => setP({ carcassMaterialId: v, carcassThickness: closestThickness(byId(v), p.carcassThickness), shelfMaterialId: SAME, shelfThickness: 0 })}
            options={materials.map((m) => ({ value: m.id, label: m.name }))}
          />
          <ThicknessField label="Épaisseur" material={mat} value={p.carcassThickness} onChange={(v) => setP({ carcassThickness: v })} />
        </div>
      </Section>

      <Section title="Rangement">
        <div className="fields">
          <NumberField label="Colonnes" unit="" value={Math.max(0, Math.floor(p.dividers)) + 1} onChange={(v) => setP({ dividers: Math.max(0, Math.min(9, Math.round(v) - 1)), columns: undefined })} />
          <NumberField label="Étagères par colonne" unit="" value={p.shelvesPerColumn} onChange={(v) => setP({ shelvesPerColumn: Math.max(0, Math.round(v)), columns: undefined })} />
        </div>
      </Section>

      <FrontsSection params={p} setP={setP} plan={plan} simple />

      <Section title="Style">
        <ShapeRow label="Forme">
          <ShapeCard on={style === 'classic'} label="Classique" onClick={() => setStyle('classic')}>
            <path d="M10 4h20v32H10z" />
          </ShapeCard>
          <ShapeCard on={style === 'soft'} label="Arrondi" onClick={() => setStyle('soft')}>
            <path d="M10 36V12a8 8 0 0 1 8-8h4a8 8 0 0 1 8 8v24z" />
          </ShapeCard>
          <ShapeCard on={style === 'slanted'} label="Incliné" onClick={() => setStyle('slanted')}>
            <path d="M16 4h14v32H8z" />
          </ShapeCard>
        </ShapeRow>
        <ShapeRow label="Pieds">
          <ShapeCard on={base === 'floor'} label="Au sol" onClick={() => setBase('floor')}>
            <path d="M8 6h24v28H8z" />
          </ShapeCard>
          <ShapeCard on={base === 'plinth'} label="Socle" onClick={() => setBase('plinth')}>
            <path d="M8 6h24v22H8zM11 28h18v6H11z" />
          </ShapeCard>
          <ShapeCard on={base === 'feet'} label="Pieds" onClick={() => setBase('feet')}>
            <path d="M8 6h24v28h-4v-6H12v6H8z" />
          </ShapeCard>
        </ShapeRow>
        {style === 'soft' && hasFronts && <p className="muted small">Avec des portes ou des tiroirs, les côtés restent droits : l'arrondi passe par les arêtes et les étagères.</p>}
        <p className="muted small">Pour la position de chaque étagère, la largeur de chaque colonne, la hauteur de chaque tiroir ou d'autres formes, passe en mode complet.</p>
      </Section>
    </>
  );
}

export const SimpleSections = { Presets, Rest };

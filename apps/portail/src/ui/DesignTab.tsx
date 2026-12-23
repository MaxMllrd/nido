import { closestThickness } from '../core/materials';
import { SAME, type CabinetParams } from '../core/models/cabinet';
import type { Niche } from '../core/niche';
import type { Project, ProjectResult } from '../core/project';
import type { Material } from '../core/types';
import { Drawing } from './Drawing';
import { FrontEditor } from './FrontEditor';
import { fmtEur, foldAll, NumberField, Section, Segmented, SelectField, ThicknessField, Toggle } from './fields';
import { Warnings } from './Warnings';
import { ShapeSection } from './ShapeSection';
import { RoundingSection } from './RoundingSection';
import { FrontsSection } from './FrontsSection';
import { ColumnsSection } from './ColumnsSection';
import { SimpleSections } from './SimpleSections';
import { RoomSection } from './RoomSection';
import { KindSwitch, TableSection } from './TableSection';
import { Viewer3DLazy } from './Viewer3DLazy';
import { useState } from 'react';

type DesignLevel = 'simple' | 'complet';
/** Mode de conception choisi sur cet appareil. */
const LEVEL_KEY = 'diay.conception';

export function DesignTab(props: {
  project: Project;
  result: ProjectResult;
  materials: Material[];
  update: (fn: (p: Project) => Project) => void;
}) {
  const { project, result, materials, update } = props;
  const p = project.model.params;
  const n = project.niche;
  const setP = (patch: Partial<CabinetParams>) => update((pr) => ({ ...pr, model: { ...pr.model, params: { ...pr.model.params, ...patch } } }));
  const setN = (patch: Partial<Niche>) => update((pr) => ({ ...pr, niche: { ...pr.niche, ...patch } }));
  const out = result.design.outer;
  const byId = (id: string) => materials.find((m) => m.id === id);

  const carcassMat = byId(p.carcassMaterialId);
  const shelfMatId = p.shelfMaterialId === SAME ? p.carcassMaterialId : p.shelfMaterialId;
  const shelfMat = byId(shelfMatId);
  const backMat = byId(p.backMaterialId);
  const matOptions = materials.map((m) => ({ value: m.id, label: m.name }));
  const backOptions = materials.filter((m) => m.thicknesses.some((t) => t.thickness <= 10)).map((m) => ({ value: m.id, label: m.name }));

  const [preview, setPreview] = useState<'front' | 'side' | '3d'>('front');
  const [level, setLevelState] = useState<DesignLevel>(() => (localStorage.getItem(LEVEL_KEY) === 'complet' ? 'complet' : 'simple'));
  const setLevel = (v: DesignLevel) => {
    localStorage.setItem(LEVEL_KEY, v);
    setLevelState(v);
  };
  const simple = level === 'simple';
  const isTable = !!p.kind && p.kind !== 'caisson';
  const sheets = [...result.nesting.values()].reduce((a, r) => a + r.sheets.length, 0);
  const pieces = result.design.parts.reduce((a, x) => a + x.quantity, 0);

  return (
    <div className="design">
      <div className="design-form">
        <div className="level-switch">
          <Segmented
            value={level}
            onChange={setLevel}
            options={[
              { value: 'simple', label: 'Mode simple' },
              { value: 'complet', label: 'Mode complet' },
            ]}
          />
          <span className="muted small">
            {simple ? 'Un modèle, tes cotes, quelques choix : dIAy règle le reste.' : 'Chaque colonne, étagère, tiroir et forme se règle à la main.'}
          </span>
          <span className="fold-all">
            <button type="button" className="link" onClick={() => foldAll(true)}>
              Tout replier
            </button>
            <button type="button" className="link" onClick={() => foldAll(false)}>
              Tout déplier
            </button>
          </span>
        </div>

        {simple ? <SimpleSections.Presets params={p} setP={setP} /> : <KindSwitch params={p} setP={setP} />}

        <Section title="Dimensions">
          {!isTable && <Segmented
            value={project.useNiche ? 'niche' : 'size'}
            onChange={(v) => update((pr) => ({ ...pr, useNiche: v === 'niche' }))}
            options={[
              { value: 'size', label: 'Cotes du meuble' },
              { value: 'niche', label: 'Remplir une niche' },
            ]}
          />}
          {project.useNiche && !isTable ? (
            <>
              <p className="muted small">Mesure en haut, au milieu et en bas : les murs sont rarement d'équerre. Le meuble prend la plus petite cote moins le jeu.</p>
              <div className="fields">
                <NumberField label="Largeur en haut" value={n.widthTop} onChange={(v) => setN({ widthTop: v })} />
                <NumberField label="Largeur au milieu" value={n.widthMiddle} onChange={(v) => setN({ widthMiddle: v })} />
                <NumberField label="Largeur en bas" value={n.widthBottom} onChange={(v) => setN({ widthBottom: v })} />
                <NumberField label="Hauteur à gauche" value={n.heightLeft} onChange={(v) => setN({ heightLeft: v })} />
                <NumberField label="Hauteur à droite" value={n.heightRight} onChange={(v) => setN({ heightRight: v })} />
                <NumberField label="Profondeur niche" value={n.depth} onChange={(v) => setN({ depth: v })} />
                <NumberField label="Jeu sur les côtés" value={n.sideClearance} onChange={(v) => setN({ sideClearance: v })} />
                <NumberField label="Jeu en haut" value={n.topClearance} onChange={(v) => setN({ topClearance: v })} />
                <NumberField label="Profondeur meuble" value={p.depth} onChange={(v) => setP({ depth: v })} />
              </div>
            </>
          ) : (
            <div className="fields fields-3">
              <NumberField label="Largeur" value={p.width} onChange={(v) => setP({ width: v })} />
              <NumberField label="Hauteur" value={p.height} onChange={(v) => setP({ height: v })} />
              <NumberField label="Profondeur" value={p.depth} onChange={(v) => setP({ depth: v })} />
            </div>
          )}
        </Section>

        {isTable ? (
          <TableSection params={p} setP={setP} materials={materials} simple={simple} />
        ) : (
        <>
        <RoomSection params={p} setP={setP} useNiche={project.useNiche} niche={n} setN={setN} />

        {simple ? (
          <>
            <SimpleSections.Rest params={p} setP={setP} materials={materials} plan={result.design.layout?.fronts} />
            <RoundingSection params={p} setP={setP} simple />
          </>
        ) : (
          <>
          <ColumnsSection params={p} setP={setP} layout={result.design.layout} />

          <FrontsSection params={p} setP={setP} plan={result.design.layout?.fronts} />

          <Section title="Planches">
            <div className="mat-grid">
              <span className="mat-label">Meuble</span>
              <SelectField
                label="Matériau"
                value={p.carcassMaterialId}
                onChange={(v) => setP({ carcassMaterialId: v, carcassThickness: closestThickness(byId(v), p.carcassThickness) })}
                options={matOptions}
              />
              <ThicknessField label="Épaisseur" material={carcassMat} value={p.carcassThickness} onChange={(v) => setP({ carcassThickness: v })} />

              <span className="mat-label">Étagères</span>
              <SelectField
                label="Matériau"
                value={p.shelfMaterialId}
                onChange={(v) => setP({ shelfMaterialId: v, shelfThickness: v !== SAME && p.shelfThickness && byId(v)?.thicknesses.some((t) => t.thickness === p.shelfThickness) ? p.shelfThickness : 0 })}
                options={[{ value: SAME, label: `Comme le meuble (${carcassMat?.name ?? '?'})` }, ...matOptions]}
              />
              <ThicknessField
                label="Épaisseur"
                material={shelfMat}
                value={p.shelfThickness}
                sameLabel={`Comme le meuble (${p.carcassThickness} mm)`}
                onChange={(v) => setP({ shelfThickness: v })}
              />

              <span className="mat-label">Fond</span>
              <SelectField
                label="Montage"
                value={p.back}
                onChange={(v) => setP({ back: v })}
                options={[
                  { value: 'rabbet', label: 'En feuillure' },
                  { value: 'groove', label: 'En rainure' },
                  { value: 'surface', label: 'Vissé derrière' },
                  { value: 'none', label: 'Sans fond' },
                ]}
              />
              {p.back !== 'none' ? (
                <div className="pair">
                  <SelectField label="Matériau" value={p.backMaterialId} onChange={(v) => setP({ backMaterialId: v, backThickness: closestThickness(byId(v), p.backThickness) })} options={backOptions} />
                  <ThicknessField label="Ép." material={backMat} value={p.backThickness} onChange={(v) => setP({ backThickness: v })} />
                </div>
              ) : (
                <span />
              )}
            </div>
            <Toggle label="Chant sur les bords visibles en façade" checked={p.edgeBandFront} onChange={(v) => setP({ edgeBandFront: v })} />
          </Section>

          <ShapeSection params={p} setP={setP} />

          <RoundingSection params={p} setP={setP} simple={false} />

          <details className="card advanced">
            <summary>Assemblage et réglages fins</summary>
            <div className="fields">
              <SelectField
                label="Construction"
                value={p.construction}
                onChange={(v) => setP({ construction: v })}
                options={[
                  { value: 'sides-full', label: 'Côtés qui englobent' },
                  { value: 'top-over-sides', label: 'Dessus qui couvre' },
                ]}
              />
              <SelectField
                label="Fixation du caisson"
                value={p.joinery}
                onChange={(v) => setP({ joinery: v })}
                options={[
                  { value: 'confirmat', label: 'Vis de confirmat' },
                  { value: 'screws', label: 'Vis bois' },
                  { value: 'dowels', label: 'Tourillons + colle' },
                  { value: 'domino', label: 'Lamelles + colle' },
                ]}
              />
              {(p.back === 'rabbet' || p.back === 'groove') && (
                <NumberField label={p.back === 'rabbet' ? 'Prof. feuillure' : 'Prof. rainure'} value={p.backEngagement} onChange={(v) => setP({ backEngagement: v })} />
              )}
              {p.back === 'groove' && <NumberField label="Rainure / arrière" value={p.grooveOffset} onChange={(v) => setP({ grooveOffset: v })} />}
              {(p.back === 'rabbet' || p.back === 'groove') && <NumberField label="Jeu du fond" value={p.backClearance} onChange={(v) => setP({ backClearance: v })} />}
              {p.shelfType === 'adjustable' && <NumberField label="Jeu étagère / côté" value={p.adjustableShelfClearance} step={0.5} onChange={(v) => setP({ adjustableShelfClearance: v })} />}
              {p.shelfType === 'fixed' && p.fixedShelfJoint === 'dado' && <NumberField label="Prof. rainure étagère" value={p.dadoDepth} onChange={(v) => setP({ dadoDepth: v })} />}
              <NumberField label="Retrait étagères" value={p.shelfSetback} onChange={(v) => setP({ shelfSetback: v })} />
            </div>
          </details>
          </>
        )}
        </>
        )}
      </div>

      <aside className="design-preview">
        <div className="card">
          <div className="summary">
            <div>
              <strong>
                {out.width} × {out.height} × {out.depth}
              </strong>
              <span>mm (L × H × P)</span>
            </div>
            <div>
              <strong>{pieces}</strong>
              <span>pièces</span>
            </div>
            <div>
              <strong>{sheets}</strong>
              <span>panneau{sheets > 1 ? 'x' : ''}</span>
            </div>
            <div>
              <strong>{fmtEur(result.shopping.total)}</strong>
              <span>estimé</span>
            </div>
          </div>
          <div className="preview-switch">
            <Segmented
              value={preview}
              onChange={setPreview}
              options={[
                { value: 'front', label: 'Face' },
                { value: 'side', label: 'Profil' },
                { value: '3d', label: '3D' },
              ]}
            />
          </div>
          {preview === 'front' && <FrontEditor design={result.design} params={p} setP={setP} />}
          {preview === 'side' && (
            <Drawing
              title="Profil"
              rects={result.design.section}
              width={out.depth}
              height={out.height}
              background="side"
              dims={[
                { dir: 'h', from: 0, to: out.depth, at: out.height + Math.max(out.depth, out.height) * 0.05 },
                { dir: 'v', from: 0, to: out.height, at: out.depth + Math.max(out.depth, out.height) * 0.05 },
              ]}
            />
          )}
          {preview === '3d' && <Viewer3DLazy design={result.design} name={project.name} />}
        </div>
        <Warnings warnings={result.warnings} />
      </aside>
    </div>
  );
}

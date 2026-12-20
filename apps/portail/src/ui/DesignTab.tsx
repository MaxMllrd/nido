import type { CabinetParams } from '../core/models/cabinet';
import type { Niche } from '../core/niche';
import type { Project, ProjectResult } from '../core/project';
import type { SheetMaterial } from '../core/types';
import { Drawing } from './Drawing';
import { NumberField, Section, SelectField, Toggle } from './fields';
import { Warnings } from './Warnings';

export function DesignTab(props: {
  project: Project;
  result: ProjectResult;
  materials: SheetMaterial[];
  update: (fn: (p: Project) => Project) => void;
}) {
  const { project, result, materials, update } = props;
  const p = project.model.params;
  const n = project.niche;
  const setP = (patch: Partial<CabinetParams>) => update((pr) => ({ ...pr, model: { ...pr.model, params: { ...pr.model.params, ...patch } } }));
  const setN = (patch: Partial<Niche>) => update((pr) => ({ ...pr, niche: { ...pr.niche, ...patch } }));
  const out = result.design.outer;

  const carcassOptions = materials.filter((m) => m.thickness >= 10).map((m) => ({ value: m.id, label: m.name.includes(`${m.thickness} mm`) ? m.name : `${m.name} (${m.thickness} mm)` }));
  const backOptions = materials.map((m) => ({ value: m.id, label: m.name }));

  return (
    <div className="grid-2">
      <div className="stack">
        <Section title="Dimensions du meuble">
          <div className="fields">
            <SelectField
              label="Je pars de…"
              value={project.useNiche ? 'niche' : 'size'}
              onChange={(v) => update((pr) => ({ ...pr, useNiche: v === 'niche' }))}
              options={[
                { value: 'size', label: 'Les cotes du meuble que je veux' },
                { value: 'niche', label: 'Un espace à remplir (niche entre deux murs)' },
              ]}
            />
          </div>
          {project.useNiche ? (
            <>
              <p className="muted">Mesure la largeur en haut, au milieu et en bas, et la hauteur à gauche et à droite : les murs sont rarement d'équerre. Le meuble prend la plus petite cote moins le jeu.</p>
              <div className="fields">
                <NumberField label="Largeur en haut" value={n.widthTop} onChange={(v) => setN({ widthTop: v })} />
                <NumberField label="Largeur au milieu" value={n.widthMiddle} onChange={(v) => setN({ widthMiddle: v })} />
                <NumberField label="Largeur en bas" value={n.widthBottom} onChange={(v) => setN({ widthBottom: v })} />
                <NumberField label="Hauteur à gauche" value={n.heightLeft} onChange={(v) => setN({ heightLeft: v })} />
                <NumberField label="Hauteur à droite" value={n.heightRight} onChange={(v) => setN({ heightRight: v })} />
                <NumberField label="Profondeur de la niche" value={n.depth} onChange={(v) => setN({ depth: v })} />
                <NumberField label="Jeu de chaque côté" value={n.sideClearance} onChange={(v) => setN({ sideClearance: v })} />
                <NumberField label="Jeu en haut" value={n.topClearance} onChange={(v) => setN({ topClearance: v })} />
              </div>
              {result.fit && result.fit.width > 0 && (
                <p className="result-line">
                  Meuble : <strong>{result.fit.width} × {result.fit.height} mm</strong> (L × H)
                </p>
              )}
              <div className="fields">
                <NumberField label="Profondeur du meuble" value={p.depth} onChange={(v) => setP({ depth: v })} />
              </div>
            </>
          ) : (
            <div className="fields">
              <NumberField label="Largeur" value={p.width} onChange={(v) => setP({ width: v })} />
              <NumberField label="Hauteur" value={p.height} onChange={(v) => setP({ height: v })} />
              <NumberField label="Profondeur" value={p.depth} onChange={(v) => setP({ depth: v })} />
            </div>
          )}
        </Section>

        <Section title="Planches">
          <div className="fields">
            <SelectField label="Planches du meuble" value={p.carcassMaterialId} onChange={(v) => setP({ carcassMaterialId: v })} options={carcassOptions} hint="Autre épaisseur ou autre bois : ajoute-le dans l'onglet Atelier." />
            <SelectField
              label="Montage du fond"
              value={p.back}
              onChange={(v) => setP({ back: v })}
              options={[
                { value: 'rabbet', label: 'En feuillure' },
                { value: 'groove', label: 'En rainure' },
                { value: 'surface', label: 'Vissé en applique' },
                { value: 'none', label: 'Sans fond' },
              ]}
            />
            {p.back !== 'none' && <SelectField label="Panneau du fond" value={p.backMaterialId} onChange={(v) => setP({ backMaterialId: v })} options={backOptions} />}
            {(p.back === 'rabbet' || p.back === 'groove') && (
              <NumberField label={p.back === 'rabbet' ? 'Profondeur de feuillure' : 'Profondeur de rainure'} value={p.backEngagement} onChange={(v) => setP({ backEngagement: v })} />
            )}
            {p.back === 'groove' && <NumberField label="Rainure à … de l'arrière" value={p.grooveOffset} onChange={(v) => setP({ grooveOffset: v })} />}
            {(p.back === 'rabbet' || p.back === 'groove') && <NumberField label="Jeu total du fond" value={p.backClearance} onChange={(v) => setP({ backClearance: v })} />}
            <Toggle label="Chant sur les bords en façade" checked={p.edgeBandFront} onChange={(v) => setP({ edgeBandFront: v })} />
          </div>
        </Section>

        <Section title="Assemblage">
          <div className="fields">
            <SelectField
              label="Construction"
              value={p.construction}
              onChange={(v) => setP({ construction: v })}
              options={[
                { value: 'sides-full', label: 'Les côtés englobent dessus et dessous' },
                { value: 'top-over-sides', label: 'Dessus et dessous couvrent les côtés' },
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
                { value: 'domino', label: 'Lamelles / dominos + colle' },
              ]}
            />
            {p.construction === 'sides-full' && <NumberField label="Hauteur du socle" value={p.plinthHeight} onChange={(v) => setP({ plinthHeight: v })} hint="0 = pas de socle" />}
            {p.construction === 'sides-full' && p.plinthHeight > 0 && <NumberField label="Retrait de la plinthe" value={p.plinthSetback} onChange={(v) => setP({ plinthSetback: v })} />}
          </div>
        </Section>

        <Section title="Intérieur">
          <div className="fields">
            <NumberField label="Montants verticaux" unit="" value={p.dividers} onChange={(v) => setP({ dividers: Math.max(0, Math.round(v)) })} />
            <NumberField label="Étagères par colonne" unit="" value={p.shelvesPerColumn} onChange={(v) => setP({ shelvesPerColumn: Math.max(0, Math.round(v)) })} />
            <SelectField
              label="Type d'étagère"
              value={p.shelfType}
              onChange={(v) => setP({ shelfType: v })}
              options={[
                { value: 'adjustable', label: 'Mobile sur taquets' },
                { value: 'fixed', label: 'Fixe' },
              ]}
            />
            {p.shelfType === 'fixed' ? (
              <SelectField
                label="Assemblage des étagères"
                value={p.fixedShelfJoint}
                onChange={(v) => setP({ fixedShelfJoint: v })}
                options={[
                  { value: 'butt', label: 'Bout à bout, vissé' },
                  { value: 'dado', label: 'En rainure' },
                ]}
              />
            ) : (
              <NumberField label="Jeu de chaque côté" value={p.adjustableShelfClearance} step={0.5} onChange={(v) => setP({ adjustableShelfClearance: v })} />
            )}
            {p.shelfType === 'fixed' && p.fixedShelfJoint === 'dado' && <NumberField label="Profondeur de rainure" value={p.dadoDepth} onChange={(v) => setP({ dadoDepth: v })} />}
            <NumberField label="Retrait des étagères" value={p.shelfSetback} onChange={(v) => setP({ shelfSetback: v })} />
          </div>
        </Section>
      </div>

      <div className="stack sticky">
        <Section title="Vue de face">
          <Drawing
            title="Vue de face"
            rects={result.design.elevation}
            width={out.width}
            height={out.height}
            dims={[
              { dir: 'h', from: 0, to: out.width, at: out.height + Math.max(out.width, out.height) * 0.05 },
              { dir: 'v', from: 0, to: out.height, at: -Math.max(out.width, out.height) * 0.05 },
            ]}
          />
          <p className="result-line center">
            {out.width} × {out.height} × {out.depth} mm
          </p>
        </Section>
        <Warnings warnings={result.warnings} />
      </div>
    </div>
  );
}

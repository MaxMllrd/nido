import type { NestedSheet } from '../core/nesting';
import type { Project, ProjectResult } from '../core/project';
import type { SheetMaterial } from '../core/types';
import { download, NumberField, Section } from './fields';
import { sheetDxf, sheetSvg } from '../core/exports';
import { slug } from './CutListTab';

const COLORS = ['#f2c48d', '#a8d5ba', '#9cc3e6', '#f4a6a6', '#c9b6e4', '#f7dc8c', '#b5e0dc', '#e8b8d0'];

export function NestingTab(props: { project: Project; result: ProjectResult; materials: SheetMaterial[]; update: (fn: (p: Project) => Project) => void }) {
  const { project, result, materials, update } = props;
  const partIds = result.design.parts.map((p) => p.id);
  const color = (id: string) => COLORS[partIds.indexOf(id) % COLORS.length];

  return (
    <div className="stack">
      <Section title="Réglages de coupe">
        <div className="fields">
          <NumberField label="Trait de scie" value={project.nesting.kerf} step={0.5} onChange={(v) => update((p) => ({ ...p, nesting: { ...p.nesting, kerf: v } }))} />
          <NumberField label="Délignage par bord" value={project.nesting.trim} onChange={(v) => update((p) => ({ ...p, nesting: { ...p.nesting, trim: v } }))} hint="Bande retirée pour avoir des bords nets" />
        </div>
        <p className="muted">Chaque panneau s'exporte en DXF ou en SVG, avec les contours et les perçages, pour une CNC ou une découpe laser.</p>
        <p className="muted">Coupes guillotine : chaque trait traverse le morceau de bout en bout, faisable à la scie sur table ou à la plongeante sur rail.</p>
      </Section>
      {[...result.nesting.entries()].map(([matId, res]) => {
        const mat = materials.find((m) => m.id === matId);
        return (
          <Section key={matId} title={mat?.name ?? matId} aside={<span className="badge">{res.sheets.length} panneau{res.sheets.length > 1 ? 'x' : ''} · chute {res.wastePercent} %</span>}>
            {mat?.hasGrain && <p className="muted">Sens du fil respecté : les pièces ne pivotent pas.</p>}
            {res.unplaced.length > 0 && <p className="warn warn-error">Pièces trop grandes pour ce panneau : {res.unplaced.map((u) => u.name).join(', ')}</p>}
            <div className="sheets">
              {res.sheets.map((s, i) => (
                <div key={i}>
                  <SheetView sheet={s} index={i} color={color} />
                  <div className="actions no-print sheet-exports">
                    <button onClick={() => download(`${slug(project.name)}-${slug(mat?.name ?? matId)}-panneau-${i + 1}.dxf`, sheetDxf(s, result.design.parts, result.drillings), 'application/dxf')}>DXF</button>
                    <button onClick={() => download(`${slug(project.name)}-${slug(mat?.name ?? matId)}-panneau-${i + 1}.svg`, sheetSvg(s, result.design.parts, result.drillings), 'image/svg+xml')}>SVG</button>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        );
      })}
    </div>
  );
}

function SheetView({ sheet, index, color }: { sheet: NestedSheet; index: number; color: (id: string) => string }) {
  const font = Math.min(sheet.length, sheet.width) * 0.045;
  return (
    <figure className="sheet">
      <svg viewBox={`0 0 ${sheet.length} ${sheet.width}`} role="img" aria-label={`Panneau ${index + 1}`}>
        <rect x={0} y={0} width={sheet.length} height={sheet.width} fill="#eee" stroke="#999" strokeWidth={4} />
        {sheet.placements.map((p, i) => {
          const small = Math.min(p.dx, p.dy) < font * 2.2;
          const vertical = p.dy > p.dx * 1.4;
          const cx = p.x + p.dx / 2;
          const cy = p.y + p.dy / 2;
          return (
            <g key={i}>
              <rect x={p.x} y={p.y} width={p.dx} height={p.dy} fill={color(p.partId)} stroke="#555" strokeWidth={3} />
              {!small && (
                <text x={cx} y={cy} fontSize={font} textAnchor="middle" dominantBaseline="middle" transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>
                  {p.partId} {p.name} {vertical ? `${p.dy}×${p.dx}` : `${p.dx}×${p.dy}`}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption>
        Panneau {index + 1} ({sheet.label}) : rempli à {Math.round(sheet.utilization * 100)} %
      </figcaption>
    </figure>
  );
}

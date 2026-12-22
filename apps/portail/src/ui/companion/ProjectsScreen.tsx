import { useState } from 'react';
import { Viewer3DLazy } from '../Viewer3DLazy';
import { SAME } from '../../core/models/cabinet';
import type { Project, ProjectProgress, ProjectResult } from '../../core/project';
import type { Workshop } from '../../storage/repository';
import { Drawing } from '../Drawing';
import { fmtEur } from '../fields';
import { Check, Group, IosSegmented, NavBar, ProgressRing, Row } from './ios';
import { emptyProgress } from './Companion';

export function ProjectsScreen(props: {
  projects: Project[];
  workshop: Workshop;
  open: Project | null;
  result: ProjectResult | null;
  onOpen: (id: string) => void;
  onBack: () => void;
  setProgress: (id: string, fn: (p: ProjectProgress) => ProjectProgress) => void;
  onNew: () => void;
  openInDesigner: (id: string) => void;
  onShop: (id: string) => void;
}) {
  if (props.open && props.result) return <ProjectDetail {...props} project={props.open} result={props.result} />;
  const matName = (id: string) => props.workshop.materials.find((m) => m.id === id)?.name ?? id;

  return (
    <>
      <NavBar
        title="Projets"
        right={
          <button className="ios-icon-btn" aria-label="Nouveau projet" onClick={props.onNew}>
            +
          </button>
        }
      />
      <Group>
        {props.projects.map((p) => {
          const prm = p.model.params;
          const w = p.useNiche ? Math.min(p.niche.widthTop, p.niche.widthMiddle, p.niche.widthBottom) : prm.width;
          const h = p.useNiche ? Math.min(p.niche.heightLeft, p.niche.heightRight) : prm.height;
          const pr = p.progress ?? emptyProgress();
          const done = pr.cut.length + pr.steps.length;
          return (
            <Row
              key={p.id}
              onClick={() => props.onOpen(p.id)}
              chevron
              left={<span className="ios-thumb">{p.name.slice(0, 1).toUpperCase()}</span>}
              title={p.name}
              subtitle={`${w} × ${h} × ${prm.depth} · ${matName(prm.carcassMaterialId)} ${prm.carcassThickness} mm${done ? ' · en cours' : ''}`}
            />
          );
        })}
      </Group>
      <p className="ios-hint">Pour créer ou modifier un meuble en détail, le mode conception s'ouvre depuis chaque projet.</p>
    </>
  );
}

function ProjectDetail(props: {
  project: Project;
  result: ProjectResult;
  workshop: Workshop;
  onBack: () => void;
  setProgress: (id: string, fn: (p: ProjectProgress) => ProjectProgress) => void;
  openInDesigner: (id: string) => void;
  onShop: (id: string) => void;
}) {
  const { project, result } = props;
  const [view, setView] = useState<'cut' | 'build' | 'plan' | '3d'>('cut');
  const pr = project.progress ?? emptyProgress();
  const out = result.design.outer;
  const p = project.model.params;
  const matName = (id: string) => props.workshop.materials.find((m) => m.id === id)?.name ?? id;
  const toggle = (key: 'cut' | 'steps', value: string | number) =>
    props.setProgress(project.id, (cur) => {
      const list = cur[key] as (string | number)[];
      return { ...cur, [key]: list.includes(value) ? list.filter((x) => x !== value) : [...list, value] };
    });

  const cutTotal = result.design.parts.length;
  const stepTotal = result.guide.steps.length;
  const progress = cutTotal + stepTotal ? (pr.cut.filter((id) => result.design.parts.some((x) => x.id === id)).length + pr.steps.filter((i) => i < stepTotal).length) / (cutTotal + stepTotal) : 0;
  const sheets = [...result.nesting.values()].reduce((a, r) => a + r.sheets.length, 0);

  return (
    <>
      <NavBar title={project.name} back={{ label: 'Projets', onClick: props.onBack }} />
      <div className="ios-card hero">
        <div className="hero-drawing">
          <Drawing title="Vue de face" rects={result.design.elevation} width={out.width} height={out.height} dims={[]} />
        </div>
        <div className="hero-info">
          <div className="hero-dims">
            {out.width} × {out.height} × {out.depth}
            <small> mm</small>
          </div>
          <div className="hero-mat">
            {matName(p.carcassMaterialId)} {p.carcassThickness} mm
            {p.shelfMaterialId !== SAME || p.shelfThickness ? ` · étagères ${matName(p.shelfMaterialId === SAME ? p.carcassMaterialId : p.shelfMaterialId)} ${p.shelfThickness || p.carcassThickness} mm` : ''}
          </div>
          <div className="hero-meta">
            <span>{result.design.parts.reduce((a, x) => a + x.quantity, 0)} pièces</span>
            <span>{sheets} panneau{sheets > 1 ? 'x' : ''}</span>
            <span>{fmtEur(result.shopping.total)}</span>
          </div>
          <div className="hero-progress">
            <ProgressRing value={progress} />
            <span>avancement</span>
          </div>
        </div>
      </div>

      <div className="ios-pad">
        <IosSegmented
          value={view}
          onChange={setView}
          options={[
            { value: 'cut', label: 'Débit' },
            { value: 'build', label: 'Montage' },
            { value: 'plan', label: 'Plan' },
            { value: '3d', label: '3D' },
          ]}
        />
      </div>

      {view === 'cut' && (
        <Group title="Pièces à couper" footer="Coche chaque pièce une fois coupée. Longueur dans le sens du fil.">
          {result.cutList.rows.map(({ part, materialName }) => {
            const done = pr.cut.includes(part.id);
            return (
              <Row
                key={part.id}
                className={done ? 'done' : ''}
                onClick={() => toggle('cut', part.id)}
                left={<Check checked={done} onChange={() => toggle('cut', part.id)} label={part.name} />}
                title={
                  <>
                    <span className="ios-qty">{part.quantity}×</span> {part.name}
                  </>
                }
                subtitle={`${materialName}${part.notes ? ` · ${part.notes}` : ''}`}
                right={
                  <span className="ios-dims">
                    {part.length} × {part.width}
                  </span>
                }
              />
            );
          })}
        </Group>
      )}

      {view === 'build' &&
        result.guide.steps.map((st, i) => {
          const done = pr.steps.includes(i);
          return (
            <Group key={i}>
              <Row
                className={`step-head ${done ? 'done' : ''}`}
                onClick={() => toggle('steps', i)}
                left={<Check checked={done} onChange={() => toggle('steps', i)} label={st.title} />}
                title={
                  <>
                    <span className="ios-step-no">{i + 1}</span> {st.title}
                  </>
                }
              />
              {!done && (
                <div className="ios-step-body">
                  <ul>
                    {st.items.map((it, j) => (
                      <li key={j}>{it}</li>
                    ))}
                  </ul>
                  {st.tools.length > 0 && <p className="ios-step-tools">{st.tools.join(' · ')}</p>}
                </div>
              )}
            </Group>
          );
        })}

      {view === '3d' && (
        <div className="ios-card ios-3d">
          <Viewer3DLazy design={result.design} name={project.name} />
        </div>
      )}

      {view === 'plan' && (
        <div className="ios-card">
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
          {result.design.layout && (
            <p className="ios-hint center">
              Vide entre étagères {result.design.layout.shelfGap} mm · colonne{result.design.layout.columns.length > 1 ? 's' : ''} de{' '}
              {[...new Set(result.design.layout.columns.map((c) => c.width))].join(', ')} mm
            </p>
          )}
        </div>
      )}

      <Group>
        <Row title="Liste de courses" chevron onClick={() => props.onShop(project.id)} />
        <Row title="Modifier dans le mode conception" chevron onClick={() => props.openInDesigner(project.id)} />
        {(pr.cut.length > 0 || pr.steps.length > 0) && (
          <Row
            title={<span className="ios-destructive">Remettre l'avancement à zéro</span>}
            onClick={() => {
              if (confirm('Décocher toutes les pièces et les étapes ?')) props.setProgress(project.id, (cur) => ({ ...cur, cut: [], steps: [] }));
            }}
          />
        )}
      </Group>
    </>
  );
}

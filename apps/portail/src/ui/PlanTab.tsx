import { useState } from 'react';
import type { Project, ProjectResult } from '../core/project';
import { Drawing, Template, type Dim } from './Drawing';
import { Viewer3DLazy } from './Viewer3DLazy';
import { download, Section } from './fields';
import { countHoles, HOLE_LABEL, type HoleKind } from '../core/drilling';
import { partsDxf, pieceSvg } from '../core/exports';
import { slug } from './CutListTab';

export function PlanTab({ project, result }: { project: Project; result: ProjectResult }) {
  const { design, guide } = result;
  const L = design.layout;
  const { width: W, height: H, depth: D } = design.outer;
  if (!L || !design.parts.length) return <p className="muted">Pas de plan : complète la conception.</p>;

  const s = Math.max(W, H);
  const off = s * 0.06;

  // Vue de face : cotes hors tout, vides des colonnes, vides entre étagères.
  const front: Dim[] = [
    { dir: 'h', from: 0, to: W, at: H + off },
    { dir: 'v', from: 0, to: H, at: -off * 1.6 },
  ];
  L.columns.forEach((c) => front.push({ dir: 'h', from: c.x, to: c.x + c.width, at: -off * 0.8 }));
  // Vides entre étagères de la première colonne (cotés à gauche du dessin).
  const firstYs = L.columns[0]?.keptShelfY ?? L.shelfY;
  if (firstYs.length) {
    let prev = L.y0;
    for (const y of firstYs) {
      front.push({ dir: 'v', from: prev, to: L.y0 + y, at: -off * 0.6 });
      prev = L.y0 + y + L.shelfThickness;
    }
    front.push({ dir: 'v', from: prev, to: L.y0 + L.innerHeight, at: -off * 0.6 });
  }
  if (L.plinth > 0) front.push({ dir: 'v', from: 0, to: L.plinth, at: W + off * 0.6 });

  // Coupe de côté : profondeur, profondeur des étagères, hauteur.
  const side: Dim[] = [
    { dir: 'h', from: 0, to: D, at: H + off },
    { dir: 'v', from: 0, to: H, at: D + off },
  ];
  const firstShelf = design.section.find((r) => r.role === 'shelf');
  if (firstShelf) side.push({ dir: 'h', from: firstShelf.x, to: firstShelf.x + firstShelf.w, at: firstShelf.y + firstShelf.h + off * 0.5 });
  const shaped = design.parts.filter((x) => x.outline);

  return (
    <div className="stack">
      <Section title="Plan du meuble" aside={<PdfButton project={project} result={result} />}>
        <div className="plans">
          <figure>
            <Drawing title="Vue de face" rects={design.elevation} width={W} height={H} dims={front} />
            <figcaption>Vue de face (vides intérieurs cotés)</figcaption>
          </figure>
          <figure>
            <Drawing title="Coupe de côté" rects={design.section} width={D} height={H} dims={side} background="side" />
            <figcaption>Coupe de côté (façade à gauche, fond à droite)</figcaption>
          </figure>
        </div>
        <p className="muted small">Cotes en mm. Meuble hors tout : {W} × {H} × {D} (L × H × P), panneaux de {L.t} mm, étagères de {L.shelfThickness} mm.</p>
      </Section>

      <Section title="Aperçu 3D" className="no-print">
        <Viewer3DLazy design={design} name={project.name} autoOpen={false} />
      </Section>

      {shaped.length > 0 && (
        <Section title="Gabarits des pièces découpées">
          <p className="muted small">Chaque contour est dessiné dans le rectangle à débiter (pointillés). Cotes en mm, vue côté parement.</p>
          <div className="templates">
            {shaped.map((x) => (
              <figure key={x.id}>
                <Template outline={x.outline!} length={x.length} width={x.width} title={x.name} />
                <figcaption>
                  {x.id} · {x.name} ×{x.quantity}
                </figcaption>
              </figure>
            ))}
          </div>
        </Section>
      )}

      <PiecePlans project={project} result={result} />

      <Section title="Fabrication et assemblage">
        <ol className="guide">
          {guide.steps.map((st, i) => (
            <li key={i}>
              <h3>{st.title}</h3>
              <ul>
                {st.items.map((it, j) => (
                  <li key={j}>{it}</li>
                ))}
              </ul>
              {(st.tools.length > 0 || st.parts?.length) && (
                <p className="small muted">
                  {st.parts?.length ? <>Pièces : {st.parts.join(', ')}. </> : null}
                  {st.tools.length ? <>Outils : {st.tools.join(', ')}.</> : null}
                </p>
              )}
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Outillage nécessaire">
        <ul className="plain">
          {guide.tools.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** Plans cotés pièce par pièce : contour, cotes et perçages au système 32, exportables en SVG et DXF. */
function PiecePlans({ project, result }: { project: Project; result: ProjectResult }) {
  const { design, drillings } = result;
  const counts = countHoles(drillings);
  const summary = (Object.keys(counts) as HoleKind[]).filter((k) => counts[k]).map((k) => `${HOLE_LABEL[k]} : ${counts[k]}`);
  // Une planche par pièce physique percée, puis une par pièce du débit sans perçage.
  const drilledIds = new Set(drillings.map((d) => d.partId));
  const sheets = [
    ...drillings.map((d) => ({ key: `${d.partId}-${d.label}`, part: design.parts.find((x) => x.id === d.partId)!, drill: d, title: `${d.partId} · ${d.label}` })),
    ...design.parts.filter((x) => !drilledIds.has(x.id)).map((x) => ({ key: x.id, part: x, drill: undefined, title: `${x.id} · ${x.name} ×${x.quantity}` })),
  ].filter((x) => x.part);
  const base = slug(project.name);
  return (
    <Section
      title="Plans cotés pièce par pièce"
      aside={
        <div className="actions no-print">
          <button onClick={() => download(`${base}-pieces.dxf`, partsDxf(design.parts, drillings), 'application/dxf')}>Toutes les pièces (DXF)</button>
        </div>
      }
    >
      <p className="muted small">
        Chaque pièce vue de sa face percée, cotes en mm. Perçages au système 32 : rangées à 37 mm du chant avant, pas de 32 mm. Trou plein : traversant.
        {summary.length ? ` ${summary.join(' · ')}.` : ' Aucun perçage particulier.'} Le DXF (calques CONTOUR, PERCAGE, TEXTE) s'ouvre dans les logiciels de CNC et de découpe laser.
      </p>
      <div className="piece-plans">
        {sheets.map((s) => {
          const svg = pieceSvg(s.part, s.drill, { title: s.title });
          return (
            <figure key={s.key} className="piece-plan">
              <div className="piece-svg" dangerouslySetInnerHTML={{ __html: svg }} />
              <figcaption>
                <span>{s.title}</span>
                <button className="link no-print" onClick={() => download(`${base}-${slug(s.title)}.svg`, svg, 'image/svg+xml')}>
                  SVG
                </button>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </Section>
  );
}

/** Feuille de route complète en PDF (débit, achats, montage, plans cotés, calepinage). */
export function PdfButton({ project, result }: { project: Project; result: ProjectResult }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="actions no-print">
      <button
        className="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const { exportProjectPdf } = await import('./pdfExport');
            await exportProjectPdf(project, result);
          } catch (e) {
            alert(`PDF impossible : ${(e as Error).message ?? e}`);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'PDF en cours…' : 'Feuille de route PDF'}
      </button>
      <button onClick={() => window.print()}>Imprimer</button>
    </div>
  );
}

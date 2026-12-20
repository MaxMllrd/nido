import type { Project, ProjectResult } from '../core/project';
import { Drawing, type Dim } from './Drawing';
import { Section } from './fields';

export function PlanTab({ project, result }: { project: Project; result: ProjectResult }) {
  const { design, guide } = result;
  const L = design.layout;
  const { width: W, height: H, depth: D } = design.outer;
  const p = project.model.params;
  if (!L || !design.parts.length) return <p className="muted">Pas de plan : complète la conception.</p>;

  const s = Math.max(W, H);
  const off = s * 0.06;

  // Vue de face : cotes hors tout, vides des colonnes, vides entre étagères.
  const front: Dim[] = [
    { dir: 'h', from: 0, to: W, at: H + off },
    { dir: 'v', from: 0, to: H, at: -off * 1.6 },
  ];
  const colStarts = [L.t, ...L.dividerX.map((x) => x + L.t)];
  colStarts.forEach((x) => front.push({ dir: 'h', from: x, to: x + L.columnWidth, at: -off * 0.8 }));
  if (L.shelfY.length) {
    let prev = L.y0;
    for (const y of L.shelfY) {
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
  if (L.shelfY.length) side.push({ dir: 'h', from: p.shelfSetback, to: p.shelfSetback + L.shelfDepth, at: L.y0 + L.shelfY[0] + L.shelfThickness + off * 0.5 });

  return (
    <div className="stack">
      <Section title="Plan du meuble" aside={<button className="no-print" onClick={() => window.print()}>Imprimer / PDF</button>}>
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

import { cutListToCsv, edgeLabel } from '../core/cutlist';
import type { Project, ProjectResult } from '../core/project';
import { download, fmtMm, Section } from './fields';

export function CutListTab({ project, result }: { project: Project; result: ProjectResult }) {
  const { cutList, design } = result;
  if (!cutList.rows.length) return <p className="muted">Aucune pièce : complète la conception.</p>;
  return (
    <div className="stack">
      <Section
        title="Liste de débit"
        aside={
          <div className="actions no-print">
            <button onClick={() => download(`${slug(project.name)}-debit.csv`, '\ufeff' + cutListToCsv(cutList), 'text/csv;charset=utf-8')}>CSV</button>
            <button onClick={() => window.print()}>Imprimer / PDF</button>
          </div>
        }
      >
        <p className="muted">
          Cotes finies en mm, longueur dans le sens du fil. Meuble {design.outer.width} × {design.outer.height} × {design.outer.depth}.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Rep.</th>
                <th>Pièce</th>
                <th className="num">Qté</th>
                <th className="num">Long.</th>
                <th className="num">Larg.</th>
                <th className="num">Ép.</th>
                <th>Matière</th>
                <th>Chants</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {cutList.rows.map(({ part, materialName }) => (
                <tr key={part.id}>
                  <td>{part.id}</td>
                  <td>
                    <strong>{part.name}</strong>
                  </td>
                  <td className="num">{part.quantity}</td>
                  <td className="num">{fmtMm(part.length)}</td>
                  <td className="num">{fmtMm(part.width)}</td>
                  <td className="num">{part.thickness}</td>
                  <td>{materialName}</td>
                  <td>{edgeLabel(part.edgeBanding)}</td>
                  <td className="small">{part.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Par matière">
        <ul className="plain">
          {cutList.byMaterial.map((m) => (
            <li key={m.materialId}>
              <strong>{m.materialName}</strong> : {m.pieces} pièces, {m.areaM2} m², {(m.edgeLength / 1000).toFixed(1)} m de chant
            </li>
          ))}
        </ul>
      </Section>
      {design.hardware.length > 0 && (
        <Section title="Quincaillerie">
          <ul className="plain">
            {design.hardware.map((h) => (
              <li key={h.catalogItemId}>
                {h.quantity} × {h.label}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

export function slug(s: string) {
  return (
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'projet'
  );
}

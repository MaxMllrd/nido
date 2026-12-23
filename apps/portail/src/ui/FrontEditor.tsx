import { useRef, useState } from 'react';
import type { CabinetDesign, CabinetParams, ColumnSpec } from '../core/models/cabinet';
import { Drawing, type Dim } from './Drawing';

type SetP = (patch: Partial<CabinetParams>) => void;

/** Ce que désigne une cote modifiable. */
type Target = { kind: 'width' } | { kind: 'height' } | { kind: 'depth' } | { kind: 'col'; c: number } | { kind: 'gap'; c: number; j: number };

const fmt = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');

/**
 * Vue de face avec un crayon : en mode édition, on fait glisser les étagères à la main
 * et on touche une cote pour la changer (largeur, hauteur, largeur d'une colonne, espace entre étagères).
 * Ce qu'on règle ici est écrit dans les réglages du mode complet (colonnes, hauteurs d'étagères).
 */
export function FrontEditor({ design, params: p, setP }: { design: CabinetDesign; params: CabinetParams; setP: SetP }) {
  const L = design.layout;
  const { width: W, height: H, depth: D } = design.outer;
  const [edit, setEdit] = useState(false);
  const [sel, setSel] = useState<{ key: string; target: Target; value: number; label: string } | null>(null);
  const [drag, setDrag] = useState<{ c: number; j: number; y: number } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const size = Math.max(W, H);
  const off = size * 0.05;
  // Le crayon ne sert qu'aux caissons droits (pas aux tables, ni au meuble d'angle).
  const editable = !!L && !design.table && !design.corner;

  const dims: Dim[] = [
    { dir: 'h', from: 0, to: W, at: H + off * (edit ? 2.2 : 1), key: 'width' },
    { dir: 'v', from: 0, to: H, at: -off * (edit ? 2.2 : 1), key: 'height' },
  ];
  const targets = new Map<string, { target: Target; value: number; label: string }>([
    ['width', { target: { kind: 'width' }, value: W, label: 'Largeur du meuble' }],
    ['height', { target: { kind: 'height' }, value: H, label: 'Hauteur du meuble' }],
  ]);
  if (edit && L) {
    L.columns.forEach((col, c) => {
      const key = `col-${c}`;
      dims.push({ dir: 'h', from: col.x, to: col.x + col.width, at: H + off, key });
      targets.set(key, { target: { kind: 'col', c }, value: col.width, label: L.columns.length > 1 ? `Largeur intérieure de la colonne ${c + 1}` : 'Largeur intérieure' });
      // Espaces entre étagères, cotés dans chaque colonne, juste à droite de son bord gauche.
      let prev = L.y0;
      const ys = col.keptShelfY;
      ys.forEach((y, j) => {
        const k = `gap-${c}-${j}`;
        dims.push({ dir: 'v', from: prev, to: L.y0 + y, at: col.x + col.width / 2, key: k });
        targets.set(k, { target: { kind: 'gap', c, j }, value: L.y0 + y - prev, label: `Colonne ${c + 1} : espace sous l'étagère ${j + 1}` });
        prev = L.y0 + y + L.shelfThickness;
      });
      if (ys.length) dims.push({ dir: 'v', from: prev, to: L.y0 + L.innerHeight, at: col.x + col.width / 2 });
    });
  }
  for (const d of dims) if (d.key && sel?.key === d.key) d.active = true;

  /** Réglages de colonnes complets (une entrée par colonne), à partir de l'état actuel. */
  const specs = (): ColumnSpec[] => {
    const n = L ? L.columns.length : 1;
    return Array.from({ length: n }, (_, c) => ({ ...(p.columns?.[c] ?? {}) }));
  };
  /** Écrit la hauteur (dessous, depuis le plancher) de l'étagère j gardée de la colonne c. */
  const moveShelf = (c: number, j: number, rel: number) => {
    if (!L) return;
    const col = L.columns[c];
    const all = [...col.shelfY];
    const k = all.findIndex((y) => Math.abs(y - col.keptShelfY[j]) < 0.6);
    if (k < 0) return;
    all[k] = Math.round(rel);
    const next = specs();
    next[c] = { ...next[c], shelves: all.length, shelfY: all.sort((a, b) => a - b) };
    setP({ columns: next });
  };

  const apply = (target: Target, v: number) => {
    if (!(v > 0) || !L) return;
    if (target.kind === 'width') setP({ width: v });
    else if (target.kind === 'height') setP({ height: v });
    else if (target.kind === 'depth') setP({ depth: v });
    else if (target.kind === 'col') {
      const next = specs();
      next[target.c] = { ...next[target.c], width: v };
      setP({ columns: next });
    } else {
      const col = L.columns[target.c];
      const below = target.j === 0 ? 0 : col.keptShelfY[target.j - 1] + L.shelfThickness;
      moveShelf(target.c, target.j, below + v);
    }
  };

  /** Position verticale du pointeur dans le repère du meuble (mm depuis le sol). */
  const modelY = (clientY: number, clientX: number): number | null => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const pt = el.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const q = pt.matrixTransform(m.inverse());
    return H - q.y;
  };
  /** Accroche : pas de 32 mm (système 32) pour les étagères mobiles, 5 mm sinon. */
  const snap = (rel: number) => (p.shelfType === 'adjustable' ? Math.round(rel / 32) * 32 : Math.round(rel / 5) * 5);

  return (
    <div className={`front-editor ${edit ? 'editing' : ''}`}>
      {editable && (
        <button
          type="button"
          className={`pencil ${edit ? 'on' : ''}`}
          aria-pressed={edit}
          title={edit ? 'Terminer les retouches' : 'Retoucher : déplacer les étagères, changer les cotes'}
          onClick={() => {
            setEdit(!edit);
            setSel(null);
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <span>{edit ? 'Terminé' : 'Retoucher'}</span>
        </button>
      )}
      <Drawing
        title="Vue de face"
        rects={design.elevation}
        width={W}
        height={H}
        dims={dims}
        svgRef={svg}
        onDimClick={edit ? (d) => d.key && setSel({ key: d.key, ...targets.get(d.key)! }) : undefined}
        overlay={
          edit && L
            ? ({ Y, stroke }) => (
                <g>
                  {L.columns.flatMap((col, c) =>
                    col.keptShelfY.map((y, j) => {
                      const yy = drag && drag.c === c && drag.j === j ? drag.y : y;
                      const top = L.y0 + yy + L.shelfThickness;
                      return (
                        <g key={`${c}-${j}`}>
                          <rect
                            className="shelf-handle"
                            x={col.x}
                            y={Y(top) - size * 0.012}
                            width={col.width}
                            height={L.shelfThickness + size * 0.024}
                            fill={drag && drag.c === c && drag.j === j ? 'rgba(181,101,42,0.35)' : 'rgba(31,95,191,0.12)'}
                            stroke="#1f5fbf"
                            strokeWidth={stroke}
                            strokeDasharray={`${stroke * 4} ${stroke * 3}`}
                            style={{ cursor: 'ns-resize', touchAction: 'none' }}
                            onPointerDown={(e) => {
                              (e.target as Element).setPointerCapture(e.pointerId);
                              setDrag({ c, j, y });
                            }}
                            onPointerMove={(e) => {
                              if (!drag || drag.c !== c || drag.j !== j) return;
                              const my = modelY(e.clientY, e.clientX);
                              if (my === null) return;
                              const lo = j === 0 ? 20 : col.keptShelfY[j - 1] + L.shelfThickness + 20;
                              const hi = j === col.keptShelfY.length - 1 ? L.innerHeight - L.shelfThickness - 20 : col.keptShelfY[j + 1] - L.shelfThickness - 20;
                              setDrag({ c, j, y: Math.max(lo, Math.min(hi, snap(my - L.y0 - L.shelfThickness / 2))) });
                            }}
                            onPointerUp={() => {
                              if (drag && drag.c === c && drag.j === j && Math.abs(drag.y - y) > 0.5) moveShelf(c, j, drag.y);
                              setDrag(null);
                            }}
                          />
                          {drag && drag.c === c && drag.j === j && (
                            <text x={col.x + col.width / 2} y={Y(top) - size * 0.02} fontSize={size * 0.03} textAnchor="middle" fill="#b5652a" fontWeight={700}>
                              {fmt(drag.y)} mm
                            </text>
                          )}
                        </g>
                      );
                    }),
                  )}
                </g>
              )
            : undefined
        }
      />
      {edit && (
        <div className="dim-editor">
          {sel ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = Number(new FormData(e.currentTarget).get('v'));
                apply(sel.target, v);
                setSel(null);
              }}
            >
              <label>
                <span>{sel.label}</span>
                <span className="dim-input">
                  <input key={sel.key} name="v" type="number" step="1" defaultValue={Math.round(sel.value * 10) / 10} autoFocus />
                  <span className="muted small">mm</span>
                </span>
              </label>
              <button type="submit" className="primary">
                Appliquer
              </button>
              <button type="button" onClick={() => setSel(null)}>
                Annuler
              </button>
            </form>
          ) : (
            <p className="muted small">
              Fais glisser une étagère (pointillés bleus){p.shelfType === 'adjustable' ? ', elle se cale sur les trous tous les 32 mm' : ''}, ou touche une cote en bleu pour la changer. Profondeur : {fmt(D)} mm.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

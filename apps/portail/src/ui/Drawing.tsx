import type { ElevationRect } from '../core/types';

const FILL: Record<ElevationRect['role'], string> = {
  side: '#d9b48a',
  top: '#d9b48a',
  bottom: '#d9b48a',
  divider: '#c99a68',
  shelf: '#e6c79f',
  plinth: '#a8794e',
  back: '#b98a5e',
};

/** Ligne de cote. Coordonnées métier (y depuis le sol). `at` = position de la ligne sur l'autre axe. */
export interface Dim {
  dir: 'h' | 'v';
  from: number;
  to: number;
  at: number;
  label?: string;
}

/**
 * Dessin technique 2D coté : rectangles des pièces + lignes de cote.
 * `background` dessine la silhouette (ex. le côté vu de profil) en clair.
 */
export function Drawing(props: { rects: ElevationRect[]; width: number; height: number; dims: Dim[]; title?: string; background?: ElevationRect['role'] }) {
  const { rects, width, height, dims, background } = props;
  if (!rects.length) return <p className="muted">Pas de dessin : vérifie les cotes.</p>;
  const size = Math.max(width, height);
  const minX = Math.min(0, ...dims.filter((d) => d.dir === 'v').map((d) => d.at));
  const maxY = Math.max(height, ...dims.filter((d) => d.dir === 'h').map((d) => d.at));
  const minY = Math.min(0, ...dims.filter((d) => d.dir === 'h').map((d) => d.at));
  const maxX = Math.max(width, ...dims.filter((d) => d.dir === 'v').map((d) => d.at));
  const pad = size * 0.07;
  const font = size * 0.028;
  const stroke = size * 0.0018;
  const vx = minX - pad;
  const vy = height - maxY - pad;
  const vw = maxX - minX + 2 * pad;
  const vh = maxY - minY + 2 * pad;
  const Y = (y: number) => height - y;

  return (
    <svg className="drawing" viewBox={`${vx} ${vy} ${vw} ${vh}`} role="img" aria-label={props.title}>
      {rects.map((r, i) => {
        const isBg = background && r.role === background;
        return (
          <rect
            key={i}
            x={r.x}
            y={Y(r.y + r.h)}
            width={r.w}
            height={r.h}
            fill={isBg ? '#f3e6d4' : FILL[r.role]}
            stroke="#6b4a2b"
            strokeWidth={stroke}
          />
        );
      })}
      {dims.map((d, i) => {
        const tick = size * 0.012;
        const label = d.label ?? fmt(Math.abs(d.to - d.from));
        if (d.dir === 'h') {
          const y = Y(d.at);
          const mid = (d.from + d.to) / 2;
          return (
            <g key={i} stroke="#444" strokeWidth={stroke}>
              <line x1={d.from} y1={y} x2={d.to} y2={y} />
              <line x1={d.from} y1={y - tick} x2={d.from} y2={y + tick} />
              <line x1={d.to} y1={y - tick} x2={d.to} y2={y + tick} />
              <text x={mid} y={y - tick * 0.8} fontSize={font} textAnchor="middle" fill="#222" stroke="none">
                {label}
              </text>
            </g>
          );
        }
        const x = d.at;
        const y1 = Y(d.from);
        const y2 = Y(d.to);
        const mid = (y1 + y2) / 2;
        return (
          <g key={i} stroke="#444" strokeWidth={stroke}>
            <line x1={x} y1={y1} x2={x} y2={y2} />
            <line x1={x - tick} y1={y1} x2={x + tick} y2={y1} />
            <line x1={x - tick} y1={y2} x2={x + tick} y2={y2} />
            <text x={x - tick * 0.8} y={mid} fontSize={font} textAnchor="middle" fill="#222" stroke="none" transform={`rotate(-90 ${x - tick * 0.8} ${mid})`}>
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function fmt(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
}

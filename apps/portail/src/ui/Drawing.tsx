import type { ReactNode, Ref } from 'react';
import type { ElevationRect } from '../core/types';

const FILL: Record<ElevationRect['role'], string> = {
  side: '#d9b48a',
  top: '#d9b48a',
  bottom: '#d9b48a',
  divider: '#c99a68',
  shelf: '#e6c79f',
  plinth: '#a8794e',
  back: '#b98a5e',
  door: '#ecd3ae',
  drawer: '#ecd3ae',
  'drawer-box': '#d8b88f',
  handle: '#5b5148',
};

/** Façades : dessinées par-dessus le caisson, un peu transparentes pour deviner l'intérieur. */
const FRONT_ROLES = new Set<ElevationRect['role']>(['door', 'drawer']);

/** Ligne de cote. Coordonnées métier (y depuis le sol). `at` = position de la ligne sur l'autre axe. */
export interface Dim {
  dir: 'h' | 'v';
  from: number;
  to: number;
  at: number;
  label?: string;
  /** Cote modifiable (mode crayon) : identifiant passé à `onDimClick`. */
  key?: string;
  /** Cote sélectionnée (mise en évidence). */
  active?: boolean;
}

/**
 * Dessin technique 2D coté : rectangles des pièces + lignes de cote.
 * `background` dessine la silhouette (ex. le côté vu de profil) en clair.
 */
export function Drawing(props: {
  rects: ElevationRect[];
  width: number;
  height: number;
  dims: Dim[];
  title?: string;
  background?: ElevationRect['role'];
  /** Mode crayon : clic sur une cote modifiable. */
  onDimClick?: (d: Dim) => void;
  /** Calque dessiné par-dessus (poignées de déplacement…), dans le repère du dessin. */
  overlay?: (ctx: { Y: (y: number) => number; size: number; stroke: number }) => ReactNode;
  svgRef?: Ref<SVGSVGElement>;
  className?: string;
}) {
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
    <svg ref={props.svgRef} className={`drawing ${props.className ?? ''}`} viewBox={`${vx} ${vy} ${vw} ${vh}`} role="img" aria-label={props.title}>
      {rects.map((r, i) => {
        const isBg = background && r.role === background;
        const box = r.poly ? (
          <polygon
              key={i}
              points={r.poly.map(([x, y]) => `${x},${Y(y)}`).join(' ')}
              fill={isBg ? '#f3e6d4' : FILL[r.role]}
              fillOpacity={FRONT_ROLES.has(r.role) ? 0.86 : undefined}
              stroke="#6b4a2b"
              strokeWidth={stroke}
              strokeLinejoin="round"
            />
        ) : (
          <rect
            key={i}
            x={r.x}
            y={Y(r.y + r.h)}
            width={r.w}
            height={r.h}
            fill={isBg ? '#f3e6d4' : FILL[r.role]}
            fillOpacity={FRONT_ROLES.has(r.role) ? 0.86 : undefined}
            stroke="#6b4a2b"
            strokeWidth={stroke}
          />
        );
        if (!r.hinge) return box;
        // Convention du dessin de menuiserie : la pointe du triangle montre le côté des charnières.
        const tipX = r.hinge === 'left' ? r.x : r.x + r.w;
        const openX = r.hinge === 'left' ? r.x + r.w : r.x;
        return (
          <g key={i}>
            {box}
            <polyline
              points={`${openX},${Y(r.y + r.h)} ${tipX},${Y(r.y + r.h / 2)} ${openX},${Y(r.y)}`}
              fill="none"
              stroke="#6b4a2b"
              strokeWidth={stroke}
              strokeDasharray={`${size * 0.012} ${size * 0.008}`}
              opacity={0.7}
            />
          </g>
        );
      })}
      {dims.map((d, i) => {
        const tick = size * 0.012;
        const label = d.label ?? fmt(Math.abs(d.to - d.from));
        const editable = !!(d.key && props.onDimClick);
        const color = d.active ? '#b5652a' : editable ? '#1f5fbf' : '#222';
        const click = editable ? { onClick: () => props.onDimClick!(d), style: { cursor: 'pointer' } as const, className: 'dim-edit' } : {};
        if (d.dir === 'h') {
          const y = Y(d.at);
          const mid = (d.from + d.to) / 2;
          return (
            <g key={i} stroke={editable ? color : '#444'} strokeWidth={stroke} {...click}>
              <line x1={d.from} y1={y} x2={d.to} y2={y} />
              <line x1={d.from} y1={y - tick} x2={d.from} y2={y + tick} />
              <line x1={d.to} y1={y - tick} x2={d.to} y2={y + tick} />
              {editable && <rect x={Math.min(d.from, d.to)} y={y - font * 1.3} width={Math.abs(d.to - d.from)} height={font * 1.6} fill="transparent" stroke="none" />}
              <text x={mid} y={y - tick * 0.8} fontSize={font} textAnchor="middle" fill={color} stroke="none" textDecoration={editable ? 'underline' : undefined} fontWeight={d.active ? 700 : undefined}>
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
          <g key={i} stroke={editable ? color : '#444'} strokeWidth={stroke} {...click}>
            <line x1={x} y1={y1} x2={x} y2={y2} />
            <line x1={x - tick} y1={y1} x2={x + tick} y2={y1} />
            <line x1={x - tick} y1={y2} x2={x + tick} y2={y2} />
            {editable && <rect x={x - font * 1.3} y={Math.min(y1, y2)} width={font * 1.6} height={Math.abs(y2 - y1)} fill="transparent" stroke="none" />}
            <text x={x - tick * 0.8} y={mid} fontSize={font} textAnchor="middle" fill={color} stroke="none" textDecoration={editable ? 'underline' : undefined} fontWeight={d.active ? 700 : undefined} transform={`rotate(-90 ${x - tick * 0.8} ${mid})`}>
              {label}
            </text>
          </g>
        );
      })}
      {props.overlay?.({ Y, size, stroke })}
    </svg>
  );
}

function fmt(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
}

/** Gabarit d'une pièce découpée : son contour dans sa boîte de débit, avec les cotes hors tout. */
export function Template(props: { outline: [number, number][]; length: number; width: number; title: string }) {
  const { outline, length: L, width: Wd } = props;
  const size = Math.max(L, Wd);
  const pad = size * 0.09;
  const font = size * 0.06;
  const stroke = size * 0.003;
  return (
    <svg className="drawing template" viewBox={`${-pad} ${-pad} ${L + 2 * pad} ${Wd + 2 * pad}`} role="img" aria-label={props.title}>
      <rect x={0} y={0} width={L} height={Wd} fill="none" stroke="#c7c7cc" strokeDasharray={`${stroke * 4} ${stroke * 3}`} strokeWidth={stroke} />
      <polygon points={outline.map(([x, y]) => `${x},${Wd - y}`).join(' ')} fill="#ead2b4" stroke="#6b4a2b" strokeWidth={stroke * 1.5} strokeLinejoin="round" />
      <text x={L / 2} y={-pad * 0.3} fontSize={font} textAnchor="middle" fill="#222">
        {fmt(L)}
      </text>
      <text x={-pad * 0.3} y={Wd / 2} fontSize={font} textAnchor="middle" fill="#222" transform={`rotate(-90 ${-pad * 0.3} ${Wd / 2})`}>
        {fmt(Wd)}
      </text>
    </svg>
  );
}

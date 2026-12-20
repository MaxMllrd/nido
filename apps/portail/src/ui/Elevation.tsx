import type { ElevationRect } from '../core/types';

const FILL: Record<ElevationRect['role'], string> = {
  side: '#d9b48a',
  top: '#d9b48a',
  bottom: '#d9b48a',
  divider: '#c99a68',
  shelf: '#e6c79f',
  plinth: '#a8794e',
  back: '#f3e6d4',
};

/** Vue de face cotée. Les coordonnées métier partent du sol (y vers le haut). */
export function Elevation({ rects, width, height }: { rects: ElevationRect[]; width: number; height: number }) {
  if (!rects.length) return <p className="muted">Pas d'aperçu : vérifie les cotes.</p>;
  const pad = Math.max(width, height) * 0.08;
  const vbW = width + pad * 2;
  const vbH = height + pad * 2;
  const font = Math.max(width, height) * 0.035;
  return (
    <svg className="elevation" viewBox={`${-pad} ${-pad} ${vbW} ${vbH}`} role="img" aria-label="Vue de face du meuble">
      <rect x={0} y={0} width={width} height={height} fill={FILL.back} />
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={height - r.y - r.h} width={r.w} height={r.h} fill={FILL[r.role]} stroke="#6b4a2b" strokeWidth={Math.max(width, height) * 0.002} />
      ))}
      <text x={width / 2} y={-pad * 0.35} fontSize={font} textAnchor="middle" fill="#333">
        {width}
      </text>
      <text x={-pad * 0.35} y={height / 2} fontSize={font} textAnchor="middle" fill="#333" transform={`rotate(-90 ${-pad * 0.35} ${height / 2})`}>
        {height}
      </text>
    </svg>
  );
}

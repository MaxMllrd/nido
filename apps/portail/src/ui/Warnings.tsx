import type { Warning } from '../core/types';

export function Warnings({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  return (
    <ul className="warnings">
      {warnings.map((w, i) => (
        <li key={i} className={`warn warn-${w.level}`}>
          {w.message}
        </li>
      ))}
    </ul>
  );
}

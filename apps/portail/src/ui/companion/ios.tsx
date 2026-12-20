import { useEffect, type ReactNode } from 'react';

/** Petits composants d'interface façon iOS : barre de navigation, listes groupées, stepper, feuille modale. */

export function NavBar(props: { title: string; back?: { label: string; onClick: () => void }; right?: ReactNode; large?: boolean }) {
  return (
    <>
      <header className="ios-nav">
        <div className="ios-nav-side">
          {props.back && (
            <button className="ios-back" onClick={props.back.onClick}>
              <span aria-hidden>‹</span> {props.back.label}
            </button>
          )}
        </div>
        <div className="ios-nav-title">{props.large === false ? props.title : ''}</div>
        <div className="ios-nav-side right">{props.right}</div>
      </header>
      {props.large !== false && <h1 className="ios-large-title">{props.title}</h1>}
    </>
  );
}

export function Group(props: { title?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="ios-group">
      {props.title && <h2 className="ios-group-title">{props.title}</h2>}
      <div className="ios-group-body">{props.children}</div>
      {props.footer && <p className="ios-group-footer">{props.footer}</p>}
    </section>
  );
}

export function Row(props: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; left?: ReactNode; onClick?: () => void; chevron?: boolean; className?: string }) {
  const content = (
    <>
      {props.left && <span className="ios-row-left">{props.left}</span>}
      <span className="ios-row-main">
        <span className="ios-row-title">{props.title}</span>
        {props.subtitle && <span className="ios-row-sub">{props.subtitle}</span>}
      </span>
      {props.right !== undefined && <span className="ios-row-right">{props.right}</span>}
      {props.chevron && <span className="ios-chevron" aria-hidden>›</span>}
    </>
  );
  return props.onClick ? (
    <button className={`ios-row tappable ${props.className ?? ''}`} onClick={props.onClick}>
      {content}
    </button>
  ) : (
    <div className={`ios-row ${props.className ?? ''}`}>{content}</div>
  );
}

export function Stepper(props: { value: number; onChange: (v: number) => void; step?: number; min?: number; format?: (v: number) => string }) {
  const step = props.step ?? 1;
  const min = props.min ?? 0;
  return (
    <span className="ios-stepper">
      <button aria-label="Moins" disabled={props.value <= min} onClick={() => props.onChange(Math.max(min, props.value - step))}>
        −
      </button>
      <span className="ios-stepper-value">{props.format ? props.format(props.value) : props.value}</span>
      <button aria-label="Plus" onClick={() => props.onChange(props.value + step)}>
        +
      </button>
    </span>
  );
}

export function Check(props: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      role="checkbox"
      aria-checked={props.checked}
      aria-label={props.label}
      className={`ios-check ${props.checked ? 'on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        props.onChange(!props.checked);
      }}
    >
      {props.checked ? '✓' : ''}
    </button>
  );
}

export function Sheet(props: { open: boolean; title: string; onClose: () => void; children: ReactNode; action?: { label: string; onClick: () => void; disabled?: boolean } }) {
  useEffect(() => {
    if (!props.open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [props.open]);
  if (!props.open) return null;
  return (
    <div className="ios-sheet-backdrop" onClick={props.onClose}>
      <div className="ios-sheet" role="dialog" aria-label={props.title} onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-grabber" />
        <header className="ios-sheet-head">
          <button className="ios-link" onClick={props.onClose}>
            Annuler
          </button>
          <strong>{props.title}</strong>
          {props.action ? (
            <button className="ios-link bold" disabled={props.action.disabled} onClick={props.action.onClick}>
              {props.action.label}
            </button>
          ) : (
            <span />
          )}
        </header>
        <div className="ios-sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

export function IosSegmented<T extends string>(props: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="ios-segmented" role="tablist">
      {props.options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === props.value} className={o.value === props.value ? 'on' : ''} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressRing({ value, size = 36 }: { value: number; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="ios-ring" aria-label={`${Math.round(value * 100)} %`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill)" strokeWidth={4} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={`${c * value} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.28} fontWeight={600} fill="var(--ink)">
        {Math.round(value * 100)}
      </text>
    </svg>
  );
}

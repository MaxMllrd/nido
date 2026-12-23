import { saveTextFile } from '../platform';
import { useEffect, useState, type ReactNode } from 'react';
import type { Material } from '../core/types';

export function NumberField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  unit?: string;
  min?: number;
  step?: number;
  disabled?: boolean;
  hint?: string;
}) {
  const { label, value, onChange, unit = 'mm', min = 0, step = 1, disabled, hint } = props;
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="field-input">
        <input
          type="number"
          inputMode="decimal"
          value={Number.isFinite(value) ? value : ''}
          min={min}
          step={step}
          disabled={disabled}
          onChange={(e) => {
            const v = parseFloat(e.target.value.replace(',', '.'));
            onChange(Number.isFinite(v) ? v : 0);
          }}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function SelectField<T extends string>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  hint?: string;
}) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {props.hint && <span className="hint">{props.hint}</span>}
    </label>
  );
}

export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      <span>{props.label}</span>
    </label>
  );
}

/** Sections repliées, mémorisées sur l'appareil (par titre). */
const FOLD_KEY = 'diay.replie';
const readFolded = (): Record<string, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}');
  } catch {
    return {};
  }
};

const FOLD_EVENT = 'diay-replie';
/** Replie (true) ou déplie (false) toutes les cartes affichées. */
export function foldAll(folded: boolean) {
  window.dispatchEvent(new CustomEvent(FOLD_EVENT, { detail: folded }));
}

/**
 * Carte titrée. Un clic sur l'en-tête replie ou déplie la carte (choix gardé sur l'appareil),
 * sauf si `fixed` est passé.
 */
export function Section(props: { title: string; children: ReactNode; aside?: ReactNode; className?: string; fixed?: boolean; defaultFolded?: boolean }) {
  const [folded, setFolded] = useState<boolean>(() => !props.fixed && (readFolded()[props.title] ?? !!props.defaultFolded));
  const save = (next: boolean) => {
    setFolded(next);
    const all = readFolded();
    all[props.title] = next;
    localStorage.setItem(FOLD_KEY, JSON.stringify(all));
  };
  const toggle = () => save(!folded);
  useEffect(() => {
    if (props.fixed) return;
    const on = (e: Event) => save(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(FOLD_EVENT, on);
    return () => window.removeEventListener(FOLD_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fixed, props.title]);
  return (
    <section className={`card ${folded ? 'folded' : ''} ${props.className ?? ''}`}>
      <header className="card-head">
        {props.fixed ? (
          <h2>{props.title}</h2>
        ) : (
          <h2>
            <button type="button" className="fold" aria-expanded={!folded} onClick={toggle}>
              <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
                <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {props.title}
            </button>
          </h2>
        )}
        {!folded && props.aside}
      </header>
      {!folded && props.children}
    </section>
  );
}

export function fmtMm(v: number) {
  return `${Number.isInteger(v) ? v : v.toFixed(1)}`;
}

export function fmtEur(v: number) {
  return v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
}

export function download(filename: string, content: string, type: string) {
  saveTextFile(filename, content, type).catch((e) => alert(`Enregistrement impossible : ${(e as Error).message ?? e}`));
}

export function Segmented<T extends string>(props: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="segmented" role="radiogroup">
      {props.options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === props.value} className={o.value === props.value ? 'on' : ''} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Choix d'épaisseur : les épaisseurs vendues pour ce matériau, « comme le meuble » si `sameLabel`
 * (valeur 0), ou une épaisseur libre.
 */
export function ThicknessField(props: { label: string; material?: Material; value: number; onChange: (v: number) => void; sameLabel?: string }) {
  const list = (props.material?.thicknesses ?? []).map((t) => t.thickness).sort((a, b) => a - b);
  const known = props.value === 0 ? !!props.sameLabel : list.includes(props.value);
  const [custom, setCustom] = useState(!known);
  const showCustom = custom || !known;
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {showCustom ? (
        <span className="field-input">
          <input
            type="number"
            inputMode="decimal"
            autoFocus={custom}
            value={props.value || ''}
            min={1}
            onChange={(e) => {
              const v = parseFloat(e.target.value.replace(',', '.'));
              props.onChange(Number.isFinite(v) ? v : 0);
            }}
          />
          <span className="unit">mm</span>
          <button
            type="button"
            className="mini"
            title="Revenir aux épaisseurs du catalogue"
            onClick={() => {
              setCustom(false);
              props.onChange(props.sameLabel ? 0 : list[0] ?? 18);
            }}
          >
            ×
          </button>
        </span>
      ) : (
        <select
          value={String(props.value)}
          onChange={(e) => {
            if (e.target.value === 'other') {
              setCustom(true);
              return;
            }
            props.onChange(Number(e.target.value));
          }}
        >
          {props.sameLabel && <option value="0">{props.sameLabel}</option>}
          {list.map((t) => (
            <option key={t} value={String(t)}>
              {t} mm
            </option>
          ))}
          <option value="other">Autre…</option>
        </select>
      )}
    </label>
  );
}

/** Ouvre un lien dans le navigateur (dans le logiciel, le lien ne s'ouvre pas dans la fenêtre de l'appli). */
export async function openExternal(url: string) {
  const { isDesktop } = await import('../platform');
  if (isDesktop) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

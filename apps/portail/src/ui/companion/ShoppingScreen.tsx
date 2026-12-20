import { useState } from 'react';
import type { Project, ProjectProgress, ProjectResult } from '../../core/project';
import { shoppingListToText } from '../../core/shopping';
import { emptyStock, type Stock } from '../../core/stock';
import type { Workshop } from '../../storage/repository';
import { fmtEur, openExternal } from '../fields';
import { Check, Group, NavBar, Row } from './ios';
import { emptyProgress } from './Companion';

const CATEGORY: Record<string, string> = {
  sheet: 'Panneaux',
  'edge-band': 'Chants',
  hardware: 'Quincaillerie',
  consumable: 'Consommables',
  finish: 'Finition',
};

export function ShoppingScreen(props: {
  projects: Project[];
  project: Project;
  result: ProjectResult;
  onSelect: (id: string) => void;
  workshop: Workshop;
  setWorkshop: (w: Workshop) => void;
  setProgress: (fn: (p: ProjectProgress) => ProjectProgress) => void;
}) {
  const { project, result } = props;
  const pr = project.progress ?? emptyProgress();
  const lines = result.shopping.lines.filter((l) => l.purchaseQty > 0);
  const inCart = lines.filter((l) => pr.bought.includes(l.key));
  const cartTotal = inCart.reduce((a, l) => a + (l.total ?? 0), 0);
  const [flash, setFlash] = useState<string | null>(null);
  const toggle = (key: string) => props.setProgress((cur) => ({ ...cur, bought: cur.bought.includes(key) ? cur.bought.filter((k) => k !== key) : [...cur.bought, key] }));

  const addToStock = () => {
    const stock = props.workshop.stock ?? emptyStock();
    const next: Stock = { sheets: [...stock.sheets], items: [...stock.items] };
    for (const l of inCart) {
      if (l.category === 'sheet') {
        const sm = result.design.stocks.find((m) => `sheet-${m.id}` === l.key);
        if (!sm?.materialId) continue;
        next.sheets.push({ id: `st-${Date.now().toString(36)}-${next.sheets.length}`, materialId: sm.materialId, thickness: sm.thickness, length: sm.sheetLength, width: sm.sheetWidth, quantity: l.purchaseQty, kind: 'sheet' });
      } else if (l.catalogItemId) {
        const ci = props.workshop.catalog.find((c) => c.id === l.catalogItemId);
        const add = l.purchaseQty * (ci?.packSize ?? 1);
        const cur = next.items.find((i) => i.catalogItemId === l.catalogItemId);
        if (cur) cur.quantity += add;
        else next.items.push({ catalogItemId: l.catalogItemId, quantity: add });
      }
    }
    props.setWorkshop({ ...props.workshop, stock: next });
    props.setProgress((cur) => ({ ...cur, bought: [] }));
    setFlash(`${inCart.length} article(s) rangé(s) dans le stock.`);
    setTimeout(() => setFlash(null), 3000);
  };

  return (
    <>
      <NavBar
        title="Courses"
        right={
          <button
            className="ios-link"
            onClick={async () => {
              const text = `${project.name}\n${shoppingListToText(result.shopping)}`;
              if (navigator.share) await navigator.share({ title: `Courses · ${project.name}`, text }).catch(() => {});
              else await navigator.clipboard.writeText(text);
            }}
          >
            Partager
          </button>
        }
      />
      <div className="ios-pad">
        <select className="ios-picker" value={project.id} onChange={(e) => props.onSelect(e.target.value)} aria-label="Projet">
          {props.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div className="ios-card total-card">
        <div>
          <span>Total estimé</span>
          <strong>{fmtEur(result.shopping.total)}</strong>
        </div>
        <div>
          <span>Dans le panier</span>
          <strong>
            {inCart.length}/{lines.length} · {fmtEur(cartTotal)}
          </strong>
        </div>
      </div>

      {lines.length === 0 ? (
        <div className="ios-empty">
          <p>Rien à acheter : ton stock couvre tout ce projet.</p>
        </div>
      ) : (
        Object.keys(CATEGORY).map((cat) => {
          const ls = lines.filter((l) => l.category === cat);
          if (!ls.length) return null;
          return (
            <Group key={cat} title={CATEGORY[cat]}>
              {ls.map((l) => {
                const done = pr.bought.includes(l.key);
                return (
                  <Row
                    key={l.key}
                    className={done ? 'done' : ''}
                    onClick={() => toggle(l.key)}
                    left={<Check checked={done} onChange={() => toggle(l.key)} label={l.label} />}
                    title={
                      <>
                        <span className="ios-qty">{l.purchaseQty}×</span> {l.label}
                      </>
                    }
                    subtitle={
                      <>
                        {l.packLabel}
                        {l.url && (
                          <>
                            {' · '}
                            <a
                              href={l.url}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                void openExternal(l.url!);
                              }}
                            >
                              fiche produit
                            </a>
                          </>
                        )}
                      </>
                    }
                    right={<span className="ios-price">{l.total === null ? '?' : fmtEur(l.total)}</span>}
                  />
                );
              })}
            </Group>
          );
        })
      )}

      {inCart.length > 0 && (
        <div className="ios-pad">
          <button className="ios-button wide" onClick={addToStock}>
            Ranger le panier dans le stock
          </button>
        </div>
      )}
      {flash && <div className="ios-toast">{flash}</div>}
      <p className="ios-hint">Prix indicatifs de ton catalogue, à vérifier en magasin.</p>
    </>
  );
}

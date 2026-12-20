import { useState } from 'react';
import type { Project, ProjectResult } from '../core/project';
import { shoppingListToText } from '../core/shopping';
import { consumeStock, emptyStock, type Stock } from '../core/stock';
import type { Workshop } from '../storage/repository';
import { fmtEur, Section } from './fields';

const CATEGORY: Record<string, string> = {
  sheet: 'Panneaux',
  'edge-band': 'Chants',
  hardware: 'Quincaillerie',
  consumable: 'Consommables',
  finish: 'Finition',
};

export function ShoppingTab({
  project,
  result,
  update,
  workshop,
  setWorkshop,
}: {
  project: Project;
  result: ProjectResult;
  update: (fn: (p: Project) => Project) => void;
  workshop: Workshop;
  setWorkshop: (w: Workshop) => void;
}) {
  const { shopping } = result;
  const [copied, setCopied] = useState(false);
  const pct = Math.round(project.wasteRate * 100);
  const [stockMsg, setStockMsg] = useState<string | null>(null);
  const stock = workshop.stock ?? emptyStock();

  /** Après les courses : les panneaux et articles achetés entrent dans le stock. */
  const addPurchasesToStock = () => {
    const next: Stock = { sheets: [...stock.sheets], items: [...stock.items] };
    for (const l of shopping.lines) {
      if (l.purchaseQty <= 0) continue;
      if (l.category === 'sheet') {
        const sm = result.design.stocks.find((m) => `sheet-${m.id}` === l.key);
        if (!sm?.materialId) continue;
        next.sheets.push({ id: `st-${Date.now().toString(36)}-${next.sheets.length}`, materialId: sm.materialId, thickness: sm.thickness, length: sm.sheetLength, width: sm.sheetWidth, quantity: l.purchaseQty, kind: 'sheet' });
      } else if (l.catalogItemId) {
        const ci = workshop.catalog.find((c) => c.id === l.catalogItemId);
        const add = l.purchaseQty * (ci?.packSize ?? 1);
        const cur = next.items.find((i) => i.catalogItemId === l.catalogItemId);
        if (cur) cur.quantity += add;
        else next.items.push({ catalogItemId: l.catalogItemId, quantity: add });
      }
    }
    setWorkshop({ ...workshop, stock: next });
    setStockMsg('Achats ajoutés au stock : la liste ne montre plus que ce qui manque.');
  };

  const consume = () => {
    if (!confirm('Retirer du stock les panneaux et la quincaillerie utilisés par ce meuble ?')) return;
    setWorkshop({ ...workshop, stock: consumeStock(stock, result.nesting, result.design.hardware, shopping.edgeUsage) });
    setStockMsg('Stock mis à jour avec ce que ce meuble a utilisé.');
  };

  return (
    <div className="stack">
      <Section title="Taux de perte">
        <label className="range">
          <input type="range" min={0} max={30} step={1} value={pct} onChange={(e) => update((p) => ({ ...p, wasteRate: Number(e.target.value) / 100 }))} />
          <strong>{pct} %</strong>
        </label>
        <p className="muted">
          Marge pour les erreurs de coupe et les défauts du panneau. Le nombre de panneaux retenu est le plus grand entre le calepinage réel et la surface des pièces majorée de ce taux.
        </p>
      </Section>

      <Section
        title="À acheter"
        aside={
          <div className="actions no-print">
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(shoppingListToText(shopping));
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? 'Copié' : 'Copier la liste'}
            </button>
            <button onClick={() => window.print()}>Imprimer / PDF</button>
          </div>
        }
      >
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Article</th>
                <th>Besoin</th>
                <th className="num">À acheter</th>
                <th className="num">Prix unit.</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(CATEGORY).flatMap((cat) => {
                const lines = shopping.lines.filter((l) => l.category === cat);
                if (!lines.length) return [];
                return [
                  <tr key={cat} className="group">
                    <td colSpan={5}>{CATEGORY[cat]}</td>
                  </tr>,
                  ...lines.map((l) => (
                    <tr key={l.key}>
                      <td>
                        {l.url ? (
                          <a href={l.url} target="_blank" rel="noreferrer">
                            {l.label}
                          </a>
                        ) : (
                          l.label
                        )}
                        {l.note && <div className="small muted">{l.note}</div>}
                      </td>
                      <td className="small">{l.neededLabel}</td>
                      <td className="num">
                        <strong>{l.purchaseQty}</strong> <span className="small">{l.packLabel}</span>
                      </td>
                      <td className="num">{l.unitPrice === null ? '?' : fmtEur(l.unitPrice)}</td>
                      <td className="num">{l.total === null ? '?' : fmtEur(l.total)}</td>
                    </tr>
                  )),
                ];
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>Total estimé</td>
                <td className="num">
                  <strong>{fmtEur(shopping.total)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="actions no-print stock-actions">
          <button onClick={addPurchasesToStock} disabled={!shopping.lines.some((l) => l.purchaseQty > 0)}>
            J'ai fait les courses : ajouter au stock
          </button>
          <button onClick={consume}>J'ai fabriqué ce meuble : retirer du stock</button>
        </div>
        {stockMsg && <p className="warn warn-info">{stockMsg}</p>}
        {shopping.missingPrices > 0 && <p className="warn warn-warning">{shopping.missingPrices} article(s) sans prix : ajoute-les dans l'onglet Atelier et compte.</p>}
        <p className="muted small">Prix indicatifs du catalogue personnel (onglet Atelier) : vérifie-les en magasin ou sur le site avant d'acheter.</p>
      </Section>
    </div>
  );
}

import type { StockSheet } from '../core/stock';
import { emptyStock } from '../core/stock';
import type { Workshop } from '../storage/repository';
import { Section } from './fields';

const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export function StockTab({ workshop, setWorkshop }: { workshop: Workshop; setWorkshop: (w: Workshop) => void }) {
  const stock = workshop.stock ?? emptyStock();
  const mats = workshop.materials;
  const setSheets = (sheets: StockSheet[]) => setWorkshop({ ...workshop, stock: { ...stock, sheets } });
  const setSheet = (id: string, patch: Partial<StockSheet>) => setSheets(stock.sheets.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const setItem = (catalogItemId: string, quantity: number) => {
    const items = stock.items.filter((i) => i.catalogItemId !== catalogItemId);
    if (quantity > 0) items.push({ catalogItemId, quantity });
    setWorkshop({ ...workshop, stock: { ...stock, items } });
  };

  const addSheet = (kind: StockSheet['kind']) => {
    const m = mats[0];
    const t = m?.thicknesses.find((x) => x.thickness === 18) ?? m?.thicknesses[0];
    setSheets([
      ...stock.sheets,
      {
        id: `st-${Date.now().toString(36)}`,
        materialId: m?.id ?? '',
        thickness: t?.thickness ?? 18,
        length: kind === 'sheet' ? (t?.sheetLength ?? 2500) : 800,
        width: kind === 'sheet' ? (t?.sheetWidth ?? 1220) : 400,
        quantity: 1,
        kind,
      },
    ]);
  };

  const totalSheets = stock.sheets.reduce((a, s) => a + s.quantity, 0);

  return (
    <div className="stack">
      <Section
        title="Panneaux et chutes"
        aside={
          <div className="actions">
            <button onClick={() => addSheet('sheet')}>+ Panneau entier</button>
            <button onClick={() => addSheet('offcut')}>+ Chute</button>
          </div>
        }
      >
        <p className="muted small">
          Le calepinage place d'abord les pièces dans ces panneaux (les chutes en premier), puis la liste d'achat ne compte que ce qui manque. Longueur = sens du fil.
        </p>
        {stock.sheets.length === 0 ? (
          <p className="empty">Aucun panneau en stock pour l'instant.</p>
        ) : (
          <div className="table-wrap">
            <table className="edit compact">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Matériau</th>
                  <th className="num">Ép.</th>
                  <th className="num">Longueur</th>
                  <th className="num">Largeur</th>
                  <th className="num">Qté</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {stock.sheets.map((s) => {
                  const m = mats.find((x) => x.id === s.materialId);
                  return (
                    <tr key={s.id}>
                      <td>
                        <select value={s.kind} onChange={(e) => setSheet(s.id, { kind: e.target.value as StockSheet['kind'] })}>
                          <option value="sheet">Panneau</option>
                          <option value="offcut">Chute</option>
                        </select>
                      </td>
                      <td>
                        <select
                          value={s.materialId}
                          onChange={(e) => {
                            const nm = mats.find((x) => x.id === e.target.value);
                            const t = nm?.thicknesses.find((x) => x.thickness === s.thickness) ?? nm?.thicknesses[0];
                            setSheet(s.id, { materialId: e.target.value, thickness: t?.thickness ?? s.thickness });
                          }}
                        >
                          {mats.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="num">
                        <select value={String(s.thickness)} onChange={(e) => setSheet(s.id, { thickness: Number(e.target.value) })}>
                          {[...new Set([s.thickness, ...(m?.thicknesses.map((x) => x.thickness) ?? [])])]
                            .sort((a, b) => a - b)
                            .map((t) => (
                              <option key={t} value={String(t)}>
                                {t} mm
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="num">
                        <input type="number" inputMode="decimal" value={s.length} onChange={(e) => setSheet(s.id, { length: num(e.target.value) })} />
                      </td>
                      <td className="num">
                        <input type="number" inputMode="decimal" value={s.width} onChange={(e) => setSheet(s.id, { width: num(e.target.value) })} />
                      </td>
                      <td className="num">
                        <input type="number" inputMode="numeric" value={s.quantity} onChange={(e) => setSheet(s.id, { quantity: Math.max(0, Math.round(num(e.target.value))) })} />
                      </td>
                      <td className="row-actions">
                        <button className="mini" title="Retirer" onClick={() => setSheets(stock.sheets.filter((x) => x.id !== s.id))}>
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {totalSheets > 0 && <p className="muted small">{totalSheets} panneau(x) et chute(s) en stock.</p>}
      </Section>

      <Section title="Quincaillerie, chants et consommables">
        <div className="table-wrap">
          <table className="edit compact">
            <thead>
              <tr>
                <th>Article</th>
                <th className="num">En stock</th>
                <th>Unité</th>
              </tr>
            </thead>
            <tbody>
              {workshop.catalog.map((c) => {
                const q = stock.items.find((i) => i.catalogItemId === c.id)?.quantity ?? 0;
                const isEdge = c.category === 'edge-band';
                return (
                  <tr key={c.id}>
                    <td>{c.name}</td>
                    <td className="num">
                      <input
                        type="number"
                        inputMode="decimal"
                        value={q ? (isEdge ? q / 1000 : q) : ''}
                        placeholder="0"
                        onChange={(e) => setItem(c.id, isEdge ? Math.round(num(e.target.value) * 1000) : Math.round(num(e.target.value)))}
                      />
                    </td>
                    <td className="small muted">{isEdge ? 'mètres' : c.packSize > 1 ? 'pièces' : 'unité'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

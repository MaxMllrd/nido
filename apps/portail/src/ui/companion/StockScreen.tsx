import { useState } from 'react';
import { emptyStock, type StockSheet } from '../../core/stock';
import type { Workshop } from '../../storage/repository';
import { Group, IosSegmented, NavBar, Row, Sheet, Stepper } from './ios';

export function StockScreen({ workshop, setWorkshop }: { workshop: Workshop; setWorkshop: (w: Workshop) => void }) {
  const stock = workshop.stock ?? emptyStock();
  const mats = workshop.materials;
  const [view, setView] = useState<'sheets' | 'items'>('sheets');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);

  const setSheets = (sheets: StockSheet[]) => setWorkshop({ ...workshop, stock: { ...stock, sheets } });
  const setItem = (catalogItemId: string, quantity: number) => {
    const items = stock.items.filter((i) => i.catalogItemId !== catalogItemId);
    if (quantity > 0) items.push({ catalogItemId, quantity });
    setWorkshop({ ...workshop, stock: { ...stock, items } });
  };

  const fullSheets = stock.sheets.filter((s) => s.kind === 'sheet').reduce((a, s) => a + s.quantity, 0);
  const offcuts = stock.sheets.filter((s) => s.kind === 'offcut').reduce((a, s) => a + s.quantity, 0);
  const itemsCount = stock.items.filter((i) => i.quantity > 0).length;

  const q = query.trim().toLowerCase();
  const byMat = mats
    .map((m) => ({ m, sheets: stock.sheets.filter((s) => s.materialId === m.id) }))
    .filter((g) => g.sheets.length && (!q || g.m.name.toLowerCase().includes(q)));
  const items = workshop.catalog.filter((c) => !q || c.name.toLowerCase().includes(q));

  return (
    <>
      <NavBar
        title="Stock"
        right={
          <button className="ios-icon-btn" aria-label="Ajouter un panneau" onClick={() => setAdding(true)}>
            +
          </button>
        }
      />
      <div className="ios-stats">
        <div>
          <strong>{fullSheets}</strong>
          <span>panneaux</span>
        </div>
        <div>
          <strong>{offcuts}</strong>
          <span>chutes</span>
        </div>
        <div>
          <strong>{itemsCount}</strong>
          <span>articles</span>
        </div>
      </div>
      <div className="ios-pad">
        <input className="ios-search" type="search" placeholder="Rechercher" value={query} onChange={(e) => setQuery(e.target.value)} />
        <IosSegmented
          value={view}
          onChange={setView}
          options={[
            { value: 'sheets', label: 'Panneaux et chutes' },
            { value: 'items', label: 'Quincaillerie' },
          ]}
        />
      </div>

      {view === 'sheets' &&
        (byMat.length === 0 ? (
          <div className="ios-empty">
            <p>Aucun panneau en stock.</p>
            <button className="ios-button" onClick={() => setAdding(true)}>
              Ajouter un panneau ou une chute
            </button>
          </div>
        ) : (
          byMat.map(({ m, sheets }) => (
            <Group key={m.id} title={m.name}>
              {sheets.map((s) => (
                <Row
                  key={s.id}
                  left={<span className={`ios-chip ${s.kind}`}>{s.kind === 'offcut' ? 'Chute' : 'Panneau'}</span>}
                  title={`${s.length} × ${s.width}`}
                  subtitle={`${s.thickness} mm`}
                  right={
                    <Stepper
                      value={s.quantity}
                      onChange={(v) => {
                        if (v === 0 && !confirm('Retirer ce panneau du stock ?')) return;
                        setSheets(v === 0 ? stock.sheets.filter((x) => x.id !== s.id) : stock.sheets.map((x) => (x.id === s.id ? { ...x, quantity: v } : x)));
                      }}
                    />
                  }
                />
              ))}
            </Group>
          ))
        ))}

      {view === 'items' && (
        <Group footer="Chants en mètres, le reste à la pièce.">
          {items.map((c) => {
            const isEdge = c.category === 'edge-band';
            const qty = stock.items.find((i) => i.catalogItemId === c.id)?.quantity ?? 0;
            const step = isEdge ? 1000 : c.packSize >= 50 ? 10 : 1;
            return (
              <Row
                key={c.id}
                title={c.name}
                subtitle={c.packLabel}
                right={<Stepper value={qty} step={step} onChange={(v) => setItem(c.id, v)} format={(v) => (isEdge ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)} m` : String(v))} />}
              />
            );
          })}
        </Group>
      )}

      <AddSheet
        open={adding}
        workshop={workshop}
        onClose={() => setAdding(false)}
        onAdd={(s) => {
          setSheets([...stock.sheets, s]);
          setAdding(false);
          setView('sheets');
        }}
      />
    </>
  );
}

function AddSheet(props: { open: boolean; workshop: Workshop; onClose: () => void; onAdd: (s: StockSheet) => void }) {
  const mats = props.workshop.materials;
  const [kind, setKind] = useState<StockSheet['kind']>('sheet');
  const [matId, setMatId] = useState(mats[0]?.id ?? '');
  const m = mats.find((x) => x.id === matId) ?? mats[0];
  const [thickness, setThickness] = useState(18);
  const t = m?.thicknesses.find((x) => x.thickness === thickness) ?? m?.thicknesses[0];
  const [length, setLength] = useState(0);
  const [width, setWidth] = useState(0);
  const [qty, setQty] = useState(1);
  const L = kind === 'sheet' && !length ? (t?.sheetLength ?? 2500) : length;
  const W = kind === 'sheet' && !width ? (t?.sheetWidth ?? 1220) : width;

  return (
    <Sheet
      open={props.open}
      title="Ajouter au stock"
      onClose={props.onClose}
      action={{
        label: 'Ajouter',
        disabled: !m || !t || L <= 0 || W <= 0,
        onClick: () => {
          props.onAdd({ id: `st-${Date.now().toString(36)}`, materialId: m!.id, thickness: t!.thickness, length: L, width: W, quantity: qty, kind });
          setLength(0);
          setWidth(0);
          setQty(1);
        },
      }}
    >
      <div className="ios-pad">
        <IosSegmented
          value={kind}
          onChange={(v) => {
            setKind(v);
            setLength(0);
            setWidth(0);
          }}
          options={[
            { value: 'sheet', label: 'Panneau entier' },
            { value: 'offcut', label: 'Chute' },
          ]}
        />
      </div>
      <Group>
        <label className="ios-row ios-field">
          <span className="ios-row-title">Matériau</span>
          <select value={m?.id} onChange={(e) => setMatId(e.target.value)}>
            {mats.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="ios-row ios-field">
          <span className="ios-row-title">Épaisseur</span>
          <select value={String(t?.thickness)} onChange={(e) => setThickness(Number(e.target.value))}>
            {m?.thicknesses.map((x) => (
              <option key={x.thickness} value={String(x.thickness)}>
                {x.thickness} mm
              </option>
            ))}
          </select>
        </label>
      </Group>
      <Group footer={kind === 'sheet' ? 'Format du panneau vendu, modifiable.' : 'Longueur dans le sens du fil.'}>
        <label className="ios-row ios-field">
          <span className="ios-row-title">Longueur</span>
          <input type="number" inputMode="numeric" placeholder={String(L)} value={length || (kind === 'sheet' ? L : '')} onChange={(e) => setLength(Number(e.target.value) || 0)} />
          <span className="ios-unit">mm</span>
        </label>
        <label className="ios-row ios-field">
          <span className="ios-row-title">Largeur</span>
          <input type="number" inputMode="numeric" placeholder={String(W)} value={width || (kind === 'sheet' ? W : '')} onChange={(e) => setWidth(Number(e.target.value) || 0)} />
          <span className="ios-unit">mm</span>
        </label>
        <Row title="Quantité" right={<Stepper value={qty} min={1} onChange={setQty} />} />
      </Group>
    </Sheet>
  );
}

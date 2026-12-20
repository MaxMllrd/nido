import { useState } from 'react';
import { defaultCatalog, defaultMaterials, type CatalogItem } from '../core/catalog';
import type { Material, MaterialThickness } from '../core/types';
import type { Workshop } from '../storage/repository';
import type { CloudSync } from '../storage/sync';
import { openExternal, Section } from './fields';
import { SyncPanel } from './SyncPanel';

const today = () => new Date().toISOString().slice(0, 10);
const num = (v: string) => {
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

/** Recherche du produit sur le site Leroy Merlin (via un moteur de recherche, sans dépendre de leurs adresses internes). */
export function priceSearchUrl(query: string) {
  return `https://www.google.com/search?q=${encodeURIComponent(`site:leroymerlin.fr ${query}`)}`;
}

export function WorkshopTab({ workshop, setWorkshop, sync, hideSync }: { workshop: Workshop; setWorkshop: (w: Workshop) => void; sync: CloudSync; hideSync?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const setMat = (id: string, patch: Partial<Material>) => setWorkshop({ ...workshop, materials: workshop.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const setTh = (m: Material, i: number, patch: Partial<MaterialThickness>) =>
    setMat(m.id, { thicknesses: m.thicknesses.map((t, j) => (j === i ? { ...t, ...patch, updatedAt: 'price' in patch || 'url' in patch ? today() : t.updatedAt } : t)) });
  const setItem = (id: string, patch: Partial<CatalogItem>) =>
    setWorkshop({ ...workshop, catalog: workshop.catalog.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: today() } : c)) });

  return (
    <div className="stack">
      {!hideSync && <SyncPanel sync={sync} />}

      <Section
        title="Matériaux"
        aside={
          <button
            onClick={() => {
              const id = `mat-${Date.now().toString(36)}`;
              setWorkshop({
                ...workshop,
                materials: [...workshop.materials, { id, name: 'Nouveau matériau', kind: 'other', hasGrain: true, maxShelfSpan18: 800, thicknesses: [{ thickness: 18, sheetLength: 2500, sheetWidth: 1220 }] }],
              });
              setOpen(id);
            }}
          >
            + Matériau
          </button>
        }
      >
        <p className="muted small">Chaque matériau a ses épaisseurs, avec le format du panneau et son prix. Clique sur un matériau pour le modifier.</p>
        <ul className="mat-list">
          {workshop.materials.map((m) => {
            const isOpen = open === m.id;
            return (
              <li key={m.id} className={isOpen ? 'open' : ''}>
                <button className="mat-row" onClick={() => setOpen(isOpen ? null : m.id)}>
                  <strong>{m.name}</strong>
                  <span className="muted small">
                    {m.thicknesses.map((t) => `${t.thickness}`).join(' · ')} mm{m.hasGrain ? ' · fil' : ''}
                  </span>
                  <span className="chev" aria-hidden>
                    {isOpen ? '▴' : '▾'}
                  </span>
                </button>
                {isOpen && (
                  <div className="mat-edit">
                    <div className="fields">
                      <label className="field">
                        <span className="field-label">Nom</span>
                        <input className="text" value={m.name} onChange={(e) => setMat(m.id, { name: e.target.value })} />
                      </label>
                      <label className="field">
                        <span className="field-label">Portée max étagère en 18 mm</span>
                        <input className="text" type="number" inputMode="decimal" value={m.maxShelfSpan18 ?? ''} onChange={(e) => setMat(m.id, { maxShelfSpan18: num(e.target.value) || undefined })} />
                      </label>
                      <label className="toggle">
                        <input type="checkbox" checked={m.hasGrain} onChange={(e) => setMat(m.id, { hasGrain: e.target.checked })} />
                        <span>Sens du fil (pas de rotation au calepinage)</span>
                      </label>
                    </div>
                    <div className="table-wrap">
                      <table className="edit compact">
                        <thead>
                          <tr>
                            <th className="num">Ép. mm</th>
                            <th className="num">Longueur</th>
                            <th className="num">Largeur</th>
                            <th className="num">Prix €</th>
                            <th>Lien produit</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {m.thicknesses.map((t, i) => (
                            <tr key={i}>
                              <td className="num">
                                <input type="number" inputMode="decimal" value={t.thickness} onChange={(e) => setTh(m, i, { thickness: num(e.target.value) })} />
                              </td>
                              <td className="num">
                                <input type="number" inputMode="decimal" value={t.sheetLength} onChange={(e) => setTh(m, i, { sheetLength: num(e.target.value) })} />
                              </td>
                              <td className="num">
                                <input type="number" inputMode="decimal" value={t.sheetWidth} onChange={(e) => setTh(m, i, { sheetWidth: num(e.target.value) })} />
                              </td>
                              <td className="num">
                                <input type="number" inputMode="decimal" step="0.01" value={t.price ?? ''} onChange={(e) => setTh(m, i, { price: e.target.value === '' ? undefined : num(e.target.value) })} />
                              </td>
                              <td>
                                <input type="url" placeholder="https://www.leroymerlin.fr/…" value={t.url ?? ''} onChange={(e) => setTh(m, i, { url: e.target.value || undefined })} />
                              </td>
                              <td className="row-actions">
                                <button className="mini" title="Chercher le prix sur Leroy Merlin" onClick={() => void openExternal(t.url || priceSearchUrl(`${m.name} ${t.thickness} mm`))}>
                                  🔎
                                </button>
                                <button className="mini" title="Supprimer cette épaisseur" disabled={m.thicknesses.length <= 1} onClick={() => setMat(m.id, { thicknesses: m.thicknesses.filter((_, j) => j !== i) })}>
                                  ×
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="actions">
                      <button onClick={() => setMat(m.id, { thicknesses: [...m.thicknesses, { ...(m.thicknesses.at(-1) ?? { thickness: 18, sheetLength: 2500, sheetWidth: 1220 }), price: undefined, url: undefined }] })}>
                        + Épaisseur
                      </button>
                      <button
                        className="danger"
                        disabled={workshop.materials.length <= 1}
                        onClick={() => {
                          if (confirm(`Supprimer « ${m.name} » ?`)) setWorkshop({ ...workshop, materials: workshop.materials.filter((x) => x.id !== m.id) });
                        }}
                      >
                        Supprimer le matériau
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        title="Quincaillerie, chants et consommables"
        aside={
          <button
            onClick={() => {
              if (confirm('Remettre les matériaux et les prix par défaut ? Tes modifications seront perdues.')) {
                setWorkshop({ materials: structuredClone(defaultMaterials), catalog: structuredClone(defaultCatalog) });
              }
            }}
          >
            Valeurs par défaut
          </button>
        }
      >
        <div className="table-wrap">
          <table className="edit compact">
            <thead>
              <tr>
                <th>Article</th>
                <th>Vendu par</th>
                <th className="num">Prix €</th>
                <th>Lien produit</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {workshop.catalog.map((c) => (
                <tr key={c.id}>
                  <td>
                    <input value={c.name} onChange={(e) => setItem(c.id, { name: e.target.value })} />
                  </td>
                  <td className="small">{c.packLabel}</td>
                  <td className="num">
                    <input type="number" inputMode="decimal" step="0.01" value={c.price} onChange={(e) => setItem(c.id, { price: num(e.target.value) })} />
                  </td>
                  <td>
                    <input type="url" placeholder="https://…" value={c.url ?? ''} onChange={(e) => setItem(c.id, { url: e.target.value || undefined })} />
                  </td>
                  <td className="row-actions">
                    <button className="mini" title="Chercher le prix sur Leroy Merlin" onClick={() => void openExternal(c.url || priceSearchUrl(c.name))}>
                      🔎
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Prix de départ indicatifs. Leroy Merlin n'a pas d'accès officiel à ses prix : 🔎 ouvre la recherche du produit pour vérifier et coller le bon prix.</p>
      </Section>
    </div>
  );
}

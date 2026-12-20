import { defaultCatalog, defaultMaterials, type CatalogItem } from '../core/catalog';
import type { SheetMaterial } from '../core/types';
import type { Workshop } from '../storage/repository';
import type { CloudSync } from '../storage/sync';
import { Section } from './fields';
import { SyncPanel } from './SyncPanel';

export function WorkshopTab({ workshop, setWorkshop, sync }: { workshop: Workshop; setWorkshop: (w: Workshop) => void; sync: CloudSync }) {
  const setMat = (id: string, patch: Partial<SheetMaterial>) =>
    setWorkshop({ ...workshop, materials: workshop.materials.map((m) => (m.id === id ? { ...m, ...patch } : m)) });
  const setItem = (id: string, patch: Partial<CatalogItem>) =>
    setWorkshop({
      ...workshop,
      catalog: workshop.catalog.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : c)),
    });
  const num = (v: string) => {
    const n = parseFloat(v.replace(',', '.'));
    return Number.isFinite(n) ? n : 0;
  };

  return (
    <div className="stack">
      <SyncPanel sync={sync} />
      <Section
        title="Panneaux et planches"
        aside={
          <button
            className="no-print"
            onClick={() => {
              const id = `mat-${Date.now().toString(36)}`;
              setWorkshop({
                ...workshop,
                materials: [
                  ...workshop.materials,
                  { id, name: 'Nouvelle matière 18 mm', kind: 'other', thickness: 18, sheetLength: 2500, sheetWidth: 1220, hasGrain: true, maxShelfSpan: 800 },
                ],
              });
            }}
          >
            Ajouter une matière
          </button>
        }
      >
        <p className="muted">Formats et épaisseurs des panneaux que tu achètes. Le sens du fil empêche les pièces de pivoter au calepinage.</p>
        <div className="table-wrap">
          <table className="edit">
            <thead>
              <tr>
                <th>Nom</th>
                <th className="num">Ép.</th>
                <th className="num">Longueur</th>
                <th className="num">Largeur</th>
                <th>Fil</th>
                <th className="num">Portée max étagère</th>
              </tr>
            </thead>
            <tbody>
              {workshop.materials.map((m) => (
                <tr key={m.id}>
                  <td>
                    <input value={m.name} onChange={(e) => setMat(m.id, { name: e.target.value })} />
                  </td>
                  <td className="num">
                    <input type="number" inputMode="decimal" value={m.thickness} onChange={(e) => setMat(m.id, { thickness: num(e.target.value) })} />
                  </td>
                  <td className="num">
                    <input type="number" inputMode="decimal" value={m.sheetLength} onChange={(e) => setMat(m.id, { sheetLength: num(e.target.value) })} />
                  </td>
                  <td className="num">
                    <input type="number" inputMode="decimal" value={m.sheetWidth} onChange={(e) => setMat(m.id, { sheetWidth: num(e.target.value) })} />
                  </td>
                  <td>
                    <input type="checkbox" checked={m.hasGrain} onChange={(e) => setMat(m.id, { hasGrain: e.target.checked })} />
                  </td>
                  <td className="num">
                    <input type="number" inputMode="decimal" value={m.maxShelfSpan ?? ''} onChange={(e) => setMat(m.id, { maxShelfSpan: num(e.target.value) || undefined })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="Catalogue de prix"
        aside={
          <button
            className="no-print"
            onClick={() => {
              if (confirm('Remettre les panneaux et les prix par défaut ? Tes modifications seront perdues.')) {
                setWorkshop({ materials: structuredClone(defaultMaterials), catalog: structuredClone(defaultCatalog) });
              }
            }}
          >
            Valeurs par défaut
          </button>
        }
      >
        <p className="muted">
          Prix de départ indicatifs : mets-les à jour avec ceux de ton magasin. Tu peux coller le lien de la fiche produit pour l'ouvrir depuis la liste d'achat.
        </p>
        <div className="table-wrap">
          <table className="edit">
            <thead>
              <tr>
                <th>Article</th>
                <th>Conditionnement</th>
                <th className="num">Prix €</th>
                <th>Lien produit</th>
                <th>Mis à jour</th>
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
                  <td className="small">{c.updatedAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}

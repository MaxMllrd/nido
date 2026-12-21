import { useCallback, useEffect, useState } from 'react';
import { Toggle, depuis, duree } from '../ui';
import { loadAdminApps, modifierApp, type AdminApp } from './data';

/**
 * Catalogue des applis, vu par l'admin : activer / désactiver pour tout le monde,
 * renommer, changer l'icône, la catégorie, l'ordre et le petit message affiché.
 * Chaque modification est relue au serveur juste après (le serveur fait foi).
 */
const CATEGORIES: { v: string; l: string }[] = [
  { v: 'bricolage', l: 'Bricolage' },
  { v: 'learning', l: 'Learning' },
  { v: 'maison', l: 'Maison' },
  { v: 'loisirs', l: 'Loisirs' },
  { v: 'autres', l: 'Autres' },
];

export function AppsTab() {
  const [apps, setApps] = useState<AdminApp[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const refresh = useCallback(() => loadAdminApps().then((a) => (setApps(a), setErr(null)), (e: Error) => setErr(e.message)), []);
  useEffect(() => void refresh(), [refresh]);

  const save = async (id: string, patch: Parameters<typeof modifierApp>[1]) => {
    try {
      await modifierApp(id, patch);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
    await refresh();
  };

  return (
    <div>
      <section className="p-section">
        <div className="p-section-head">
          <h2>Catalogue des applis</h2>
          <p>Une appli désactivée disparaît pour tout le monde (les données restent). Usage sur 30 jours.</p>
        </div>
        {err && <p className="p-error">{err}</p>}
        <ul className="p-order p-apps-admin">
          {apps === null && <li className="p-card-skeleton p-inbox-skel" />}
          {apps?.map((a) => (
            <li key={a.id} className={a.actif ? '' : 'off'}>
              <span className="p-order-icon" style={{ background: a.couleur_claire, color: a.couleur }} aria-hidden>
                {a.icone}
              </span>
              <span className="p-order-name">
                <strong>
                  {a.nom} <small className="p-muted">· {CATEGORIES.find((c) => c.v === a.categorie)?.l ?? a.categorie}</small>
                </strong>
                <small>
                  {duree(a.secondes_30j)} · {a.utilisateurs_30j} utilisateur{a.utilisateurs_30j > 1 ? 's' : ''}
                  {a.derniere_utilisation ? ` · utilisée ${depuis(a.derniere_utilisation)}` : ' · jamais utilisée'}
                  {a.masquee_par ? ` · masquée par ${a.masquee_par}` : ''}
                  {a.bloquee_pour ? ` · bloquée pour ${a.bloquee_pour}` : ''}
                </small>
              </span>
              <button className="p-btn small ghost" onClick={() => setEdit(edit === a.id ? null : a.id)}>
                {edit === a.id ? 'Fermer' : 'Modifier'}
              </button>
              <Toggle checked={a.actif} label={`${a.nom} active pour tout le monde`} onChange={(on) => void save(a.id, { actif: on })} />
              {edit === a.id && <AppForm a={a} onSave={(p) => void save(a.id, p).then(() => setEdit(null))} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function AppForm({ a, onSave }: { a: AdminApp; onSave: (p: Parameters<typeof modifierApp>[1]) => void }) {
  const [nom, setNom] = useState(a.nom);
  const [icone, setIcone] = useState(a.icone);
  const [description, setDescription] = useState(a.description);
  const [note, setNote] = useState(a.note ?? '');
  const [categorie, setCategorie] = useState(a.categorie);
  const [ordre, setOrdre] = useState(String(a.ordre));
  return (
    <form
      className="p-app-form p-fields"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ nom, icone, description, note, categorie, ordre: Number(ordre) || a.ordre });
      }}
    >
      <label className="p-field">
        <span>Nom</span>
        <input value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} required />
      </label>
      <label className="p-field">
        <span>Icône (emoji)</span>
        <input value={icone} maxLength={8} onChange={(e) => setIcone(e.target.value)} />
      </label>
      <label className="p-field">
        <span>Catégorie</span>
        <select className="p-select" value={categorie} onChange={(e) => setCategorie(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c.v} value={c.v}>
              {c.l}
            </option>
          ))}
        </select>
      </label>
      <label className="p-field">
        <span>Ordre</span>
        <input type="number" value={ordre} onChange={(e) => setOrdre(e.target.value)} />
      </label>
      <label className="p-field p-field-wide">
        <span>Description</span>
        <input value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="p-field p-field-wide">
        <span>Petit message (ex. « en maintenance »)</span>
        <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="p-field-wide">
        <button className="p-btn small" type="submit">
          Enregistrer
        </button>
      </div>
    </form>
  );
}

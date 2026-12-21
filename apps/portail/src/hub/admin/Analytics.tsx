import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { surveiller } from '../../lib/serveur';
import { watchAdmin, type App } from '../portail';
import { Avatar, Segmented, depuis, duree } from '../ui';
import { RAISONS, csv, loadAnalytics, loadUsers, telecharger, type AdminUser, type Analytics, type Cle } from './data';

/**
 * Page Analytics (admin) : tout est calculé par le serveur (portail_admin_analytics),
 * en heure de Paris, à partir des connexions réelles (connexion → déconnexion ou inactivité).
 * Rechargée toutes les minutes et à chaque connexion qui commence ou finit.
 */
type Periode = '1' | '7' | '30' | '90';
type Mesure = 'secondes' | 'utilisateurs' | 'connexions';
const JOURS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const PLATEFORMES: Record<string, string> = { web: 'Navigateur', 'appli-mere': 'Appli Nido', 'appli-ecran-accueil': 'Écran d’accueil' };
const APPLI_TABLE: Record<string, string> = { core: 'Nido', parley: 'Parley', homy: 'Homy', loisirs: 'Loisirs', autodiag: 'Auto dIAg', diay: 'dIAy' };
/** « parley_placement_tests » → « Parley · placement tests ». */
const nomTable = (t: string) => {
  const [app, ...reste] = t.split('_');
  return `${APPLI_TABLE[app] ?? app} · ${reste.join(' ')}`;
};

const userFromHash = () => new URLSearchParams(location.hash.split('?')[1] ?? '').get('u');

export function AnalyticsPage({ apps }: { apps: App[] }) {
  const [periode, setPeriode] = useState<Periode>('30');
  const [user, setUser] = useState<string | null>(userFromHash);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [data, setData] = useState<Analytics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [maj, setMaj] = useState<Date | null>(null);

  const refresh = useCallback(
    () =>
      loadAnalytics(Number(periode), user).then(
        (d) => (setData(d), setErr(null), setMaj(new Date())),
        (e: Error) => setErr(e.message),
      ),
    [periode, user],
  );
  useEffect(() => {
    // Relu chaque minute quand l'onglet est visible, au retour sur l'onglet et dès qu'une connexion bouge.
    const s = surveiller(refresh, { periode: 60_000 });
    const stop = watchAdmin((w) => w === 'sessions' && void s.recharger());
    return () => (s.arreter(), stop());
  }, [refresh]);
  useEffect(() => void loadUsers().then(setUsers, () => {}), []);
  useEffect(() => {
    const onHash = () => setUser(userFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const choisirUser = (id: string | null) => {
    setUser(id);
    history.replaceState(null, '', id ? `#analytics?u=${id}` : '#analytics');
  };

  const appName = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.nom ?? id) : 'Accueil');
  const appIcon = (id: string | null) => (id ? (apps.find((a) => a.id === id)?.icone ?? '▫️') : '🏠');
  const k = data?.kpi;

  const exporter = () => {
    if (!data) return;
    telecharger(`nido-analytics-par-jour-${periode}j.csv`, csv(data.par_jour.map((d) => ({ ...d, minutes: Math.round(d.secondes / 60) }))), 'text/csv');
  };

  return (
    <div className="p-page p-admin p-analytics">
      <header className="p-page-head">
        <h1>Analytics</h1>
        <a className="p-btn small ghost" href="#admin">
          ← Console admin
        </a>
      </header>
      <div className="p-toolbar">
        <Segmented
          value={periode}
          onChange={setPeriode}
          options={[
            { v: '1', l: '24 h' },
            { v: '7', l: '7 j' },
            { v: '30', l: '30 j' },
            { v: '90', l: '90 j' },
          ]}
        />
        <select className="p-select" value={user ?? ''} onChange={(e) => choisirUser(e.target.value || null)} aria-label="Limiter à un utilisateur">
          <option value="">Tous les utilisateurs</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nom}
            </option>
          ))}
        </select>
        <button className="p-btn small ghost" onClick={exporter} disabled={!data}>
          ⬇︎ CSV
        </button>
        {maj && <small className="p-muted">Calculé par le serveur à {maj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>}
      </div>
      {err && <p className="p-error">Impossible de charger l’analytics : {err}</p>}
      {!data && !err && <div className="p-skeleton" />}

      {data && k && (
        <>
          <div className="p-stats p-stats-wide">
            <Kpi label="Utilisateurs actifs" value={String(k.utilisateurs_actifs)} avant={k.utilisateurs_actifs_avant} now={k.utilisateurs_actifs} />
            <Kpi label="Temps en ligne" value={duree(k.secondes)} avant={k.secondes_avant} now={k.secondes} />
            <Kpi label="Connexions" value={String(k.connexions)} avant={k.connexions_avant} now={k.connexions} />
            <Kpi label="Durée médiane" value={duree(k.duree_mediane)} sub={`moyenne ${duree(k.duree_moyenne)} · max ${duree(k.duree_max)}`} />
            <Kpi label="En ligne maintenant" value={String(k.en_ligne)} live={k.en_ligne > 0} />
            <Kpi label="Actifs 24 h · 7 j · 30 j" value={`${k.actifs_24h} · ${k.actifs_7j} · ${k.actifs_30j}`} sub={`sur ${k.utilisateurs_total} compte${k.utilisateurs_total > 1 ? 's' : ''}`} />
            <Kpi label="Nouveaux inscrits" value={String(k.inscrits_periode)} />
            <Kpi label="Ouvertures d’applis" value={String(k.ouvertures_applis)} sub={`${duree(k.secondes_applis)} dans les applis`} />
          </div>

          <ParJour data={data} />

          <div className="p-admin-grid">
            <Section titre="Quand Nido est utilisé" sous="Temps passé par jour de la semaine et heure de début (heure de Paris).">
              <Heatmap heures={data.heures} />
            </Section>
            <Section titre="Durée des connexions" sous="Nombre de connexions par tranche de durée.">
              <Barres items={data.durees.map((d) => ({ cle: d.tranche, label: d.tranche, valeur: d.connexions, texte: `${d.connexions}` }))} />
            </Section>
          </div>

          <Section titre="Applis" sous="Temps réel passé dans chaque appli sur la période.">
            <table className="p-table">
              <thead>
                <tr>
                  <th>Appli</th>
                  <th className="p-num">Temps</th>
                  <th aria-label="Part du temps" />
                  <th className="p-num">Ouvertures</th>
                  <th className="p-num">Durée moy.</th>
                  <th className="p-num">Utilisateurs</th>
                  <th className="p-num">Jours actifs</th>
                  <th>Dernière fois</th>
                </tr>
              </thead>
              <tbody>
                {data.applis.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-muted">
                      Aucune appli ouverte sur la période.
                    </td>
                  </tr>
                )}
                {data.applis.map((a) => (
                  <tr key={a.app_id}>
                    <td>
                      {appIcon(a.app_id)} {appName(a.app_id)}
                    </td>
                    <td className="p-num">{duree(a.secondes)}</td>
                    <td className="p-bar-cell">
                      <span className="p-bar">
                        <span style={{ width: `${(a.secondes / Math.max(1, data.applis[0].secondes)) * 100}%` }} />
                      </span>
                    </td>
                    <td className="p-num">{a.ouvertures}</td>
                    <td className="p-num">{duree(a.moyenne)}</td>
                    <td className="p-num">{a.utilisateurs}</td>
                    <td className="p-num">{a.jours_actifs}</td>
                    <td>{depuis(a.derniere)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          {!user && (
            <Section titre="Utilisateurs" sous="Classés par temps en ligne. Évolution par rapport à la période précédente de même durée.">
              <table className="p-table">
                <thead>
                  <tr>
                    <th>Utilisateur</th>
                    <th className="p-num">Temps</th>
                    <th className="p-num">Évolution</th>
                    <th className="p-num">Connexions</th>
                    <th className="p-num">Durée moy.</th>
                    <th className="p-num">Jours actifs</th>
                    <th>Appli favorite</th>
                    <th>Dernière activité</th>
                  </tr>
                </thead>
                <tbody>
                  {data.utilisateurs.map((u) => (
                    <tr key={u.id} className="p-row-link" onClick={() => choisirUser(u.id)} title="Voir son analytics">
                      <td>
                        <span className="p-user-inline">
                          <Avatar emoji={u.avatar ?? ''} name={u.nom} /> {u.nom}
                        </span>
                      </td>
                      <td className="p-num">{duree(u.secondes)}</td>
                      <td className="p-num">
                        <Delta now={u.secondes} avant={u.secondes_avant} />
                      </td>
                      <td className="p-num">{u.connexions}</td>
                      <td className="p-num">{duree(u.moyenne)}</td>
                      <td className="p-num">{u.jours_actifs}</td>
                      <td>{u.appli_favorite ? `${appIcon(u.appli_favorite)} ${appName(u.appli_favorite)}` : '–'}</td>
                      <td>{depuis(u.dernier)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}

          <div className="p-admin-grid p-grid-3">
            <Section titre="Plateformes">
              <Repartition items={data.plateformes} nom={(c) => PLATEFORMES[c] ?? c} />
            </Section>
            <Section titre="Systèmes">
              <Repartition items={data.systemes} />
            </Section>
            <Section titre="Navigateurs">
              <Repartition items={data.navigateurs} />
            </Section>
          </div>

          <div className="p-admin-grid">
            <Section titre="Comment les connexions se terminent" sous="Déconnexion, onglet fermé, arrière-plan ou 5 min sans action.">
              <Barres items={data.fins.map((f) => ({ cle: f.cle, label: RAISONS[f.cle] ?? f.cle, valeur: f.connexions, texte: String(f.connexions) }))} />
            </Section>
            <Section titre="Fidélité" sous="Par rapport à la période précédente de même durée.">
              <dl className="p-kv">
                <dt>Actifs la période précédente</dt>
                <dd>{data.retention.avant}</dd>
                <dt>Revenus cette période</dt>
                <dd>
                  {data.retention.revenus}
                  {data.retention.avant > 0 ? ` (${Math.round((data.retention.revenus / data.retention.avant) * 100)} %)` : ''}
                </dd>
                <dt>Nouveaux actifs</dt>
                <dd>{data.retention.nouveaux}</dd>
                <dt>Messages envoyés à l’admin</dt>
                <dd>{k.messages}</dd>
              </dl>
            </Section>
          </div>

          {(data.annonces.length > 0 || data.contenus.length > 0) && (
            <div className="p-admin-grid">
              {data.annonces.length > 0 && (
                <Section titre="Annonces" sous="Part des destinataires qui l’ont vue.">
                  <Barres
                    items={data.annonces.map((a) => ({
                      cle: String(a.id),
                      label: a.titre,
                      valeur: a.destinataires ? a.vues / a.destinataires : 0,
                      max: 1,
                      texte: `${a.vues}/${a.destinataires}`,
                    }))}
                  />
                </Section>
              )}
              {data.contenus.length > 0 && (
                <Section titre="Contenus dans les applis" sous="Nombre d’éléments enregistrés (jamais leur contenu).">
                  <table className="p-table compact">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th className="p-num">Total</th>
                        <th className="p-num">Créés sur la période</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.contenus.map((c) => (
                        <tr key={c.table}>
                          <td>{nomTable(c.table)}</td>
                          <td className="p-num">{c.total}</td>
                          <td className="p-num">{c.periode ?? '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Section>
              )}
            </div>
          )}

          <p className="p-muted p-small p-analytics-note">
            Temps en ligne = de la connexion à la déconnexion, à la fermeture, à la mise en arrière-plan ou à la dernière action avant 5 min
            d’inactivité. Données gardées {data.conservation.portail_sessions ?? 90} jours (connexions) et {data.conservation.portail_app_usage ?? 180} jours
            (applis), puis effacées automatiquement.
            {k.premiere_donnee ? ` Première donnée : ${new Date(k.premiere_donnee).toLocaleDateString('fr-FR')}.` : ''}
          </p>
        </>
      )}
    </div>
  );
}

/* ---------- Petits composants ---------- */

function Section({ titre, sous, children }: { titre: string; sous?: string; children: ReactNode }) {
  return (
    <section className="p-section">
      <div className="p-section-head">
        <h2>{titre}</h2>
        {sous && <p>{sous}</p>}
      </div>
      {children}
    </section>
  );
}

function Delta({ now, avant }: { now: number; avant: number }) {
  if (!avant) return now ? <span className="p-delta up">nouveau</span> : <span className="p-muted">–</span>;
  const pct = Math.round(((now - avant) / avant) * 100);
  return <span className={`p-delta ${pct > 0 ? 'up' : pct < 0 ? 'down' : ''}`}>{pct > 0 ? `▲ +${pct} %` : pct < 0 ? `▼ ${pct} %` : '= 0 %'}</span>;
}

function Kpi({ label, value, avant, now, sub, live }: { label: string; value: string; avant?: number; now?: number; sub?: string; live?: boolean }) {
  return (
    <div className="p-stat">
      <small>
        {live && <span className="p-dot on" aria-hidden />} {label}
      </small>
      <strong>{value}</strong>
      {avant !== undefined && now !== undefined && (
        <small className="p-stat-sub">
          <Delta now={now} avant={avant} /> vs période préc.
        </small>
      )}
      {sub && <small className="p-stat-sub p-muted">{sub}</small>}
    </div>
  );
}

/** Barres horizontales simples, une seule série (valeur relative au maximum). */
function Barres({ items }: { items: { cle: string; label: string; valeur: number; texte: string; max?: number }[] }) {
  const max = Math.max(1e-9, ...items.map((i) => i.max ?? i.valeur));
  if (!items.length) return <p className="p-muted">Pas encore de données.</p>;
  return (
    <ul className="p-bars">
      {items.map((i) => (
        <li key={i.cle}>
          <span className="p-bar-label">{i.label}</span>
          <span className="p-bar" title={`${i.label} : ${i.texte}`}>
            <span style={{ width: `${(i.valeur / max) * 100}%` }} />
          </span>
          <span className="p-bar-val">{i.texte}</span>
        </li>
      ))}
    </ul>
  );
}

function Repartition({ items, nom = (c) => c }: { items: Cle[]; nom?: (c: string) => string }) {
  const total = items.reduce((t, i) => t + (i.secondes ?? 0), 0);
  return (
    <Barres
      items={items.map((i) => ({
        cle: i.cle,
        label: nom(i.cle),
        valeur: i.secondes ?? 0,
        texte: `${total ? Math.round(((i.secondes ?? 0) / total) * 100) : 0} % · ${i.connexions}×`,
      }))}
    />
  );
}

/** Évolution jour par jour : une mesure à la fois (jamais deux échelles sur le même graphique). */
function ParJour({ data }: { data: Analytics }) {
  const [mesure, setMesure] = useState<Mesure>('secondes');
  const [tableau, setTableau] = useState(false);
  const [survol, setSurvol] = useState<number | null>(null);
  const jours = data.par_jour;
  const val = (d: Analytics['par_jour'][number]) => d[mesure];
  const max = Math.max(1, ...jours.map(val));
  const fmt = (v: number) => (mesure === 'secondes' ? duree(v) : String(v));
  const fmtJour = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const W = 720;
  const H = 180;
  const pas = W / Math.max(1, jours.length);
  const larg = Math.max(2, Math.min(28, pas - 2));
  const etiquettes = useMemo(() => {
    const n = jours.length;
    const every = n <= 8 ? 1 : n <= 31 ? 7 : 14;
    return jours.map((_, i) => i % every === 0 || (i === n - 1 && (n - 1) % every >= every / 2));
  }, [jours]);

  return (
    <section className="p-section">
      <div className="p-section-head p-section-head-row">
        <div>
          <h2>Jour par jour</h2>
          <p>Chaque connexion compte le jour où elle commence (heure de Paris).</p>
        </div>
        <div className="p-row-gap">
          <Segmented
            value={mesure}
            onChange={setMesure}
            options={[
              { v: 'secondes', l: 'Temps' },
              { v: 'utilisateurs', l: 'Utilisateurs' },
              { v: 'connexions', l: 'Connexions' },
            ]}
          />
          <button className="p-btn small ghost" onClick={() => setTableau(!tableau)}>
            {tableau ? 'Graphique' : 'Tableau'}
          </button>
        </div>
      </div>
      {tableau ? (
        <table className="p-table compact">
          <thead>
            <tr>
              <th>Jour</th>
              <th className="p-num">Temps</th>
              <th className="p-num">Utilisateurs</th>
              <th className="p-num">Connexions</th>
              <th className="p-num">Inscrits</th>
            </tr>
          </thead>
          <tbody>
            {[...jours].reverse().map((d) => (
              <tr key={d.jour}>
                <td>{fmtJour(d.jour)}</td>
                <td className="p-num">{duree(d.secondes)}</td>
                <td className="p-num">{d.utilisateurs}</td>
                <td className="p-num">{d.connexions}</td>
                <td className="p-num">{d.inscrits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="p-chart" onMouseLeave={() => setSurvol(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Évolution par jour : ${mesure}`} preserveAspectRatio="none">
            {[0.5, 1].map((f) => (
              <line key={f} x1={0} x2={W} y1={H - H * f} y2={H - H * f} className="p-grid-line" />
            ))}
            <line x1={0} x2={W} y1={H} y2={H} className="p-axis-line" />
            {jours.map((d, i) => {
              const h = (val(d) / max) * (H - 8);
              const x = i * pas + (pas - larg) / 2;
              return (
                <g key={d.jour} onMouseEnter={() => setSurvol(i)} onFocus={() => setSurvol(i)} tabIndex={0}>
                  <rect x={i * pas} y={0} width={pas} height={H} fill="transparent" />
                  {h > 0 && <rect x={x} y={H - h} width={larg} height={h} rx={Math.min(4, larg / 2)} className={`p-bar-mark ${survol === i ? 'on' : ''}`} />}
                </g>
              );
            })}
          </svg>
          <div className="p-chart-x" aria-hidden>
            {jours.map((d, i) =>
              etiquettes[i] ? (
                <span key={d.jour} style={{ left: `${((i + 0.5) / jours.length) * 100}%` }}>
                  {new Date(`${d.jour}T12:00:00`).toLocaleDateString('fr-FR', jours.length > 8 ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' })}
                </span>
              ) : null,
            )}
          </div>
          <span className="p-chart-max">{fmt(max)}</span>
          {survol !== null && jours[survol] && (
            <div className="p-tooltip" style={{ left: `${((survol + 0.5) / jours.length) * 100}%` }}>
              <strong>{fmtJour(jours[survol].jour)}</strong>
              <span>Temps : {duree(jours[survol].secondes)}</span>
              <span>Utilisateurs : {jours[survol].utilisateurs}</span>
              <span>Connexions : {jours[survol].connexions}</span>
              {jours[survol].inscrits > 0 && <span>Inscrits : {jours[survol].inscrits}</span>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Carte de chaleur jour × heure : une seule teinte, plus foncé = plus de temps. */
function Heatmap({ heures }: { heures: Analytics['heures'] }) {
  const [survol, setSurvol] = useState<{ j: number; h: number } | null>(null);
  const grille = new Map(heures.map((c) => [`${c.jour}-${c.heure}`, c]));
  const max = Math.max(1, ...heures.map((c) => c.secondes));
  const cell = survol ? grille.get(`${survol.j}-${survol.h}`) : undefined;
  return (
    <div className="p-heatmap" onMouseLeave={() => setSurvol(null)}>
      <div className="p-heat-grid" role="table" aria-label="Temps passé par jour et par heure">
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="p-heat-h">
            {h % 3 === 0 ? h : ''}
          </span>
        ))}
        {JOURS.map((nom, j) => (
          <div key={nom} className="p-heat-row" role="row">
            <span className="p-heat-d">{nom}</span>
            {Array.from({ length: 24 }, (_, h) => {
              const c = grille.get(`${j + 1}-${h}`);
              const niveau = c ? Math.ceil((c.secondes / max) * 4) : 0;
              return (
                <span
                  key={h}
                  role="cell"
                  className={`p-heat-c n${niveau}`}
                  onMouseEnter={() => setSurvol({ j: j + 1, h })}
                  aria-label={`${nom} ${h} h : ${c ? duree(c.secondes) : 'rien'}`}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="p-muted p-small p-heat-info">
        {survol
          ? `${JOURS[survol.j - 1]} ${survol.h} h–${survol.h + 1} h : ${cell ? `${duree(cell.secondes)} · ${cell.connexions} connexion${cell.connexions > 1 ? 's' : ''}` : 'aucune activité'}`
          : 'Survole une case pour le détail.'}
        <span className="p-heat-legend" aria-hidden>
          moins <i className="p-heat-c n1" /> <i className="p-heat-c n2" /> <i className="p-heat-c n3" /> <i className="p-heat-c n4" /> plus
        </span>
      </p>
    </div>
  );
}

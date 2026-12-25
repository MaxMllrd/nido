import { lazy, Suspense, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { SITE_URL } from '../../config';
import { useServeur } from '../../lib/serveur';
import { loadUsers, type AdminUser } from '../admin/data';
import { Segmented, depuis, fmtDate } from '../ui';
import {
  attendreResultat,
  delier,
  demander,
  donnerAcces,
  lireBase,
  lireMesures,
  morceaux,
  nouveauCode,
  octets,
  reglerPrise,
  retirerPrise,
  type ActionAdmin,
  type Mesure,
  type Statut,
  type VueAdmin,
} from './donnees';
import { EtrePrevenu } from './ServeurPage';
import { nettoyer, verifierCode } from '../DoubleAuth';

const Terminal = lazy(() => import('./Terminal'));
const COMMANDE = `curl -fsSL ${SITE_URL}/tour/installer.sh | sudo bash`;

/** Tout ce que seul l'admin voit : la base refuse ces données à un accès simple. */
type Suivi = { action: string; etat: 'attente' | 'ok' | 'erreur'; texte: string };
const NOMS: Record<string, string> = {
  allumer: 'Allumer', eteindre: 'Éteindre', redemarrer: 'Redémarrer', maj_verifier: 'Chercher les mises à jour', maj_installer: 'Installer les mises à jour',
  nettoyer: 'Faire de la place', journaux: 'Lire les journaux', service_redemarrer: 'Relancer le service', conteneur_demarrer: 'Démarrer le conteneur',
  conteneur_arreter: 'Arrêter le conteneur', conteneur_redemarrer: 'Relancer le conteneur',
};
const STATUTS: Record<Statut, string> = { en_attente: 'en attente', pris: 'en cours', fait: 'fait', echec: 'échec', expire: 'périmé', annule: 'annulé' };

export function ServeurAdmin({ v, recharger }: { v: VueAdmin; recharger: () => Promise<void> }) {
  const [suivi, setSuivi] = useState<Suivi | null>(null);
  const [journal, setJournal] = useState<{ nom: string; texte: string } | null>(null);
  const e = v.etat;
  const pret = v.situation === 'allumee' && suivi?.etat !== 'attente';

  const lancer = async (action: ActionAdmin, cible?: string) => {
    const nom = `${NOMS[action]}${cible ? ` : ${cible}` : ''}`;
    setSuivi({ action: nom, etat: 'attente', texte: 'demandé à la tour, réponse d’ici 15 à 30 secondes.' });
    try {
      const r = await attendreResultat(await demander(action, cible), action === 'maj_installer' ? 1800 : 120);
      if (action === 'journaux') setJournal({ nom: cible!, texte: r });
      setSuivi({ action: nom, etat: 'ok', texte: action === 'journaux' ? 'reçu, affiché en haut de la page.' : r && r !== cible ? r : 'fait.' });
    } catch (err) {
      setSuivi({ action: nom, etat: 'erreur', texte: (err as Error).message });
    }
    await recharger();
  };
  const Bouton = ({ action, cible, children }: { action: ActionAdmin; cible?: string; children: ReactNode }) => (
    <button className="p-btn small ghost" disabled={!pret} onClick={() => void lancer(action, cible)}>
      {children}
    </button>
  );

  if (v.situation === 'non_reliee')
    return (
      <>
        <Relier recharger={recharger} />
        <Acces v={v} recharger={recharger} />
      </>
    );

  const maj = e?.mises_a_jour;
  const racine = e?.disques?.find((d) => d.point === '/');
  return (
    <>
      {suivi && (
        <p className={`s-suivi ${suivi.etat}`} role="status">
          {suivi.etat === 'attente' && <span className="p-spin s-spin" />}
          <strong>{suivi.action}</strong> {suivi.texte}
        </p>
      )}
      {journal && (
        <section className="p-section" ref={(n) => n?.scrollIntoView({ block: 'nearest' })}>
          <div className="p-section-head p-section-head-row">
            <h2>Journal : {journal.nom}</h2>
            <button className="p-btn small ghost" onClick={() => setJournal(null)}>
              Fermer
            </button>
          </div>
          <pre className="s-journal">{journal.texte}</pre>
        </section>
      )}
      {v.situation === 'allumee' && e && <InviteDeCommande prete={!!e.terminal} recharger={recharger} />}
      {!e && <div className="p-empty">En attente du premier état de la tour.</div>}
      {e && (
        <>
          {v.situation !== 'allumee' && v.dernier_signe && <p className="p-muted">Dernier état connu, {depuis(v.dernier_signe)}.</p>}
          <div className="p-stats">
            <Tuile nom="Processeur" valeur={e.cpu?.pourcent != null ? `${Math.round(e.cpu.pourcent)} %` : '–'} sous={e.cpu ? `${e.cpu.coeurs} cœurs, charge ${e.cpu.charge?.[0] ?? '–'}` : undefined} />
            <Tuile nom="Mémoire" valeur={e.memoire ? `${Math.round(e.memoire.pourcent)} %` : '–'} sous={e.memoire && `${octets(e.memoire.utilise)} sur ${octets(e.memoire.total)}`} />
            <Tuile nom="Température" valeur={e.temperature != null ? `${Math.round(e.temperature)} °C` : '–'} sous={e.temperature == null ? 'sonde non lue' : e.temperature >= 80 ? '⚠️ trop chaud' : 'normale'} />
            <Tuile nom="Place libre" valeur={racine ? octets(racine.libre) : '–'} sous={racine && `${Math.round(racine.pourcent)} % utilisés`} />
            <Tuile nom="Mises à jour" valeur={maj ? String(maj.nombre) : '–'} sous={maj?.redemarrage ? '⚠️ redémarrage conseillé' : maj?.securite ? `dont ${maj.securite} de sécurité` : 'à installer'} />
          </div>

          <Courbe />

          <div className="p-admin-grid">
            <Bloc titre="Disques" action={<Bouton action="nettoyer">Faire de la place</Bouton>}>
              {e.disques?.map((d) => (
                <div key={d.point} className="s-jauge">
                  <span>
                    <strong>{d.point === '/' ? 'Ubuntu' : d.point}</strong> {octets(d.utilise)} sur {octets(d.total)}
                    {d.pourcent >= 85 && ' · ⚠️ presque plein'}
                  </span>
                  <span className="p-bar">
                    <span style={{ width: `${d.pourcent}%` }} />
                  </span>
                </div>
              ))}
              {e.sante_disques?.map((d) => (
                <Ligne key={d.nom} nom={`${d.modele || d.nom} (${octets(d.taille)})`} detail={[d.heures != null && `${d.heures.toLocaleString('fr-FR')} h de marche`, d.temperature != null && `${d.temperature} °C`, !!d.secteurs && `${d.secteurs} secteurs réalloués`].filter(Boolean).join(' · ')}>
                  <span className={d.ok === false ? 'p-error' : 'p-muted'}>{d.ok === null ? 'santé non lue (smartmontools absent)' : d.ok ? '✓ en bonne santé' : '⚠️ à remplacer'}</span>
                </Ligne>
              ))}
            </Bloc>

            <Bloc titre="Mises à jour" action={<Bouton action="maj_verifier">Chercher</Bouton>}>
              {!maj ? (
                <p className="p-muted">Liste non lue.</p>
              ) : maj.nombre === 0 ? (
                <p className="p-muted">Tout est à jour.</p>
              ) : (
                <>
                  <p className="s-paquets p-muted">{maj.paquets.slice(0, 12).join(', ')}{maj.nombre > 12 ? '…' : ''}</p>
                  <Bouton action="maj_installer">Installer {maj.nombre > 1 ? `les ${maj.nombre}` : 'la mise à jour'}</Bouton>
                </>
              )}
              <p className="p-muted small">
                {e.systeme?.version}, noyau {e.systeme?.noyau}
              </p>
            </Bloc>

            <Bloc titre="Services">
              {e.services?.map((s) => (
                <Ligne key={s.nom} nom={s.nom} detail={s.actif ? 'en marche' : `⚠️ ${s.etat}`}>
                  <Bouton action="journaux" cible={s.nom}>Journal</Bouton>
                  {s.redemarrable && <Bouton action="service_redemarrer" cible={s.nom}>Relancer</Bouton>}
                </Ligne>
              ))}
              {!!e.pannes?.length && <p className="p-error">En panne : {e.pannes.join(', ')}</p>}
              <Bouton action="journaux" cible="systeme">Avertissements du système</Bouton>
            </Bloc>

            <Bloc titre="Conteneurs Docker">
              {!e.conteneurs ? (
                <p className="p-muted">Docker n’est pas installé ou ne répond pas.</p>
              ) : e.conteneurs.length === 0 ? (
                <p className="p-muted">Aucun conteneur.</p>
              ) : (
                e.conteneurs.map((c) => (
                  <Ligne key={c.nom} nom={c.nom} detail={`${c.image} · ${c.detail}`}>
                    <Bouton action="journaux" cible={c.nom}>Journal</Bouton>
                    {c.etat === 'running' ? (
                      <>
                        <Bouton action="conteneur_redemarrer" cible={c.nom}>Relancer</Bouton>
                        <Bouton action="conteneur_arreter" cible={c.nom}>Arrêter</Bouton>
                      </>
                    ) : (
                      <Bouton action="conteneur_demarrer" cible={c.nom}>Démarrer</Bouton>
                    )}
                  </Ligne>
                ))
              )}
            </Bloc>

            <Bloc titre="Réseau">
              {e.reseau?.map((r) => (
                <Ligne key={r.nom} nom={r.nom.startsWith('tailscale') ? 'Tailscale' : r.nom.startsWith('w') ? 'Wi-Fi' : r.nom} detail={r.adresses.join(', ')}>
                  <span className="p-muted">
                    ↓ {octets(r.debit_recu ?? 0)}/s · ↑ {octets(r.debit_envoye ?? 0)}/s{r.signal != null && ` · ${r.signal} dBm`}
                  </span>
                </Ligne>
              ))}
            </Bloc>

            <Bloc titre="Ce qui prend de la mémoire">
              {e.gourmands?.map((g, i) => (
                <Ligne key={`${g.nom}${i}`} nom={g.nom}>
                  <span className="p-muted">{octets(g.memoire)}</span>
                </Ligne>
              ))}
            </Bloc>

            <Connexion v={v} />
            <BaseNido />
            <Acces v={v} recharger={recharger} />
            <PriseConnectee v={v} recharger={recharger} />
          </div>
        </>
      )}

      <Historique v={v} />
      {v.canal && <EtrePrevenu canal={v.canal} />}
      <Relier recharger={recharger} relieeLe={v.reliee_le} version={e?.version} />
    </>
  );
}

/** Un vrai terminal sur la tour. La base exige un code à 6 chiffres neuf à chaque ouverture. */
function InviteDeCommande({ prete, recharger }: { prete: boolean; recharger: () => Promise<void> }) {
  const [demande, setDemande] = useState(false);
  const [code, setCode] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const { faire, occupe, retour } = useAction(recharger);
  const valider = async (ev: FormEvent) => {
    ev.preventDefault();
    if (await faire(() => verifierCode(code), '')) {
      setOuvert(true);
      setDemande(false);
    }
    setCode('');
  };
  return (
    <section className="p-section s-invite">
      <div className="p-section-head p-section-head-row">
        <div>
          <h2>Invite de commande</h2>
          <p>{prete ? 'Parle directement à la tour, comme dans PowerShell avec « ssh nido ».' : 'Le programme de la tour doit d’abord être mis à jour, une seule fois. Sur la tour :'}</p>
        </div>
        {prete && !demande && (
          <button className="p-btn" onClick={() => setDemande(true)}>
            Ouvrir
          </button>
        )}
      </div>
      {!prete && <Copier texte={COMMANDE} />}
      {demande && (
        <form className="p-key-form s-code-form" onSubmit={valider}>
          <input
            aria-label="Code à 6 chiffres"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            required
            autoFocus
            placeholder="Code à 6 chiffres"
            value={code}
            onChange={(ev) => setCode(nettoyer(ev.target.value))}
          />
          <button className="p-btn small" disabled={occupe || code.length !== 6}>
            Ouvrir
          </button>
          <button type="button" className="p-btn small ghost" onClick={() => setDemande(false)}>
            Annuler
          </button>
        </form>
      )}
      {!ouvert && retour}
      {ouvert && (
        <Suspense fallback={<p className="p-muted">Ouverture…</p>}>
          <Terminal
            fermer={() => {
              setOuvert(false);
              void recharger();
            }}
          />
        </Suspense>
      )}
    </section>
  );
}

function Tuile({ nom, valeur, sous }: { nom: string; valeur: string; sous?: ReactNode }) {
  return (
    <div className="p-stat">
      <small>{nom}</small>
      <strong>{valeur}</strong>
      {sous && <small className="p-stat-sub">{sous}</small>}
    </div>
  );
}

function Bloc({ titre, sous, action, children }: { titre: string; sous?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="p-section">
      <div className="p-section-head p-section-head-row">
        <div>
          <h2>{titre}</h2>
          {sous && <p>{sous}</p>}
        </div>
        {action}
      </div>
      <div className="p-section-body s-bloc">{children}</div>
    </section>
  );
}

function Ligne({ nom, detail, children }: { nom: string; detail?: string; children?: ReactNode }) {
  return (
    <div className="s-ligne">
      <span>
        <strong>{nom}</strong>
        {detail && <small className="p-muted">{detail}</small>}
      </span>
      <span className="s-ligne-actions">{children}</span>
    </div>
  );
}

/* ---------- Évolution : une mesure à la fois, une seule échelle ---------- */

type Cle = 'cpu' | 'memoire' | 'temperature';
const COURBES: { v: Cle; l: string; unite: string }[] = [
  { v: 'cpu', l: 'Processeur', unite: ' %' },
  { v: 'memoire', l: 'Mémoire', unite: ' %' },
  { v: 'temperature', l: 'Température', unite: ' °C' },
];

function Courbe() {
  const [cle, setCle] = useState<Cle>('cpu');
  const [heures, setHeures] = useState<'24' | '168' | '720'>('24');
  const [tableau, setTableau] = useState(false);
  const [survol, setSurvol] = useState<number | null>(null);
  const { donnees } = useServeur<{ fin: number; mesures: Mesure[] }>(`serveur-mesures:${heures}`, async () => ({ mesures: await lireMesures(Number(heures)), fin: Date.now() }), { periode: 300_000 });
  const c = COURBES.find((x) => x.v === cle)!;
  const fin = donnees?.fin ?? 0;
  const total = Number(heures) * 3600e3;
  const points = useMemo(
    () => (donnees?.mesures ?? []).flatMap((m) => (m[cle] == null ? [] : [{ t: Math.max(fin - total, new Date(m.le).getTime()), v: m[cle] as number }])),
    [donnees, cle, fin, total],
  );
  const x = (t: number) => ((t - (fin - total)) / total) * 100;
  const y = (v: number) => 100 - Math.min(100, v);
  const pas = Math.max(300e3, total / 288);
  const p = survol === null ? undefined : points[survol];
  const fmt = (t: number) => new Date(t).toLocaleString('fr-FR', heures === '24' ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit' });
  const viser = (clientX: number, cadre: DOMRect) => {
    if (!points.length) return;
    const t = fin - total + ((clientX - cadre.left) / cadre.width) * total;
    setSurvol(points.reduce((m, q, i) => (Math.abs(q.t - t) < Math.abs(points[m].t - t) ? i : m), 0));
  };
  return (
    <section className="p-section">
      <div className="p-section-head p-section-head-row">
        <h2>Évolution</h2>
        <div className="p-row-gap">
          <Segmented value={cle} onChange={(k) => (setCle(k), setSurvol(null))} options={COURBES} />
          <Segmented value={heures} onChange={(h) => (setHeures(h), setSurvol(null))} options={[{ v: '24', l: '24 h' }, { v: '168', l: '7 j' }, { v: '720', l: '30 j' }]} />
          <button className="p-btn small ghost" onClick={() => setTableau(!tableau)}>
            {tableau ? 'Graphique' : 'Tableau'}
          </button>
        </div>
      </div>
      {points.length === 0 ? (
        <p className="p-muted">{donnees ? 'Pas encore de mesures sur cette période : il y en a une toutes les 5 minutes.' : 'Lecture…'}</p>
      ) : tableau ? (
        <div className="s-tableau">
          <table className="p-table compact">
            <thead>
              <tr>
                <th>Moment</th>
                <th className="p-num">{c.l}</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((q) => (
                <tr key={q.t}>
                  <td>{fmt(q.t)}</td>
                  <td className="p-num">
                    {Math.round(q.v)}
                    {c.unite}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="s-courbe">
          <div className="s-axe" aria-hidden>
            {[100, 50, 0].map((n) => (
              <span key={n}>
                {n}
                {c.unite}
              </span>
            ))}
          </div>
          <div className="s-plan" onPointerMove={(ev) => viser(ev.clientX, ev.currentTarget.getBoundingClientRect())} onPointerLeave={() => setSurvol(null)}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${c.l} : dernière valeur ${Math.round(points.at(-1)!.v)}${c.unite}. Le tableau donne toutes les valeurs.`}>
              {[0, 50, 100].map((n) => (
                <line key={n} x1={0} x2={100} y1={n} y2={n} className={n === 100 ? 'p-axis-line' : 'p-grid-line'} />
              ))}
              {morceaux(points, pas * 2.5).map((m) => (
                <polyline key={m[0].t} className="s-trait" points={(m.length > 1 ? m : [m[0], { ...m[0], t: m[0].t + pas / 2 }]).map((q) => `${x(q.t)},${y(q.v)}`).join(' ')} />
              ))}
              {p && <line x1={x(p.t)} x2={x(p.t)} y1={0} y2={100} className="p-axis-line" />}
            </svg>
            {p && (
              <>
                <span className="s-point" style={{ left: `${x(p.t)}%`, top: `${y(p.v)}%` }} />
                <div className="p-tooltip" style={{ left: `${Math.min(88, Math.max(12, x(p.t)))}%` }}>
                  <strong>
                    {Math.round(p.v)}
                    {c.unite}
                  </strong>
                  <span>{fmt(p.t)}</span>
                </div>
              </>
            )}
          </div>
          <div className="s-temps p-muted" aria-hidden>
            <span>{fmt(fin - total)}</span>
            <span>{fmt(fin - total / 2)}</span>
            <span>maintenant</span>
          </div>
        </div>
      )}
      <p className="p-muted small">Un trou dans la courbe : la tour était éteinte.</p>
    </section>
  );
}

/* ---------- Connexion, base, accès, prise ---------- */

function Copier({ texte }: { texte: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="s-commande">
      <code className="s-code">{texte}</code>
      <button className="p-btn small ghost" onClick={() => void navigator.clipboard.writeText(texte).then(() => setOk(true), () => {})}>
        {ok ? 'Copié ✓' : 'Copier'}
      </button>
    </div>
  );
}

function Connexion({ v }: { v: VueAdmin }) {
  const r = v.etat?.reseau ?? [];
  const compte = v.etat?.systeme?.compte ?? 'utilisateur';
  const loin = r.find((x) => x.nom.startsWith('tailscale'))?.adresses[0];
  const maison = r.find((x) => !x.nom.startsWith('tailscale'))?.adresses[0];
  return (
    <Bloc titre="Se connecter à la tour" sous="Dans un terminal de ton PC. Nido n’ouvre pas de terminal dans le navigateur, exprès : ce serait une porte de plus.">
      {loin && (
        <>
          <span className="p-row-label">De partout (Tailscale)</span>
          <Copier texte={`ssh ${compte}@${loin}`} />
        </>
      )}
      {maison && (
        <>
          <span className="p-row-label">À la maison</span>
          <Copier texte={`ssh ${compte}@${maison}`} />
        </>
      )}
      <p className="p-muted small">{v.etat?.sessions?.length ? `Connecté en ce moment : ${v.etat.sessions.join(', ')}` : 'Personne n’est connecté en ce moment.'}</p>
    </Bloc>
  );
}

function BaseNido() {
  const { donnees: b, erreur } = useServeur('serveur-base', lireBase, { periode: 600_000 });
  return (
    <Bloc
      titre="Base de données de Nido"
      sous="Celle de Supabase, en ligne. Tailles seulement, jamais le contenu."
      action={
        <a className="p-btn small ghost" href="https://supabase.com/dashboard/projects" target="_blank" rel="noreferrer">
          Ouvrir Supabase
        </a>
      }
    >
      {!b ? (
        <p className="p-muted">{erreur ? 'Lecture impossible.' : 'Lecture…'}</p>
      ) : (
        <>
          <div className="s-jauge">
            <span>
              <strong>{octets(b.taille)}</strong> sur 500 Mo gratuits, {b.tables.length} tables, {b.comptes} comptes
            </span>
            <span className="p-bar">
              <span style={{ width: `${Math.min(100, b.taille / 5e6)}%` }} />
            </span>
          </div>
          <p className="p-muted small">Fichiers rangés : {octets(b.fichiers)} sur 1 Go gratuit.</p>
          {b.tables.slice(0, 6).map((t) => (
            <Ligne key={t.nom} nom={t.nom}>
              <span className="p-muted">
                {t.lignes.toLocaleString('fr-FR')} lignes · {octets(t.taille)}
              </span>
            </Ligne>
          ))}
        </>
      )}
    </Bloc>
  );
}

function useAction(recharger: () => Promise<void>) {
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const faire = async (f: () => Promise<unknown>, ok?: string) => {
    setOccupe(true);
    setMsg(null);
    let reussi = true;
    try {
      await f();
      if (ok) setMsg({ ok: true, t: ok });
    } catch (e) {
      reussi = false;
      setMsg({ ok: false, t: (e as Error).message });
    }
    await recharger();
    setOccupe(false);
    return reussi;
  };
  return { faire, occupe, retour: msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p> };
}

function Acces({ v, recharger }: { v: VueAdmin; recharger: () => Promise<void> }) {
  const { donnees: users } = useServeur<AdminUser[]>('serveur-comptes', loadUsers, { periode: 0 });
  const { faire, occupe, retour } = useAction(recharger);
  const possibles = (users ?? []).filter((u) => !u.admin && !v.membres.some((m) => m.user_id === u.id));
  return (
    <Bloc titre="Accès simple" sous="Allumer, éteindre, redémarrer, être prévenu. Aucune donnée technique.">
      {v.membres.length === 0 && <p className="p-muted">Personne pour l’instant, à part toi.</p>}
      {v.membres.map((m) => (
        <Ligne key={m.user_id} nom={m.nom}>
          <button className="p-btn small ghost" disabled={occupe} onClick={() => void faire(() => donnerAcces(m.user_id, false))}>
            Retirer
          </button>
        </Ligne>
      ))}
      {possibles.length > 0 && (
        <select className="p-select" value="" disabled={occupe} aria-label="Donner l’accès simple à" onChange={(e) => void faire(() => donnerAcces(e.target.value, true))}>
          <option value="">Donner l’accès à…</option>
          {possibles.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nom}
            </option>
          ))}
        </select>
      )}
      {retour}
    </Bloc>
  );
}

function PriseConnectee({ v, recharger }: { v: VueAdmin; recharger: () => Promise<void> }) {
  const [ouvert, setOuvert] = useState(false);
  const [f, setF] = useState({ hote: v.prise_hote ?? '', appareil: v.prise_appareil ?? '', cle: '' });
  const { faire, occupe, retour } = useAction(recharger);
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (await faire(() => reglerPrise(f.hote, f.appareil, f.cle), 'Prise enregistrée.')) setOuvert(false);
    setF((x) => ({ ...x, cle: '' }));
  };
  return (
    <Bloc titre="Prise connectée" sous="Le seul moyen d’allumer la tour à distance : Nido coupe le courant 10 secondes, elle démarre à son retour.">
      <p className={v.prise ? 'p-ok' : 'p-muted'}>{v.prise ? `Réglée (${v.prise_appareil})` : 'Pas encore là. Modèle retenu : Shelly Plug M Gen3.'}</p>
      {!ouvert ? (
        <div className="p-row-gap">
          <button className="p-btn small ghost" onClick={() => setOuvert(true)}>
            {v.prise ? 'Changer' : 'Je l’ai, la régler'}
          </button>
          {v.prise && (
            <button className="p-btn small ghost danger" disabled={occupe} onClick={() => void faire(retirerPrise, 'Prise retirée, clé effacée.')}>
              Retirer
            </button>
          )}
        </div>
      ) : (
        <form className="s-form" onSubmit={envoyer}>
          <p className="p-muted small">Dans l’appli Shelly : le serveur et la clé sont dans les réglages du compte (clé d’autorisation cloud), l’identifiant dans les informations de la prise.</p>
          <label className="p-field">
            <span>Serveur</span>
            <input required placeholder="shelly-103-eu.shelly.cloud" value={f.hote} onChange={(e) => setF({ ...f, hote: e.target.value })} />
          </label>
          <label className="p-field">
            <span>Identifiant de la prise</span>
            <input required value={f.appareil} onChange={(e) => setF({ ...f, appareil: e.target.value })} />
          </label>
          <label className="p-field">
            <span>Clé d’autorisation</span>
            <input required type="password" autoComplete="off" value={f.cle} onChange={(e) => setF({ ...f, cle: e.target.value })} />
          </label>
          <div className="p-row-gap">
            <button className="p-btn small" disabled={occupe}>
              Enregistrer
            </button>
            <button type="button" className="p-btn small ghost" onClick={() => setOuvert(false)}>
              Annuler
            </button>
          </div>
        </form>
      )}
      {retour}
    </Bloc>
  );
}

function Historique({ v }: { v: VueAdmin }) {
  const lignes = [
    ...v.evenements.map((e) => ({ cle: `e${e.id}`, le: e.le, texte: `${e.type === 'allumage_inattendu' ? '⚡️ ' : ''}${e.texte}`, suite: '' })),
    ...v.ordres.map((o) => ({
      cle: `o${o.id}`,
      le: o.cree_le,
      texte: `${o.par ?? 'Compte supprimé'} : ${NOMS[o.action] ?? o.action}${o.cible ? ` ${o.cible}` : ''}`,
      suite: `${STATUTS[o.statut]}${o.statut === 'echec' && o.resultat ? ` : ${o.resultat}` : ''}`,
    })),
  ].sort((a, b) => b.le.localeCompare(a.le));
  return (
    <Bloc titre="Qui a fait quoi">
      {lignes.length === 0 && <p className="p-muted">Rien pour l’instant.</p>}
      <div className="s-historique">
        {lignes.slice(0, 40).map((l) => (
          <Ligne key={l.cle} nom={l.texte} detail={fmtDate(l.le)}>
            <span className="p-muted">{l.suite}</span>
          </Ligne>
        ))}
      </div>
    </Bloc>
  );
}

/** Installation : un code à usage unique dans une seule commande. */
function Relier({ recharger, relieeLe, version }: { recharger: () => Promise<void>; relieeLe?: string | null; version?: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [sur, setSur] = useState(false);
  const { faire, occupe, retour } = useAction(recharger);
  return (
    <Bloc
      titre={relieeLe ? 'Programme de la tour' : 'Relier la tour'}
      sous="Un petit programme qui appelle Nido toutes les 15 secondes. Aucun port ouvert, et ses boutons ne font que les actions de cette page."
    >
      {relieeLe && (
        <>
          <p className="p-muted small">
            Reliée {depuis(relieeLe)}
            {version && `, version ${version}`}. Pour le mettre à jour, sur la tour :
          </p>
          <Copier texte={COMMANDE} />
        </>
      )}
      {code ? (
        <>
          <p>Connecte-toi à la tour, puis colle cette commande (valable 15 minutes, une seule fois) :</p>
          <Copier texte={`${COMMANDE} -s -- ${code}`} />
        </>
      ) : (
        <button className={`p-btn small ${relieeLe ? 'ghost' : ''}`} disabled={occupe} onClick={() => void faire(async () => setCode(await nouveauCode()))}>
          {relieeLe ? 'Relier une autre tour' : 'Préparer la commande'}
        </button>
      )}
      {relieeLe &&
        (sur ? (
          <div className="p-row-gap">
            <span>La tour ne pourra plus rien envoyer ni recevoir.</span>
            <button className="p-btn small danger-fill" disabled={occupe} onClick={() => void faire(delier)}>
              Oui, couper
            </button>
            <button className="p-btn small ghost" onClick={() => setSur(false)}>
              Non
            </button>
          </div>
        ) : (
          <button className="p-btn small ghost danger" onClick={() => setSur(true)}>
            Couper le lien
          </button>
        ))}
      {retour}
    </Bloc>
  );
}

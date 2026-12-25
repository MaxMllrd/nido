import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { hub } from './auth';
import {
  aUnCode,
  appareilLocal,
  approuverAppareil,
  cleDisponible,
  enregistrerAppareil,
  etatPorte,
  mesAppareils,
  nomParDefaut,
  ouvrirAvecCle,
  ouvrirAvecCode,
  reglerDelai,
  renommerAppareil,
  retirerAppareil,
  type Appareil,
  type EtatPorte,
} from './porte';

/** Nom de la clé selon l'appareil, pour les boutons. */
export function nomCle(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  if (/Macintosh/.test(ua)) return 'Touch ID';
  return 'la clé de l’appareil';
}

const date = (d: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * Écran de la porte : affiché après le mot de passe et chaque fois que Nido se verrouille.
 * Ouvre avec la clé de l'appareil ; sinon enregistre l'appareil (en attente d'approbation) ; en
 * secours, ouvre avec le code de double authentification (et approuve alors cet appareil).
 */
export function EcranPorte({ etat, onOuverte, onSortir }: { etat: EtatPorte; onOuverte: () => void; onSortir: () => void }) {
  const [appareils, setAppareils] = useState<Appareil[] | null>(null);
  const [cle, setCle] = useState<boolean | null>(null);
  const [code, setCode] = useState<boolean>(false);
  const [vue, setVue] = useState<'principal' | 'code'>('principal');
  const [saisie, setSaisie] = useState('');
  const [nom, setNom] = useState(nomParDefaut());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  const relire = useCallback(async () => {
    const [a, c, k] = await Promise.all([mesAppareils().catch(() => []), cleDisponible(), aUnCode().catch(() => false)]);
    setAppareils(a);
    setCle(c);
    setCode(k);
  }, []);
  useEffect(() => void relire(), [relire]);

  const local = appareilLocal();
  const ici = appareils?.find((a) => a.id === local?.id) ?? null;

  const agir = async (f: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const ouvrir = () => agir(async () => {
    await ouvrirAvecCle();
    onOuverte();
  });
  const enregistrer = () => agir(async () => {
    await enregistrerAppareil(nom.trim() || nomParDefaut());
    await relire();
    setMsg({ ok: true, t: 'Appareil enregistré. Il doit maintenant être approuvé.' });
  });
  const parCode = (e: FormEvent) => {
    e.preventDefault();
    void agir(async () => {
      await ouvrirAvecCode(saisie);
      // Le code vient du téléphone : il approuve aussi cet appareil s'il attendait.
      if (ici?.etat === 'en_attente') await approuverAppareil(ici.id).catch(() => undefined);
      onOuverte();
    });
  };

  if (!appareils || cle === null) return <div className="p-boot" aria-busy="true" />;

  return (
    <div className="p-auth solo">
      <div className="p-aurora" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <div className="p-auth-card p-porte">
        <div className="p-porte-icone" aria-hidden>
          🔒
        </div>
        {vue === 'code' ? (
          <form onSubmit={parCode}>
            <h2>Code de vérification</h2>
            <p className="p-sub">Ouvre ton appli d’authentification et saisis le code à 6 chiffres affiché pour Nido.</p>
            <label className="p-field">
              <span>Code</span>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                required
                autoFocus
                value={saisie}
                onChange={(e) => setSaisie(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <button className="p-btn big" type="submit" disabled={busy || saisie.length !== 6}>
              {busy ? <span className="p-spin" /> : 'Déverrouiller'}
            </button>
            <button type="button" className="p-btn ghost" onClick={() => setVue('principal')}>
              Retour
            </button>
          </form>
        ) : ici?.etat === 'approuve' ? (
          <>
            <h2>Nido est verrouillé</h2>
            <p className="p-sub">Déverrouille avec {nomCle()} pour continuer.</p>
            <button className="p-btn big" onClick={() => void ouvrir()} disabled={busy}>
              {busy ? <span className="p-spin" /> : `Déverrouiller avec ${nomCle()}`}
            </button>
          </>
        ) : ici?.etat === 'en_attente' ? (
          <>
            <h2>Appareil en attente</h2>
            <p className="p-sub">
              {etat.approuves > 0
                ? 'Approuve cet appareil depuis ton téléphone : Nido › Réglages › Sécurité, puis touche « Approuver ».'
                : 'Ton premier appareil doit être approuvé par l’administrateur de Nido.'}
              {code && ' Ou utilise ton code de double authentification.'}
            </p>
            <button className="p-btn big" onClick={() => void agir(relire)} disabled={busy}>
              {busy ? <span className="p-spin" /> : 'J’ai approuvé, vérifier'}
            </button>
          </>
        ) : cle ? (
          <>
            <h2>Enregistrer cet appareil</h2>
            <p className="p-sub">
              Nido s’ouvrira ensuite avec {nomCle()}. Pour ta sécurité, chaque nouvel appareil doit être approuvé
              {etat.approuves > 0 ? ' depuis un appareil déjà approuvé.' : ' une première fois.'}
            </p>
            <label className="p-field">
              <span>Nom de l’appareil</span>
              <input value={nom} maxLength={60} onChange={(e) => setNom(e.target.value)} />
            </label>
            <button className="p-btn big" onClick={() => void enregistrer()} disabled={busy}>
              {busy ? <span className="p-spin" /> : `Enregistrer avec ${nomCle()}`}
            </button>
          </>
        ) : (
          <>
            <h2>Nido est verrouillé</h2>
            <p className="p-sub">
              Cet appareil ne propose ni Face ID ni Windows Hello.
              {code ? ' Déverrouille avec ton code de double authentification.' : ' Active la double authentification depuis un autre appareil pour l’utiliser ici.'}
            </p>
          </>
        )}
        {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
        {vue === 'principal' && code && (
          <button type="button" className="p-btn ghost" onClick={() => setVue('code')}>
            Utiliser mon code de double authentification
          </button>
        )}
        <button type="button" className="p-btn ghost" onClick={onSortir}>
          Se déconnecter
        </button>
      </div>
    </div>
  );
}

/** Réglages › Sécurité : délai de verrouillage et appareils (approuver, renommer, retirer). */
export function ReglagesPorte() {
  const [etat, setEtat] = useState<EtatPorte | null>(null);
  const [appareils, setAppareils] = useState<Appareil[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cle, setCle] = useState(false);

  const relire = useCallback(async () => {
    const [e, a, c] = await Promise.all([etatPorte(), mesAppareils(), cleDisponible()]);
    setEtat(e);
    setAppareils(a);
    setCle(c);
  }, []);
  useEffect(() => {
    void relire().catch(() => undefined);
    // Le serveur a raison : une approbation faite ailleurs apparaît d'elle-même.
    const id = window.setInterval(() => void relire().catch(() => undefined), 20_000);
    return () => window.clearInterval(id);
  }, [relire]);

  const agir = async (cleBusy: string, f: () => Promise<unknown>, ok?: string) => {
    setBusy(cleBusy);
    setMsg(null);
    try {
      await f();
      await relire();
      if (ok) setMsg({ ok: true, t: ok });
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const local = appareilLocal();
  const iciEnregistre = appareils.some((a) => a.id === local?.id);

  return (
    <div className="p-porte-reglages">
      <div className="p-row">
        <span className="p-row-label">Verrouiller après</span>
        <select
          className="p-select"
          value={etat?.delai ?? 5}
          aria-label="Délai avant verrouillage"
          onChange={(e) => void agir('delai', () => reglerDelai(Number(e.target.value)), 'Délai enregistré.')}
        >
          {[1, 2, 5, 10, 15, 30].map((m) => (
            <option key={m} value={m}>
              {m} min sans activité
            </option>
          ))}
        </select>
      </div>
      <p className="p-muted p-petit">Nido se verrouille aussi dès qu’il reste plus de 30 secondes en arrière-plan.</p>
      <ul className="p-appareils">
        {appareils.map((a) => (
          <li key={a.id} className={a.etat === 'en_attente' ? 'attente' : ''}>
            <div>
              <strong>{a.nom}</strong>
              {a.id === local?.id && <span className="p-tag">cet appareil</span>}
              <small className="p-muted">
                {a.etat === 'en_attente'
                  ? `En attente depuis le ${date(a.cree_le)}`
                  : `Approuvé${a.approuve_le ? ` le ${date(a.approuve_le)}` : ''}${a.vu_le ? ` · utilisé le ${date(a.vu_le)}` : ''}`}
              </small>
            </div>
            <div className="p-appareil-actions">
              {a.etat === 'en_attente' && (
                <button className="p-btn small" disabled={!!busy} onClick={() => void agir(a.id, () => approuverAppareil(a.id), `« ${a.nom} » approuvé.`)}>
                  Approuver
                </button>
              )}
              <button
                className="p-btn small ghost"
                disabled={!!busy}
                onClick={() => {
                  const n = prompt('Nouveau nom de l’appareil', a.nom);
                  if (n && n.trim()) void agir(a.id, () => renommerAppareil(a.id, n));
                }}
              >
                Renommer
              </button>
              <button
                className="p-btn small ghost danger"
                disabled={!!busy}
                onClick={() => {
                  if (confirm(`Retirer « ${a.nom} » ? Il devra être enregistré et approuvé de nouveau.`)) void agir(a.id, () => retirerAppareil(a.id), 'Appareil retiré.');
                }}
              >
                Retirer
              </button>
            </div>
          </li>
        ))}
        {!appareils.length && <li className="p-muted">Aucun appareil enregistré.</li>}
      </ul>
      {!iciEnregistre && cle && (
        <button className="p-btn" disabled={!!busy} onClick={() => void agir('ici', async () => {
          const id = await enregistrerAppareil(nomParDefaut());
          await approuverAppareil(id); // porte déjà passée ici : approuvé tout de suite
        }, 'Cet appareil s’ouvrira désormais avec ' + nomCle() + '.')}>
          Enregistrer cet appareil ({nomCle()})
        </button>
      )}
      {msg && <p className={msg.ok ? 'p-ok' : 'p-error'}>{msg.t}</p>}
    </div>
  );
}

type EnAttente = { id: string; user_id: string; nom: string; cree_le: string; email: string; nom_affiche: string | null; premier: boolean };

/** Admin › Inscriptions : appareils en attente (premier appareil d'un compte, ou téléphone perdu). */
export function AppareilsEnAttente() {
  const [liste, setListe] = useState<EnAttente[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const relire = useCallback(async () => {
    const { data, error } = await hub().rpc('portail_admin_appareils');
    if (error) setMsg(error.message);
    else setListe(data as EnAttente[]);
  }, []);
  useEffect(() => {
    void relire();
    const id = window.setInterval(() => void relire(), 30_000);
    return () => window.clearInterval(id);
  }, [relire]);
  const agir = async (f: () => Promise<void>) => {
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg((e as Error).message);
    }
    await relire();
  };
  if (!liste) return null;
  return (
    <section className="p-card p-social-bloc p-appareils-admin">
      <h2>Appareils en attente</h2>
      <p className="p-muted p-petit">
        Le premier appareil d’un compte passe par toi. Les suivants s’approuvent depuis le téléphone de la personne.
      </p>
      {!liste.length && <p className="p-muted">Aucun appareil en attente.</p>}
      <ul className="p-appareils">
        {liste.map((a) => (
          <li key={a.id} className="attente">
            <div>
              <strong>{a.nom}</strong>
              <small className="p-muted">
                {a.nom_affiche || a.email} · {a.premier ? 'premier appareil du compte' : 'nouvel appareil'} · demandé le {date(a.cree_le)}
              </small>
            </div>
            <div className="p-appareil-actions">
              <button className="p-btn small" onClick={() => void agir(() => approuverAppareil(a.id))}>
                Approuver
              </button>
              <button className="p-btn small ghost danger" onClick={() => void agir(() => retirerAppareil(a.id))}>
                Refuser
              </button>
            </div>
          </li>
        ))}
      </ul>
      {msg && <p className="p-error">{msg}</p>}
    </section>
  );
}

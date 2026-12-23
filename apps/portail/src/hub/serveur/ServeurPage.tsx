import { useState } from 'react';
import { depuis, duree } from '../ui';
import type { EtatServeur } from '../../lib/serveur';
import { alerteVue, allumer, annuler, demander, prochaine, type Alimentation, type Situation, type Vue } from './donnees';
import { ServeurAdmin } from './ServeurAdmin';
import './serveur.css';

/**
 * Onglet Serveur. En haut, la même carte pour tout le monde : allumée ou éteinte, et les boutons.
 * Dessous, l'admin (double authentification) a tout le reste ; l'accès simple s'arrête là, exprès.
 */
const ETATS: Record<Situation, { titre: string; ton: 'on' | 'off' | 'attente' | 'souci' }> = {
  non_reliee: { titre: 'Pas encore reliée', ton: 'off' },
  allumee: { titre: 'Allumée', ton: 'on' },
  demarre: { titre: 'Elle démarre…', ton: 'attente' },
  redemarre: { titre: 'Elle redémarre…', ton: 'attente' },
  eteinte: { titre: 'Éteinte', ton: 'off' },
  injoignable: { titre: 'Ne répond pas', ton: 'souci' },
};
const heure = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function ServeurPage({ vue }: { vue: EtatServeur<Vue | null> }) {
  const v = vue.donnees;
  if (!vue.pret) return <div className="p-skeleton" />;
  if (!v)
    return (
      <div className="p-page p-narrow">
        <div className="p-empty">{vue.erreur ? 'Impossible de lire l’état du serveur pour le moment.' : 'Tu n’as pas accès au serveur. L’administrateur peut te le donner.'}</div>
      </div>
    );
  return (
    <div className={`p-page p-serveur ${v.acces === 'admin' ? '' : 'p-narrow'}`}>
      <header className="p-page-head">
        <h1>Serveur</h1>
      </header>
      {!!vue.erreur && <p className="p-error">Nido n’arrive plus à lire l’état : ce qui est affiché date un peu.</p>}
      {v.alertes.map((a) => (
        <div key={a.id} className="p-section s-alerte" role="alert">
          <span aria-hidden>⚡️</span>
          <div>
            <strong>{a.texte}</strong>
            <small className="p-muted">{depuis(a.le)}</small>
          </div>
          <button className="p-btn small ghost" onClick={() => void alerteVue(a.id).then(vue.recharger, vue.recharger)}>
            C’est vu
          </button>
        </div>
      ))}
      <Carte v={v} recharger={vue.recharger} />
      {v.acces === 'admin' ? <ServeurAdmin v={v} recharger={vue.recharger} /> : v.canal && <EtrePrevenu canal={v.canal} />}
    </div>
  );
}

function Carte({ v, recharger }: { v: Vue; recharger: () => Promise<void> }) {
  const [confirmer, setConfirmer] = useState<Alimentation | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const etat = ETATS[v.situation];
  const ordre = v.en_cours.find((o) => o.pris || new Date(o.pas_avant).getTime() <= Date.now());
  const programme = v.en_cours.find((o) => !o.pris && o.action === 'eteindre' && new Date(o.pas_avant).getTime() > Date.now());
  const sarrete = v.situation === 'allumee' && ordre && ordre.action !== 'allumer';

  const faire = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    setMsg(null);
    setConfirmer(null);
    try {
      const r = await f();
      setMsg({ ok: true, t: typeof r === 'string' ? r : ok });
    } catch (e) {
      setMsg({ ok: false, t: (e as Error).message });
    }
    await recharger();
    setOccupe(false);
  };

  const sous =
    v.situation === 'allumee' && v.depuis
      ? `Depuis ${duree((Date.now() - new Date(v.depuis).getTime()) / 1000)}`
      : v.situation === 'eteinte' && v.depuis
        ? `Éteinte normalement, ${depuis(v.depuis)}`
        : v.situation === 'injoignable'
          ? `${v.depuis ? `Dernier signe ${depuis(v.depuis)}. ` : ''}Courant coupé, Wi-Fi en panne ou tour bloquée.`
          : v.situation === 'non_reliee'
            ? v.acces === 'admin'
              ? 'Une seule commande à lancer sur la tour, plus bas.'
              : 'L’administrateur doit d’abord la relier à Nido.'
            : 'Compte une à deux minutes.';

  return (
    <section className="p-section s-carte" data-ton={sarrete ? 'attente' : etat.ton}>
      <div className="s-tour" aria-hidden>
        <i />
        <i />
        <b />
      </div>
      <div className="s-carte-texte">
        <h2>{sarrete ? (ordre.action === 'eteindre' ? 'Elle s’éteint…' : 'Elle redémarre…') : etat.titre}</h2>
        <p className="p-muted">{sarrete ? `Demandé par ${ordre.par ?? 'quelqu’un'}` : sous}</p>
      </div>

      <div className="s-boutons">
        {v.situation === 'allumee' && !sarrete && !confirmer && (
          <>
            <button className="p-btn big" onClick={() => setConfirmer('eteindre')} disabled={occupe}>
              Éteindre
            </button>
            <button className="p-btn big ghost" onClick={() => setConfirmer('redemarrer')} disabled={occupe}>
              Redémarrer
            </button>
          </>
        )}
        {confirmer && v.situation === 'allumee' && (
          <>
            <button
              className="p-btn big"
              autoFocus
              onClick={() => void faire(() => demander(confirmer), confirmer === 'eteindre' ? 'C’est demandé : elle s’éteint dans quelques secondes.' : 'C’est demandé : elle redémarre.')}
            >
              {confirmer === 'eteindre' ? 'Oui, éteindre' : 'Oui, redémarrer'}
            </button>
            <button className="p-btn big ghost" onClick={() => setConfirmer(null)}>
              Non
            </button>
          </>
        )}
        {(v.situation === 'eteinte' || v.situation === 'injoignable') && (
          <button className="p-btn big" disabled={occupe || !v.prise} onClick={() => void faire(allumer, 'La tour démarre.')}>
            {occupe ? <span className="p-spin" /> : 'Allumer'}
          </button>
        )}
      </div>

      {(v.situation === 'eteinte' || v.situation === 'injoignable') && !v.prise && (
        <p className="p-muted s-note">Allumer d’ici demande la prise connectée, pas encore installée. En attendant : le bouton de la tour.</p>
      )}
      {v.situation === 'allumee' && !sarrete && (
        <div className="s-plus-tard">
          {programme ? (
            <>
              <span>
                🌙 Extinction prévue à <strong>{heure(programme.pas_avant)}</strong>
                {programme.par ? ` (${programme.par})` : ''}
              </span>
              <button className="p-btn small ghost" disabled={occupe} onClick={() => void faire(() => annuler(programme.id), 'Extinction annulée.')}>
                Annuler
              </button>
            </>
          ) : (
            <>
              <span className="p-muted">Éteindre plus tard :</span>
              {[
                { l: 'dans 1 h', d: () => new Date(Date.now() + 3600e3) },
                { l: 'dans 3 h', d: () => new Date(Date.now() + 3 * 3600e3) },
                { l: 'à 23 h', d: () => prochaine(23) },
              ].map((c) => (
                <button key={c.l} className="p-btn small ghost" disabled={occupe} onClick={() => void faire(() => demander('eteindre', undefined, c.d()), 'C’est programmé.')}>
                  {c.l}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {msg && (
        <p className={`${msg.ok ? 'p-ok' : 'p-error'} s-note`} role="status">
          {msg.t}
        </p>
      )}
    </section>
  );
}

/** Alerte sur le téléphone même quand Nido est fermé : appli gratuite ntfy, abonnée au canal secret de la tour. */
export function EtrePrevenu({ canal }: { canal: string }) {
  const [copie, setCopie] = useState(false);
  return (
    <section className="p-section">
      <div className="p-section-head">
        <h2>Être prévenu sur mon téléphone</h2>
        <p>Une notification si la tour s’allume sans demande depuis Nido, même quand Nido est fermé.</p>
      </div>
      <ol className="s-etapes">
        <li>
          Installe l’appli gratuite{' '}
          <a href="https://ntfy.sh" target="_blank" rel="noreferrer">
            ntfy
          </a>
          .
        </li>
        <li>
          <button
            className="p-btn small ghost"
            onClick={() =>
              void navigator.clipboard.writeText(canal).then(
                () => setCopie(true),
                () => {},
              )
            }
          >
            {copie ? 'Copié ✓' : 'Copier le nom du canal'}
          </button>
        </li>
        <li>Dans ntfy, touche « + » et colle-le.</li>
      </ol>
      <p className="p-muted small">
        Ce nom sert de mot de passe : <code className="s-code">{canal}</code>
      </p>
    </section>
  );
}

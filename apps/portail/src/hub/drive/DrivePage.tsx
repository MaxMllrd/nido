import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { hubAuth } from '../auth';
import { octets } from '../serveur/donnees';
import { depuis } from '../ui';
import { PERIODE_SANS_DIRECT, surveiller } from '../../lib/serveur';
import {
  adresseEntree, Drive, lireVue, nomLibre, nomRefuse, parent, TourInjoignable,
  type Element, type Jete, type Lien, type Place, type VueDrive,
} from './donnees';
import './drive.css';

const messageDe = (e: unknown) => (e instanceof Error ? e.message : 'Quelque chose n’a pas marché.');
const parametres = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
const versDossier = (chemin: string) => (location.hash = chemin ? `drive?${new URLSearchParams({ dossier: chemin })}` : 'drive');

/** Nido Drive : les fichiers de la tour, dans Nido. Un seul écran, la session Nido suffit. */
export function DrivePage() {
  const [vue, setVue] = useState<VueDrive | null>(null);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    lireVue().then(setVue, (e) => setErreur(messageDe(e)));
  }, []);
  // Renvoyé ici par la page de connexion du Drive (navigateur, appli iPhone ou logiciel du PC).
  const [entrer] = useState(() => parametres().get('entrer'));

  let contenu: ReactNode;
  if (erreur) contenu = <p className="p-error" role="alert">{erreur}</p>;
  else if (!vue) contenu = <div className="p-skeleton" />;
  else if (!vue.installe) contenu = <Vide titre="Le Drive n’est pas encore installé" texte="Une commande à lancer sur la tour, et il apparaît ici." />;
  else if (!vue.compte || !vue.adresse) contenu = <Vide titre="Tu n’as pas encore de Drive" texte="Demande à l’administrateur de t’en ouvrir un." />;
  else if (!vue.porte) contenu = <SansCode />;
  else if (entrer !== null) contenu = <Entree adresse={vue.adresse} suite={entrer} />;
  else contenu = <Fichiers vue={vue} adresse={vue.adresse} />;

  return (
    <div className="p-page">
      <header className="p-page-head">
        <h1>Drive</h1>
        <p className="p-sub">Tes fichiers, chez toi.</p>
      </header>
      {contenu}
    </div>
  );
}

function Vide({ titre, texte, children }: { titre: string; texte: string; children?: ReactNode }) {
  return (
    <div className="p-empty">
      <strong>{titre}</strong>
      <p>{texte}</p>
      {children}
    </div>
  );
}

function SansCode() {
  return (
    <Vide titre="La double authentification est nécessaire" texte="Elle protège tes fichiers. Active-la dans les Réglages, ou reconnecte-toi avec ton code.">
      <a className="p-btn" href="#reglages">Ouvrir les Réglages</a>{' '}
      <button className="p-btn ghost" onClick={() => void hubAuth().signOut()}>Me reconnecter</button>
    </Vide>
  );
}

/** Demande un geste : un lien piégé ne doit pas ouvrir une session tout seul. */
function Entree({ adresse, suite }: { adresse: string; suite: string }) {
  const [etat, setEtat] = useState<'pret' | 'encours' | string>('pret');
  const aller = () => {
    setEtat('encours');
    adresseEntree(adresse, suite).then((a) => location.replace(a), (e) => setEtat(messageDe(e)));
  };
  return (
    <Vide titre="Ouvrir ton Drive ici ?" texte="Pour le navigateur, l’appli de l’iPhone ou le logiciel du PC que tu viens d’ouvrir toi-même.">
      <button className="p-btn" disabled={etat === 'encours'} onClick={aller}>{etat === 'encours' ? 'Ouverture…' : 'Oui, ouvrir mon Drive'}</button>
      {etat !== 'pret' && etat !== 'encours' && <p className="p-error" role="alert">{etat}</p>}
    </Vide>
  );
}

type Envoi = { id: number; nom: string; part: number; etat: 'attente' | 'encours' | 'fait' | 'echec'; erreur?: string };

function Fichiers({ vue, adresse }: { vue: VueDrive; adresse: string }) {
  const drive = useMemo(() => new Drive(adresse), [adresse]);
  const [dossier, setDossier] = useState(() => parametres().get('dossier') ?? '');
  const [liste, setListe] = useState<Element[] | null>(null);
  const [trouves, setTrouves] = useState<Element[] | null>(null);
  const [recherche, setRecherche] = useState('');
  const [erreur, setErreur] = useState('');
  const [eteinte, setEteinte] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [ouvert, setOuvert] = useState<Element | null>(null);
  const [nouveau, setNouveau] = useState(false);
  const [corbeille, setCorbeille] = useState(false);
  const [appareils, setAppareils] = useState(false);
  const [aDeplacer, setADeplacer] = useState<Element | null>(null);
  const [survol, setSurvol] = useState(false);
  const [envois, setEnvois] = useState<Envoi[]>([]);
  const arret = useRef(new AbortController());
  const file = useRef<Promise<void>>(Promise.resolve());
  const numero = useRef(0);
  const actuel = useRef(dossier);
  actuel.current = dossier;

  useEffect(() => {
    const suivre = () => location.hash.startsWith('#drive') && setDossier(parametres().get('dossier') ?? '');
    addEventListener('hashchange', suivre);
    return () => removeEventListener('hashchange', suivre);
  }, []);
  useEffect(() => {
    arret.current = new AbortController();
    return () => arret.current.abort();
  }, []);

  const rater = useCallback((e: unknown) => {
    if ((e as Error).name === 'AbortError') return;
    if (e instanceof TourInjoignable) setEteinte(true);
    else setErreur(messageDe(e));
  }, []);

  const relire = useCallback(async () => {
    try {
      const l = await drive.lister(dossier);
      if (actuel.current !== dossier) return;
      setListe(l);
      setEteinte(false);
      setPlace(await drive.place());
    } catch (e) {
      rater(e);
    }
  }, [drive, dossier, rater]);

  useEffect(() => {
    setListe(null);
    setErreur('');
    setRecherche('');
    setNouveau(false);
    const s = surveiller(relire, { periode: PERIODE_SANS_DIRECT });
    return () => s.arreter();
  }, [relire]);

  // Recherche dans tout le Drive, une fois la frappe finie.
  useEffect(() => {
    const mots = recherche.trim();
    if (mots.length < 2) return setTrouves(null);
    let utile = true;
    const t = setTimeout(() => drive.chercher(mots).then((r) => utile && setTrouves(r), (e) => utile && rater(e)), 350);
    return () => ((utile = false), clearTimeout(t));
  }, [recherche, drive, rater]);

  /** Fait l'action, puis relit la tour : l'écran montre toujours ce qui y est vraiment. */
  const agir = async (action: () => Promise<unknown>) => {
    setErreur('');
    try {
      await action();
      return true;
    } catch (e) {
      rater(e);
      return false;
    } finally {
      setTrouves(null);
      setRecherche('');
      await relire();
    }
  };

  const envoyer = (fichiers: File[]) => {
    const cible = dossier;
    const { signal } = arret.current;
    const pris = new Set((liste ?? []).map((e) => e.nom.toLowerCase()));
    const suivre = (id: number, p: Partial<Envoi>) => setEnvois((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
    const lot = fichiers.map((f) => {
      const nom = nomLibre(f.name, pris);
      pris.add(nom.toLowerCase());
      return { f, nom, id: ++numero.current };
    });
    setEnvois((l) => [...l.filter((x) => x.etat !== 'fait'), ...lot.map(({ id, nom }) => ({ id, nom, part: 0, etat: 'attente' as const }))]);
    // Un fichier après l'autre : la tour et le relais n'aiment pas dix vidéos de front.
    file.current = file.current.then(async () => {
      for (const { f, nom, id } of lot) {
        if (signal.aborted) return;
        suivre(id, { etat: 'encours' });
        try {
          await drive.envoyer(f, `${cible}/${nom}`, (part) => suivre(id, { part }), signal);
          suivre(id, { etat: 'fait', part: 1 });
        } catch (e) {
          suivre(id, { etat: 'echec', erreur: messageDe(e) });
        }
        if (actuel.current === cible) await relireRef.current();
      }
    });
  };
  const relireRef = useRef(relire);
  relireRef.current = relire;

  // Quitter pendant un envoi le couperait : le navigateur demande d'abord.
  const occupe = envois.some((e) => e.etat === 'attente' || e.etat === 'encours');
  useEffect(() => {
    if (!occupe) return;
    const retenir = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', retenir);
    return () => removeEventListener('beforeunload', retenir);
  }, [occupe]);

  if (eteinte)
    return (
      <Vide
        titre={vue.tour === 'allumee' ? 'Le Drive ne répond pas' : 'La tour est éteinte'}
        texte={vue.tour === 'allumee' ? 'La tour est allumée, mais son Drive est injoignable d’ici. Vérifie ta connexion, puis réessaie.' : 'Tes fichiers y sont, à l’abri. Allume-la pour les retrouver.'}
      >
        <button className="p-btn" onClick={() => (setEteinte(false), void relire())}>Réessayer</button>{' '}
        <a className="p-btn ghost" href="#serveur">Voir la tour</a>
      </Vide>
    );

  const montres = trouves ?? liste;
  const morceaux = dossier.split('/').filter(Boolean);
  return (
    <div
      className="d-zone"
      data-survol={survol || undefined}
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && (e.preventDefault(), setSurvol(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setSurvol(false)}
      onDrop={(e) => {
        e.preventDefault();
        setSurvol(false);
        // Un dossier glissé n'est pas un fichier : le navigateur le donne sans contenu.
        envoyer([...e.dataTransfer.items].flatMap((i) => (i.webkitGetAsEntry()?.isFile ? [i.getAsFile()!] : [])));
      }}
    >
      <div className="d-outils">
        <label className="p-btn">
          Envoyer
          <input
            type="file"
            multiple
            className="d-cache"
            onChange={(e) => {
              envoyer([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
        </label>
        <button className="p-btn ghost" onClick={() => setNouveau(true)}>Nouveau dossier</button>
        <input className="p-search" type="search" placeholder="Chercher dans tout le Drive…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
      </div>

      {nouveau && (
        <Nom
          libelle="Nom du dossier"
          bouton="Créer"
          onAnnuler={() => setNouveau(false)}
          onOk={async (nom) => (await agir(() => drive.creerDossier(`${dossier}/${nom}`))) && setNouveau(false)}
        />
      )}
      {aDeplacer && (
        <div className="d-bandeau">
          <span>Ouvre le dossier où mettre « {aDeplacer.nom} ».</span>
          <button
            className="p-btn small"
            disabled={parent(aDeplacer.chemin) === dossier || `${dossier}/`.startsWith(`${aDeplacer.chemin}/`)}
            onClick={async () => (await agir(() => drive.deplacer(aDeplacer.chemin, `${dossier}/${aDeplacer.nom}`))) && setADeplacer(null)}
          >
            Mettre ici
          </button>
          <button className="p-btn ghost small" onClick={() => setADeplacer(null)}>Annuler</button>
        </div>
      )}
      <Envois envois={envois} onFermer={() => setEnvois([])} onArreter={() => (arret.current.abort(), (arret.current = new AbortController()), setEnvois([]))} occupe={occupe} />
      {erreur && <p className="p-error" role="alert">{erreur}</p>}

      <nav className="d-fil" aria-label="Où je suis">
        <button onClick={() => versDossier('')} aria-current={!dossier ? 'page' : undefined}>Mon Drive</button>
        {morceaux.map((m, i) => (
          <span key={i}>
            <i aria-hidden>›</i>
            <button onClick={() => versDossier(`/${morceaux.slice(0, i + 1).join('/')}`)} aria-current={i === morceaux.length - 1 ? 'page' : undefined}>{m}</button>
          </span>
        ))}
      </nav>

      {!montres ? (
        <div className="p-skeleton d-attente" />
      ) : montres.length === 0 ? (
        <Vide titre={trouves ? 'Rien trouvé' : 'Ce dossier est vide'} texte={trouves ? 'Essaie un autre mot.' : 'Touche « Envoyer », ou glisse des fichiers ici.'} />
      ) : (
        <ul className="d-grille">
          {montres.map((e) => (
            <li key={e.chemin}>
              <button className="d-carte" onClick={() => (e.dossier ? versDossier(e.chemin) : setOuvert(e))}>
                <Vignette drive={drive} e={e} />
                <span className="d-nom">{e.nom}</span>
                <small>{e.partage && 'Partagé · '}{trouves ? parent(e.chemin).slice(1) || 'Mon Drive' : e.dossier ? octets(e.taille) : `${octets(e.taille)} · ${depuis(e.modifie)}`}</small>
              </button>
              <button className="p-icon-btn d-plus" onClick={() => setOuvert(e)} aria-label={`Actions pour ${e.nom}`}>⋯</button>
            </li>
          ))}
        </ul>
      )}

      <footer className="d-pied">
        {place && <Jauge place={place} />}
        <button className="p-btn ghost small" onClick={() => setCorbeille(true)}>Corbeille</button>
        <button className="p-btn ghost small" onClick={() => setAppareils(true)}>Sur l’iPhone et le PC</button>
      </footer>

      {ouvert && (
        <Fiche
          key={ouvert.chemin}
          drive={drive}
          e={ouvert}
          onFermer={() => (setOuvert(null), void relire())}
          onDeplacer={() => (setADeplacer(ouvert), setOuvert(null))}
          onRenommer={async (nom) => (await agir(() => drive.deplacer(ouvert.chemin, `${parent(ouvert.chemin)}/${nom}`))) && setOuvert(null)}
          onEffacer={async () => (setOuvert(null), void (await agir(() => drive.effacer(ouvert.chemin))))}
        />
      )}
      {corbeille && <Corbeille drive={drive} onFermer={() => (setCorbeille(false), void relire())} />}
      {appareils && <Appareils adresse={adresse} onFermer={() => setAppareils(false)} />}
    </div>
  );
}

function Nom({ libelle, bouton, depart = '', onOk, onAnnuler }: { libelle: string; bouton: string; depart?: string; onOk: (nom: string) => unknown; onAnnuler: () => void }) {
  const [nom, setNom] = useState(depart);
  const [faute, setFaute] = useState('');
  const valider = (e: FormEvent) => {
    e.preventDefault();
    const f = nomRefuse(nom.trim());
    setFaute(f);
    if (!f) onOk(nom.trim());
  };
  return (
    <form className="d-form" onSubmit={valider}>
      <input className="p-search" autoFocus aria-label={libelle} placeholder={libelle} value={nom} onChange={(e) => setNom(e.target.value)} />
      <button className="p-btn">{bouton}</button>
      <button type="button" className="p-btn ghost" onClick={onAnnuler}>Annuler</button>
      {faute && <p className="p-error" role="alert">{faute}</p>}
    </form>
  );
}

function Envois({ envois, occupe, onFermer, onArreter }: { envois: Envoi[]; occupe: boolean; onFermer: () => void; onArreter: () => void }) {
  if (!envois.length) return null;
  const faits = envois.filter((e) => e.etat === 'fait').length;
  const visibles = envois.filter((e) => e.etat === 'encours' || e.etat === 'echec');
  return (
    <section className="d-envois" aria-label="Envois">
      <header>
        <strong role="status">{occupe ? `Envoi : ${faits} sur ${envois.length}` : faits === envois.length ? `${faits} fichier${faits > 1 ? 's' : ''} envoyé${faits > 1 ? 's' : ''}` : 'Certains envois ont échoué'}</strong>
        <button className="p-btn ghost small" onClick={occupe ? onArreter : onFermer}>{occupe ? 'Tout arrêter' : 'Fermer'}</button>
      </header>
      {visibles.map((e) => (
        <div key={e.id}>
          <span>{e.nom}</span>
          {e.etat === 'echec' ? <small className="p-error">{e.erreur}</small> : <progress max={1} value={e.part} aria-label={`Envoi de ${e.nom}`} />}
        </div>
      ))}
    </section>
  );
}

function Jauge({ place }: { place: Place }) {
  const total = place.utilise + Math.max(0, place.libre);
  return (
    <div className="d-jauge">
      <meter min={0} max={total} high={total * 0.9} value={place.utilise} aria-label="Place utilisée" />
      <small>{octets(place.utilise)} sur {octets(total)}</small>
    </div>
  );
}

const ICONES: [RegExp, string][] = [
  [/^image\//, '🖼️'], [/^video\//, '🎬'], [/^audio\//, '🎵'], [/pdf/, '📕'], [/sheet|excel|csv/, '📊'],
  [/presentation|powerpoint/, '📽️'], [/zip|tar|rar|7z/, '🗜️'], [/^text\/|word|document/, '📄'],
];
const icone = (e: Element) => (e.dossier ? '📁' : (ICONES.find(([r]) => r.test(e.mime))?.[1] ?? '📎'));

/** L'aperçu n'est demandé que lorsque la vignette arrive à l'écran. */
function Vignette({ drive, e, taille = 320 }: { drive: Drive; e: Element; taille?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!e.apercu || e.dossier || !ref.current) return;
    const stop = new AbortController();
    let url = '';
    const vu = new IntersectionObserver(([x]) => {
      if (!x.isIntersecting) return;
      vu.disconnect();
      drive.apercu(e.id, taille, stop.signal).then((b) => !stop.signal.aborted && setSrc((url = URL.createObjectURL(b))), () => {});
    }, { rootMargin: '200px' });
    vu.observe(ref.current);
    return () => (vu.disconnect(), stop.abort(), URL.revokeObjectURL(url));
  }, [drive, e.id, e.apercu, e.dossier, e.modifie, taille]);
  return <span ref={ref} className="d-vignette">{src ? <img src={src} alt="" /> : <span aria-hidden>{icone(e)}</span>}</span>;
}

/** Fenêtre du navigateur : Échap, focus et fond inerte sont déjà réglés. */
function Fenetre({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="d-fenetre" aria-label={titre} onClose={onFermer} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div>
        <header>
          <h2>{titre}</h2>
          <button className="p-icon-btn" onClick={() => ref.current?.close()} aria-label="Fermer">✕</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function Fiche({ drive, e, onFermer, onDeplacer, onRenommer, onEffacer }: {
  drive: Drive; e: Element; onFermer: () => void; onDeplacer: () => void; onRenommer: (nom: string) => unknown; onEffacer: () => void;
}) {
  const [direct, setDirect] = useState('');
  const [renommer, setRenommer] = useState(false);
  const [sur, setSur] = useState(false);
  const [erreur, setErreur] = useState('');
  useEffect(() => {
    if (!e.dossier) drive.adresseDirecte(e.id).then(setDirect, (x) => setErreur(messageDe(x)));
  }, [drive, e]);
  return (
    <Fenetre titre={e.nom} onFermer={onFermer}>
      {!e.dossier && (
        <div className="d-apercu">
          {direct && e.mime.startsWith('video/') ? <video src={direct} controls playsInline />
          : direct && e.mime.startsWith('audio/') ? <audio src={direct} controls />
          : <Vignette drive={drive} e={e} taille={1600} />}
        </div>
      )}
      <p className="p-muted">{octets(e.taille)} · modifié {depuis(e.modifie)}</p>
      {erreur && <p className="p-error" role="alert">{erreur}</p>}
      {renommer ? (
        <Nom libelle="Nouveau nom" bouton="Renommer" depart={e.nom} onOk={onRenommer} onAnnuler={() => setRenommer(false)} />
      ) : (
        <div className="d-actions">
          {!e.dossier && <a className="p-btn" href={direct || undefined} aria-disabled={!direct} download={e.nom} target="_blank" rel="noopener">Télécharger</a>}
          <button className="p-btn ghost" onClick={() => setRenommer(true)}>Renommer</button>
          <button className="p-btn ghost" onClick={onDeplacer}>Déplacer</button>
          <button className="p-btn ghost danger" onClick={() => (sur ? onEffacer() : setSur(true))}>{sur ? 'Mettre à la corbeille ?' : 'Supprimer'}</button>
        </div>
      )}
      <Partage drive={drive} e={e} />
    </Fenetre>
  );
}

function Partage({ drive, e }: { drive: Drive; e: Element }) {
  const [liens, setLiens] = useState<Lien[] | null>(null);
  const [jours, setJours] = useState(30);
  const [note, setNote] = useState('');
  const [occupe, setOccupe] = useState(false);
  const relire = useCallback(() => drive.liens(e.chemin).then(setLiens), [drive, e.chemin]);
  useEffect(() => void relire().catch((x) => setNote(messageDe(x))), [relire]);
  const agir = async (f: () => Promise<unknown>) => {
    setOccupe(true);
    setNote('');
    try {
      await f();
      await relire();
    } catch (x) {
      setNote(messageDe(x));
    } finally {
      setOccupe(false);
    }
  };
  return (
    <section className="d-partage">
      <h3>Partager par lien</h3>
      {liens?.map((l) => (
        <div key={l.id} className="d-lien">
          <input readOnly value={l.url} aria-label="Lien de partage" className="selectionnable" onFocus={(x) => x.target.select()} />
          <button className="p-btn small" onClick={() => void navigator.clipboard.writeText(l.url).then(() => setNote('Lien copié.'), () => setNote('Copie le lien à la main.'))}>Copier</button>
          <button className="p-btn ghost small danger" disabled={occupe} onClick={() => void agir(() => drive.arreterPartage(l.id))}>Arrêter</button>
          <small className="p-muted">{l.fin ? `Jusqu’au ${new Date(l.fin.replace(' ', 'T')).toLocaleDateString('fr-FR')}` : 'Sans date de fin'}</small>
        </div>
      ))}
      {liens?.length === 0 && (
        <div className="d-lien">
          <select value={jours} onChange={(x) => setJours(Number(x.target.value))} aria-label="Durée du lien">
            <option value={7}>Pendant 7 jours</option>
            <option value={30}>Pendant 30 jours</option>
            <option value={0}>Sans date de fin</option>
          </select>
          <button className="p-btn small" disabled={occupe} onClick={() => void agir(() => drive.partager(e.chemin, jours))}>Créer un lien</button>
          <small className="p-muted">Toute personne qui a le lien peut voir et télécharger.</small>
        </div>
      )}
      {note && <p role="status">{note}</p>}
    </section>
  );
}

function Corbeille({ drive, onFermer }: { drive: Drive; onFermer: () => void }) {
  const [liste, setListe] = useState<Jete[] | null>(null);
  const [erreur, setErreur] = useState('');
  const relire = useCallback(() => drive.corbeille().then(setListe, (e) => setErreur(messageDe(e))), [drive]);
  useEffect(() => void relire(), [relire]);
  return (
    <Fenetre titre="Corbeille" onFermer={onFermer}>
      <p className="p-muted">Un fichier supprimé reste ici au moins 30 jours, sauf si la place vient à manquer.</p>
      {erreur && <p className="p-error" role="alert">{erreur}</p>}
      {liste?.length === 0 && <p>Elle est vide.</p>}
      <ul className="d-jetes">
        {liste?.map((j) => (
          <li key={j.cle}>
            <span>{j.dossier ? '📁 ' : ''}{j.nom}<small>{depuis(j.le)}</small></span>
            <button className="p-btn ghost small" onClick={() => void drive.restaurer(j.cle).then(relire, (e) => setErreur(messageDe(e)))}>Remettre</button>
          </li>
        ))}
      </ul>
    </Fenetre>
  );
}

function Appareils({ adresse, onFermer }: { adresse: string; onFermer: () => void }) {
  const [note, setNote] = useState('');
  const complete = `https://${adresse}`;
  return (
    <Fenetre titre="Sur l’iPhone et le PC" onFermer={onFermer}>
      <p>Facultatif : ici, tout marche déjà. L’appli Nextcloud ajoute ce qu’un site ne sait pas faire.</p>
      <ul>
        <li><strong>iPhone</strong> : tes photos partent toutes seules sur la tour. <a href="https://apps.apple.com/app/id1125420102" target="_blank" rel="noopener">App Store</a></li>
        <li><strong>PC</strong> : un dossier Drive dans l’explorateur Windows. <a href="https://nextcloud.com/install/#install-clients" target="_blank" rel="noopener">Télécharger</a></li>
      </ul>
      <p>Donne-lui cette adresse, puis touche « Entrer avec Nido ».</p>
      <div className="d-lien">
        <input readOnly value={complete} aria-label="Adresse du Drive" className="selectionnable" onFocus={(e) => e.target.select()} />
        <button className="p-btn small" onClick={() => void navigator.clipboard.writeText(complete).then(() => setNote('Adresse copiée.'), () => setNote('Copie l’adresse à la main.'))}>Copier</button>
      </div>
      {note && <p role="status">{note}</p>}
    </Fenetre>
  );
}

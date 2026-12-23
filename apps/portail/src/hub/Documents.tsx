import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { hub } from './auth';
import { PERIODE_SANS_DIRECT, surveiller, type Surveillance } from '../lib/serveur';
import { lireTexte, lisible } from './ocr';

/**
 * Documents (Nido Core) : un seul endroit pour les fichiers de toutes les applis.
 * Les fichiers vont dans le bucket privé « documents » (dossier = id de l'utilisateur) ;
 * la fiche (core_documents) porte les droits. Toutes les écritures passent par les fonctions core_document_*.
 * Supabase interdit d'effacer un fichier en SQL : les fonctions de suppression renvoient les chemins
 * et on les efface ici avec l'API Storage (la policy n'autorise que des fichiers déjà détachés).
 */

const BUCKET = 'documents';
const QUOTA = 150 * 1024 * 1024;
const TAILLE_MAX = 20 * 1024 * 1024;

export type Doc = {
  id: string;
  proprietaire: string;
  titre: string;
  module: string;
  dossier: string | null;
  tags: string[];
  notes: string | null;
  texte?: string | null;
  version: number;
  chemin: string;
  mime: string;
  taille: number;
  modifie_le: string;
  supprime_le: string | null;
};
type Groupe = { id: string; nom: string };
type Partage = { id: string; ressource_id: string; groupe_id: string | null; droit: string };

const MODULES: Record<string, string> = {
  perso: 'Perso',
  home: 'Maison',
  energie: 'Énergie',
  diay: 'dIAy',
  autodiag: 'Auto dIAg',
  parley: 'Parley',
  loisirs: 'Loisirs',
  sorties: 'Sorties',
  finance: 'Finances',
};

// Types reconnus par le bucket (voir la migration core_documents). Le navigateur ne connaît pas toujours les
// types GPX, KML ou Markdown : on les déduit de l'extension.
const PAR_EXTENSION: Record<string, string> = {
  gpx: 'application/gpx+xml',
  kml: 'application/vnd.google-earth.kml+xml',
  md: 'text/markdown',
  heic: 'image/heic',
};
const ACCEPTES =
  '.pdf,.jpg,.jpeg,.png,.webp,.heic,.gif,.txt,.csv,.md,.gpx,.kml,.docx,.xlsx,.odt,.ods,.zip,application/pdf,image/*,text/plain,text/csv';

export const typeFichier = (f: { name: string; type: string }) => {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  return PAR_EXTENSION[ext] ?? (f.type || 'application/octet-stream');
};
export const tailleLisible = (o: number) =>
  o < 1024 ? `${o} o` : o < 1024 * 1024 ? `${Math.round(o / 1024)} Ko` : `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
const icone = (mime: string) =>
  mime.startsWith('image/') ? '🖼️' : mime === 'application/pdf' ? '📄' : mime.includes('gpx') || mime.includes('kml') ? '🗺️' : mime.includes('sheet') || mime === 'text/csv' ? '📊' : '📎';

const rpc = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await hub().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

/** Efface des fichiers déjà détachés de leur fiche (renvoyés par les fonctions de suppression). */
export async function effacerFichiers(chemins: string[] | null) {
  if (!chemins || chemins.length === 0) return;
  for (let i = 0; i < chemins.length; i += 100) {
    const { error } = await hub().storage.from(BUCKET).remove(chemins.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
}

/** Dépose un fichier dans mon dossier et renvoie son chemin. */
async function deposer(userId: string, f: File): Promise<string> {
  if (f.size > TAILLE_MAX) throw new Error('fichier trop gros (20 Mo au maximum)');
  const ext = (f.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const chemin = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await hub().storage.from(BUCKET).upload(chemin, f, { contentType: typeFichier(f), upsert: false });
  if (error) throw new Error(/mime|type/i.test(error.message) ? 'type de fichier non accepté' : error.message);
  return chemin;
}

/** Lit le texte du fichier sur l'appareil et l'enregistre dans la fiche, pour la recherche. */
async function lireEtEnregistrer(id: string, fichier: Blob, mime: string, progres: (etape: string, part: number) => void) {
  const texte = await lireTexte(fichier, mime, progres);
  // Chaîne vide acceptée : elle efface un ancien texte (nouvelle version sans texte lisible).
  await rpc('core_document_modifier', { p_document: id, p_texte: texte });
  return texte;
}

/** Progression d'une lecture en cours. */
function Lecture({ etape, part }: { etape: string; part: number }) {
  return (
    <div className="p-ocr" role="status">
      <small>
        {etape}… {Math.round(part * 100)} %
      </small>
      <progress max={1} value={part} />
    </div>
  );
}

export function DocumentsPage({ userId }: { userId: string }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [corbeille, setCorbeille] = useState<Doc[]>([]);
  const [groupes, setGroupes] = useState<Groupe[]>([]);
  const [partages, setPartages] = useState<Partage[]>([]);
  const [recherche, setRecherche] = useState('');
  const [module, setModule] = useState('');
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [utilise, setUtilise] = useState(0);

  const relire = useCallback(async () => {
    const db = hub();
    const [d, c, g, p, v] = await Promise.all([
      db.rpc('core_documents_chercher', { p_texte: recherche, p_module: module || null }),
      db.from('core_documents').select('*').eq('proprietaire', userId).not('supprime_le', 'is', null).order('supprime_le', { ascending: false }),
      db.from('core_groupes').select('id, nom').order('nom'),
      db.from('core_partages').select('id, ressource_id, groupe_id, droit').eq('ressource_type', 'document').eq('proprietaire', userId),
      db.from('core_document_versions').select('taille, core_documents!inner(proprietaire)').eq('core_documents.proprietaire', userId),
    ]);
    if (d.error) throw new Error(d.error.message);
    setDocs((d.data as Doc[]) ?? []);
    setCorbeille((c.data as Doc[]) ?? []);
    setGroupes((g.data as Groupe[]) ?? []);
    setPartages((p.data as Partage[]) ?? []);
    setUtilise(((v.data as { taille: number }[]) ?? []).reduce((s, x) => s + Number(x.taille), 0));
  }, [recherche, module, userId]);

  // Au premier affichage : vide ce qui est dans la corbeille depuis plus de 30 jours et les fichiers orphelins.
  useEffect(() => {
    void (async () => {
      try {
        await effacerFichiers(await rpc<string[]>('core_documents_vider_corbeille', { p_tout: false }));
        await effacerFichiers(await rpc<string[]>('core_documents_orphelins'));
      } catch {
        /* rien de grave : on réessaiera à la prochaine visite */
      }
    })();
  }, []);

  // Le serveur a raison : relu au retour sur l'appli, toutes les 3 min, et en direct quand un partage change.
  useEffect(() => {
    let s: Surveillance | undefined;
    const t = setTimeout(() => {
      s = surveiller(() => relire().catch((e: Error) => setErr(messageErreur(e.message))), {
        client: hub(),
        // core_documents n'est pas publiée en temps réel : relecture périodique pour elle.
        ecoutes: [{ table: 'core_partages', filtre: `proprietaire=eq.${userId}` }],
        periode: PERIODE_SANS_DIRECT,
        sujets: ['core.documents'],
      });
    }, 250);
    return () => (clearTimeout(t), s?.arreter());
  }, [relire, userId]);

  const agir = async (f: () => Promise<unknown>) => {
    setErr(null);
    setOccupe(true);
    try {
      await f();
      await relire();
    } catch (e) {
      setErr(messageErreur((e as Error).message));
    } finally {
      setOccupe(false);
    }
  };

  const ouvrir = async (d: Doc) => {
    const affichable = d.mime === 'application/pdf' || d.mime.startsWith('image/') || d.mime === 'text/plain';
    const nom = d.titre.replace(/[\\/:*?"<>|]/g, '_') + '.' + (d.chemin.split('.').pop() ?? 'bin');
    const { data, error } = await hub()
      .storage.from(BUCKET)
      .createSignedUrl(d.chemin, 60, affichable ? undefined : { download: nom });
    if (error || !data) return setErr(messageErreur(error?.message ?? 'lien indisponible'));
    window.open(data.signedUrl, '_blank', 'noopener');
  };

  return (
    <div className="p-page p-narrow">
      <header className="p-page-head">
        <h1>Documents</h1>
      </header>
      <p className="p-sub">
        Notices, factures, photos, traces GPX… Tes fichiers sont privés : personne d’autre ne les voit, sauf ceux que tu partages
        toi-même avec un groupe.
      </p>
      {err && <p className="p-error">{err}</p>}

      <Ajout userId={userId} plein={utilise >= QUOTA} onAjoute={() => void relire()} onErreur={(m) => setErr(messageErreur(m))} />

      <div className="p-docs-filtres">
        <input type="search" placeholder="Chercher (titre, étiquette, texte du document…)" value={recherche} onChange={(e) => setRecherche(e.target.value)} aria-label="Chercher" />
        <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Appli">
          <option value="">Toutes les applis</option>
          {Object.entries(MODULES).map(([id, l]) => (
            <option key={id} value={id}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {docs === null ? (
        <div className="p-skeleton" style={{ height: 80 }} />
      ) : docs.length === 0 ? (
        <div className="p-empty">{recherche || module ? 'Aucun document ne correspond.' : 'Aucun document pour l’instant.'}</div>
      ) : (
        <ul className="p-docs">
          {docs.map((d) => (
            <DocLigne
              key={d.id}
              doc={d}
              moi={userId}
              groupes={groupes}
              partages={partages.filter((p) => p.ressource_id === d.id)}
              ouvert={ouvert === d.id}
              onOuvrir={() => setOuvert(ouvert === d.id ? null : d.id)}
              onVoir={() => void ouvrir(d)}
              agir={agir}
              occupe={occupe}
            />
          ))}
        </ul>
      )}

      <p className="p-muted p-docs-quota">
        {tailleLisible(utilise)} utilisés sur {tailleLisible(QUOTA)} · 20 Mo au maximum par fichier
      </p>

      {corbeille.length > 0 && (
        <details className="p-card p-groupe">
          <summary>Corbeille ({corbeille.length}) · vidée automatiquement après 30 jours</summary>
          <ul className="p-docs">
            {corbeille.map((d) => (
              <li key={d.id} className="p-doc">
                <span className="p-doc-icone">{icone(d.mime)}</span>
                <span className="p-doc-titre">
                  {d.titre}
                  <small>Supprimé le {new Date(d.supprime_le ?? '').toLocaleDateString('fr-FR')}</small>
                </span>
                <span className="p-groupe-actions">
                  <button className="p-btn ghost small" disabled={occupe} onClick={() => void agir(() => rpc('core_document_corbeille', { p_document: d.id, p_restaurer: true }))}>
                    Restaurer
                  </button>
                  <button
                    className="p-btn ghost small danger"
                    disabled={occupe}
                    onClick={() =>
                      confirm(`Supprimer définitivement « ${d.titre} » et toutes ses versions ?`) &&
                      void agir(async () => effacerFichiers(await rpc<string[]>('core_document_supprimer', { p_document: d.id })))
                    }
                  >
                    Supprimer
                  </button>
                </span>
              </li>
            ))}
          </ul>
          <button
            className="p-btn ghost small danger"
            disabled={occupe}
            onClick={() => confirm('Vider la corbeille ? C’est définitif.') && void agir(async () => effacerFichiers(await rpc<string[]>('core_documents_vider_corbeille', { p_tout: true })))}
          >
            Vider la corbeille
          </button>
        </details>
      )}
    </div>
  );
}

function Ajout({ userId, plein, onAjoute, onErreur }: { userId: string; plein: boolean; onAjoute: () => void; onErreur: (m: string) => void }) {
  const [fichier, setFichier] = useState<File | null>(null);
  const [titre, setTitre] = useState('');
  const [module, setModule] = useState('perso');
  const [dossier, setDossier] = useState('');
  const [tags, setTags] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [lire, setLire] = useState(true);
  const [lecture, setLecture] = useState<{ etape: string; part: number } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const choisir = (f: File | null) => {
    setFichier(f);
    if (f) setTitre(f.name.replace(/\.[^.]+$/, '').slice(0, 200));
  };

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (!fichier) return;
    setEnvoi(true);
    let chemin: string | null = null;
    try {
      chemin = await deposer(userId, fichier);
      const id = await rpc<string>('core_document_ajouter', {
        p_chemin: chemin,
        p_titre: titre.trim() || fichier.name,
        p_module: module,
        p_dossier: dossier.trim() || null,
        p_tags: decouperTags(tags),
      });
      chemin = null; // la fiche existe : le fichier reste, même si la lecture échoue
      const mime = typeFichier(fichier);
      if (lire && lisible(mime)) {
        setLecture({ etape: 'Lecture du texte', part: 0 });
        try {
          await lireEtEnregistrer(id, fichier, mime, (etape, part) => setLecture({ etape, part }));
        } catch (err) {
          onErreur(`Document ajouté, mais son texte n’a pas pu être lu (${(err as Error).message}). Tu pourras réessayer depuis sa fiche.`);
        }
      }
      choisir(null);
      setDossier('');
      setTags('');
      if (input.current) input.current.value = '';
      onAjoute();
    } catch (err) {
      // Fichier déposé mais refusé (quota…) : on ne le laisse pas traîner.
      if (chemin) await effacerFichiers([chemin]).catch(() => {});
      onErreur((err as Error).message);
    } finally {
      setEnvoi(false);
      setLecture(null);
    }
  };

  return (
    <form className="p-card p-groupe p-docs-ajout" onSubmit={(e) => void envoyer(e)}>
      <h2>Ajouter un document</h2>
      <input ref={input} type="file" accept={ACCEPTES} disabled={plein || envoi} onChange={(e) => choisir(e.target.files?.[0] ?? null)} aria-label="Fichier" />
      {plein && <p className="p-error">Quota atteint : vide la corbeille ou supprime des documents.</p>}
      {fichier && (
        <>
          <input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={200} placeholder="Titre" aria-label="Titre" required />
          <div className="p-docs-filtres">
            <select value={module} onChange={(e) => setModule(e.target.value)} aria-label="Appli">
              {Object.entries(MODULES).map(([id, l]) => (
                <option key={id} value={id}>
                  {l}
                </option>
              ))}
            </select>
            <input value={dossier} onChange={(e) => setDossier(e.target.value)} maxLength={100} placeholder="Dossier (facultatif)" aria-label="Dossier" />
          </div>
          <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Étiquettes, séparées par des virgules" aria-label="Étiquettes" />
          {lisible(typeFichier(fichier)) && (
            <label className="p-check">
              <input type="checkbox" checked={lire} onChange={(e) => setLire(e.target.checked)} disabled={envoi} />
              <span>
                Lire le texte pour la recherche
                <small className="p-muted"> : sur cet appareil, rien n’est envoyé à personne d’autre.</small>
              </span>
            </label>
          )}
          {lecture && <Lecture {...lecture} />}
          <button className="p-btn" disabled={envoi}>
            {lecture ? 'Lecture…' : envoi ? 'Envoi…' : `Ajouter (${tailleLisible(fichier.size)})`}
          </button>
        </>
      )}
    </form>
  );
}

function DocLigne({
  doc,
  moi,
  groupes,
  partages,
  ouvert,
  onOuvrir,
  onVoir,
  agir,
  occupe,
}: {
  doc: Doc;
  moi: string;
  groupes: Groupe[];
  partages: Partage[];
  ouvert: boolean;
  onOuvrir: () => void;
  onVoir: () => void;
  agir: (f: () => Promise<unknown>) => Promise<void>;
  occupe: boolean;
}) {
  const aMoi = doc.proprietaire === moi;
  const [titre, setTitre] = useState(doc.titre);
  const [dossier, setDossier] = useState(doc.dossier ?? '');
  const [tags, setTags] = useState(doc.tags.join(', '));
  const [groupe, setGroupe] = useState('');
  const [droit, setDroit] = useState('lecture');
  const version = useRef<HTMLInputElement>(null);
  const [lecture, setLecture] = useState<{ etape: string; part: number } | null>(null);
  const [erreurLecture, setErreurLecture] = useState<string | null>(null);
  const relire = async (fichier?: Blob, mime = doc.mime) => {
    if (!lisible(mime)) return;
    setErreurLecture(null);
    setLecture({ etape: 'Téléchargement', part: 0 });
    try {
      let f = fichier;
      if (!f) {
        const { data, error } = await hub().storage.from(BUCKET).download(doc.chemin);
        if (error || !data) throw new Error(error?.message ?? 'fichier indisponible');
        f = data;
      }
      await agir(() => lireEtEnregistrer(doc.id, f, mime, (etape, part) => setLecture({ etape, part })));
    } catch (e) {
      setErreurLecture((e as Error).message);
    } finally {
      setLecture(null);
    }
  };
  const nomGroupe = (id: string | null) => groupes.find((g) => g.id === id)?.nom ?? 'un groupe';

  return (
    <li className="p-doc-bloc">
      <div className="p-doc">
        <span className="p-doc-icone">{icone(doc.mime)}</span>
        <button className="p-doc-titre" onClick={onOuvrir} aria-expanded={ouvert}>
          {doc.titre}
          <small>
            {MODULES[doc.module] ?? doc.module}
            {doc.dossier ? ` · ${doc.dossier}` : ''} · {tailleLisible(doc.taille)} · {new Date(doc.modifie_le).toLocaleDateString('fr-FR')}
            {doc.version > 1 ? ` · v${doc.version}` : ''}
            {!aMoi ? ' · partagé avec toi' : partages.length > 0 ? ' · partagé' : ''}
          </small>
        </button>
        <button className="p-btn ghost small" onClick={onVoir}>
          Ouvrir
        </button>
      </div>
      {ouvert && (
        <div className="p-groupe-corps p-doc-detail">
          {doc.tags.length > 0 && (
            <div className="p-doc-tags">
              {doc.tags.map((t) => (
                <span key={t} className="p-tag">
                  {t}
                </span>
              ))}
            </div>
          )}
          <form
            className="p-docs-filtres"
            onSubmit={(e) => {
              e.preventDefault();
              void agir(() => rpc('core_document_modifier', { p_document: doc.id, p_titre: titre, p_dossier: dossier, p_tags: decouperTags(tags) }));
            }}
          >
            <input value={titre} onChange={(e) => setTitre(e.target.value)} maxLength={200} aria-label="Titre" />
            <input value={dossier} onChange={(e) => setDossier(e.target.value)} maxLength={100} placeholder="Dossier" aria-label="Dossier" />
            <input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Étiquettes" aria-label="Étiquettes" />
            <button className="p-btn ghost small" disabled={occupe}>
              Enregistrer
            </button>
          </form>

          {aMoi && (
            <>
              <div className="p-row">
                <span className="p-row-label">Nouvelle version</span>
                <input
                  ref={version}
                  type="file"
                  accept={ACCEPTES}
                  disabled={occupe}
                  aria-label="Nouvelle version"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    void agir(async () => {
                      const chemin = await deposer(moi, f);
                      try {
                        await rpc('core_document_nouvelle_version', { p_document: doc.id, p_chemin: chemin });
                      } catch (err) {
                        await effacerFichiers([chemin]).catch(() => {});
                        throw err;
                      }
                    })
                      .then(() => version.current && (version.current.value = ''))
                      // Le texte de l'ancienne version ne correspond plus : on relit la nouvelle (si elle se lit).
                      .then(() => {
                        if (doc.texte && lisible(typeFichier(f))) return relire(f, typeFichier(f));
                      });
                  }}
                />
              </div>

              {lisible(doc.mime) && (
                <div className="p-row p-doc-texte">
                  <span className="p-row-label">Texte</span>
                  {lecture ? (
                    <Lecture {...lecture} />
                  ) : (
                    <span className="p-groupe-actions">
                      <span className="p-muted">
                        {doc.texte ? `${doc.texte.split(/\s+/).filter(Boolean).length} mots lus, trouvables par la recherche.` : doc.texte === '' ? 'Aucun texte trouvé.' : 'Pas encore lu.'}
                      </span>
                      <button type="button" className="p-btn ghost small" disabled={occupe} onClick={() => void relire()}>
                        {doc.texte == null ? 'Lire le texte' : 'Relire'}
                      </button>
                    </span>
                  )}
                </div>
              )}
              {erreurLecture && <p className="p-error">Lecture impossible : {erreurLecture}</p>}
              {doc.texte && !lecture && (
                <details className="p-doc-texte-lu">
                  <summary>Voir le texte lu</summary>
                  <pre>{doc.texte.slice(0, 4000)}{doc.texte.length > 4000 ? '\n…' : ''}</pre>
                </details>
              )}

              <div className="p-row">
                <span className="p-row-label">Partage</span>
                {groupes.length === 0 ? (
                  <span className="p-muted">Crée d’abord un groupe (onglet Groupes).</span>
                ) : (
                  <span className="p-groupe-actions">
                    <select value={groupe} onChange={(e) => setGroupe(e.target.value)} aria-label="Groupe">
                      <option value="">Choisir un groupe</option>
                      {groupes.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.nom}
                        </option>
                      ))}
                    </select>
                    <select value={droit} onChange={(e) => setDroit(e.target.value)} aria-label="Droit">
                      <option value="lecture">Peut voir</option>
                      <option value="ecriture">Peut voir et classer</option>
                    </select>
                    <button
                      className="p-btn small"
                      disabled={!groupe || occupe}
                      onClick={() => void agir(() => rpc('core_partager', { p_type: 'document', p_id: doc.id, p_groupe: groupe, p_droit: droit }))}
                    >
                      Partager
                    </button>
                  </span>
                )}
              </div>
              {partages.map((p) => (
                <div className="p-row" key={p.id}>
                  <span className="p-muted">
                    Partagé avec {nomGroupe(p.groupe_id)} ({p.droit === 'ecriture' ? 'voir et classer' : 'voir'})
                  </span>
                  <button className="p-btn ghost small" disabled={occupe} onClick={() => void agir(() => rpc('core_revoquer_partage', { p_partage: p.id }))}>
                    Retirer
                  </button>
                </div>
              ))}

              <button
                className="p-btn ghost small danger"
                disabled={occupe}
                onClick={() => void agir(() => rpc('core_document_corbeille', { p_document: doc.id }))}
              >
                Mettre à la corbeille
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export const decouperTags = (s: string) =>
  [...new Set(s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 20).map((t) => t.slice(0, 40));

function messageErreur(raw: string): string {
  if (/fetch|network/i.test(raw)) return 'Pas de connexion internet.';
  if (/payload too large|exceeded the maximum/i.test(raw)) return 'Fichier trop gros (20 Mo au maximum).';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

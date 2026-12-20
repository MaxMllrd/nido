import { useEffect, useState } from 'react';
import { latestDownloads, type Download, type Platform } from './auth';

/**
 * Dans l'appli mère « Mes ateliers » (apps/appli-mere/), les logiciels complets
 * s'installent, s'ouvrent et se mettent à jour depuis la carte de l'atelier,
 * dans le dossier choisi par l'utilisateur (voir apps/appli-mere/src-tauri/src/logiciels.rs).
 */
type Installe = { version: string; lanceur: string | null; date: string };
type Logiciels = {
  dossier(): Promise<string | null>;
  choisirDossier(): Promise<string | null>;
  etat(id: string): Promise<Installe | null>;
  installer(id: string, nom: string, url: string): Promise<Installe>;
  ouvrir(id: string): Promise<void>;
  desinstaller(id: string): Promise<void>;
};

/** Gestionnaire de logiciels de l'appli mère, ou `null` hors de l'appli mère. */
export function logicielsAppliMere(): Logiciels | null {
  const mere = (window as unknown as { __APPLI_MERE__?: { logiciels?: Logiciels | null } }).__APPLI_MERE__;
  return mere?.logiciels ?? null;
}

export function LogicielAppliMere(props: { dossierStockage: string; plateforme: Platform; dernier?: Download }) {
  const { dossierStockage: id, plateforme, dernier } = props;
  const logiciels = logicielsAppliMere()!;
  const [installe, setInstalle] = useState<Installe | null | undefined>(undefined);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    logiciels.etat(id).then(setInstalle, () => setInstalle(null));
  }, [id, logiciels]);

  const agir = async (libelle: string, action: () => Promise<void>) => {
    setOccupe(libelle);
    setErreur(null);
    try {
      await action();
    } catch (e) {
      setErreur(String(e));
    } finally {
      setOccupe(null);
    }
  };

  const installer = () =>
    agir(installe ? 'Mise à jour…' : 'Installation…', async () => {
      if (!(await logiciels.dossier()) && !(await logiciels.choisirDossier())) return;
      // Le lien signé expire vite : on en redemande un au dernier moment.
      const frais = (await latestDownloads(id))[plateforme];
      if (!frais) throw new Error('Aucune version disponible pour cet ordinateur.');
      setInstalle(await logiciels.installer(id, frais.name, frais.url));
    });

  const desinstaller = () =>
    agir('Désinstallation…', async () => {
      await logiciels.desinstaller(id);
      setInstalle(null);
    });

  if (installe === undefined) return null;
  const aJour = !!installe && (!dernier || installe.version === dernier.name);

  return (
    <div className="p-card-dl">
      {occupe ? (
        <span className="p-pill" aria-live="polite">
          {occupe}
        </span>
      ) : (
        <>
          {installe && (
            <button className="p-pill" onClick={() => void agir('Ouverture…', () => logiciels.ouvrir(id))}>
              ▶ Ouvrir le logiciel
            </button>
          )}
          {!installe && dernier && (
            <button className="p-pill" onClick={() => void installer()}>
              ⬇ Installer le logiciel
            </button>
          )}
          {installe && !aJour && (
            <button className="p-pill p-pill-maj" onClick={() => void installer()}>
              ⟳ Mise à jour
            </button>
          )}
          {installe && (
            <button className="p-pill p-pill-discret" onClick={() => void desinstaller()} aria-label="Désinstaller le logiciel">
              Désinstaller
            </button>
          )}
        </>
      )}
      {erreur && <small className="p-card-err">{erreur}</small>}
    </div>
  );
}

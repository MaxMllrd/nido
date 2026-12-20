// Script injecté dans chaque page ouverte par l'appli mère « Nido ».
// Il expose window.__APPLI_MERE__ aux pages (portail et sous-applis).
// __VERSION__, __SYSTEME__ et __BUREAU__ sont remplacés au démarrage (lib.rs).
(() => {
  const appel = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  const bureau = __BUREAU__;

  // --- Interfaces de diagnostic auto (voir obd.rs) -------------------------
  const obd = bureau
    ? Object.freeze({
        ports: () => appel('obd_ports'),
        chercherBle: (secondes) => appel('obd_ble_chercher', { secondes }),
        ouvrir: (adresse, options = {}) => appel('obd_ouvrir', { adresse, vitesse: options.vitesse, mode: options.mode }),
        envoyer: (commande, delaiMs) => appel('obd_envoyer', { commande, delaiMs }),
        brut: (octets = [], attenteMs) => appel('obd_brut', { octets: Array.from(octets), attenteMs }).then((r) => new Uint8Array(r)),
        ligne: (reglages = {}) => appel('obd_ligne', reglages),
        reveilLigneK: (mode, adresse, vitesse) => appel('obd_kline_reveil', { mode, adresse, vitesse }).then((r) => new Uint8Array(r)),
        fermer: () => appel('obd_fermer'),
      })
    : null;

  // --- Services de cet ordinateur : IA locale (voir local.rs) ---------------
  // Tout fetch() vers une IA locale passe par l'appli : la page n'a rien à changer.
  // Mêmes ports que PORTS_IA dans local.rs (les autres sont refusés par l'appli).
  const PORTS_IA = ['11434', '1234', '8080', '1337'];
  const estLocal = (u) =>
    (u.protocol === 'http:' || u.protocol === 'https:') && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname) && PORTS_IA.includes(u.port);

  async function fetchLocal(requete) {
    const entetes = [];
    requete.headers.forEach((v, k) => entetes.push([k, v]));
    const corps = ['GET', 'HEAD'].includes(requete.method) ? null : Array.from(new Uint8Array(await requete.arrayBuffer()));
    const r = await appel('local_http', { url: requete.url, methode: requete.method, entetes, corps });
    let fini = false;
    const flux = new ReadableStream({
      async pull(controleur) {
        try {
          const morceau = await appel('local_http_lire', { id: r.id });
          if (morceau == null) {
            fini = true;
            controleur.close();
          } else {
            controleur.enqueue(new Uint8Array(morceau));
          }
        } catch (e) {
          fini = true;
          controleur.error(new TypeError(String(e)));
        }
      },
      cancel() {
        if (!fini) appel('local_http_fermer', { id: r.id });
      },
    });
    const sansCorps = requete.method === 'HEAD' || [101, 204, 205, 304].includes(r.statut);
    return new Response(sansCorps ? null : flux, { status: r.statut, headers: r.entetes });
  }

  if (bureau) {
    const fetchOrigine = window.fetch.bind(window);
    window.fetch = (entree, options) => {
      let requete;
      try {
        requete = new Request(entree, options);
      } catch {
        return fetchOrigine(entree, options);
      }
      if (!estLocal(new URL(requete.url))) return fetchOrigine(entree, options);
      // Échec de connexion : même erreur qu'un vrai fetch (TypeError).
      return fetchLocal(requete).catch((e) => {
        throw e instanceof TypeError ? e : new TypeError(String(e));
      });
    };
  }

  // --- Logiciels complets (voir logiciels.rs) -------------------------------
  const logiciels = bureau
    ? Object.freeze({
        dossier: () => appel('logiciels_dossier'),
        choisirDossier: () => appel('logiciels_choisir_dossier'),
        etat: (id) => appel('logiciel_etat', { id }),
        installer: (id, nom, url) => appel('logiciel_installer', { id, nom, url }),
        ouvrir: (id) => appel('logiciel_ouvrir', { id }),
        desinstaller: (id) => appel('logiciel_desinstaller', { id }),
      })
    : null;

  // --- Barre de titre au thème du portail ------------------------------------
  // localStorage['portail.theme'] vaut « clair » ou « sombre » (thème effectif).
  let dernierTheme;
  function suivreTheme() {
    let t = null;
    try {
      t = localStorage.getItem('portail.theme');
    } catch {}
    if (t === dernierTheme) return;
    dernierTheme = t;
    const valeur = t === 'sombre' ? 'dark' : t === 'clair' ? 'light' : null;
    appel('plugin:window|set_theme', { label: 'main', value: valeur }).catch(() => {});
  }
  if (bureau && location.protocol === 'https:') {
    window.addEventListener('storage', suivreTheme);
    window.addEventListener('DOMContentLoaded', suivreTheme);
    setInterval(suivreTheme, 1500);
  }

  Object.defineProperty(window, '__APPLI_MERE__', {
    value: Object.freeze({ version: '__VERSION__', systeme: '__SYSTEME__', obd, logiciels }),
  });
})();

//! Mes ateliers : l'appli mère.
//!
//! Elle ouvre le portail web (le même que dans le navigateur) dans une fenêtre
//! native. Toutes les sous-applis sont servies sous la même adresse, donc le
//! compte, le thème, les applis masquées et la clé API sont partagés avec le
//! site et entre tous les appareils, sans rien recoder.

#[cfg(desktop)]
mod kkl;
#[cfg(desktop)]
mod obd;

use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};

/// Adresse du portail. Doit rester identique à `PORTAIL` dans accueil/index.html.
const PORTAIL: &str = "https://diay-ten.vercel.app/";

/// Hôtes ouverts dans l'appli. Tout autre lien (mailto:, sites externes…)
/// part dans le navigateur ou l'appli de messagerie de l'appareil.
fn reste_dans_l_appli(url: &Url) -> bool {
  let portail = Url::parse(PORTAIL).expect("adresse du portail valide");
  match url.scheme() {
    // Page d'accueil embarquée (tauri://localhost, http://tauri.localhost) et pages internes.
    "tauri" | "asset" | "about" | "data" | "blob" => true,
    "http" | "https" => match url.host_str() {
      Some(h) if Some(h) == portail.host_str() => true,
      Some("tauri.localhost" | "localhost" | "127.0.0.1") => true,
      // Connexion Supabase (liens magiques, OAuth) : reste dans la fenêtre.
      Some(h) if h.ends_with(".supabase.co") => true,
      _ => false,
    },
    _ => false,
  }
}

fn ouvrir_a_l_exterieur(url: &Url) {
  let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
}

/// Signale au portail qu'il tourne dans l'appli mère (et sur quel système),
/// pour qu'il affiche le portail plutôt qu'une seule appli et adapte l'interface.
/// Sur ordinateur, `obd` donne accès aux interfaces de diagnostic (voir obd.rs) :
///   const liste = [...await __APPLI_MERE__.obd.ports(), ...await __APPLI_MERE__.obd.chercherBle()];
///   const c = await __APPLI_MERE__.obd.ouvrir(liste[0].adresse);  // { identite: 'ELM327 v1.5', … }
///   const rep = await __APPLI_MERE__.obd.envoyer('010C');
fn script_d_init() -> String {
  let obd = if cfg!(desktop) {
    "obd: Object.freeze({
      ports: () => appel('obd_ports'),
      chercherBle: (secondes) => appel('obd_ble_chercher', { secondes }),
      ouvrir: (adresse, options = {}) => appel('obd_ouvrir', { adresse, vitesse: options.vitesse, mode: options.mode }),
      envoyer: (commande, delaiMs) => appel('obd_envoyer', { commande, delaiMs }),
      brut: (octets = [], attenteMs) => appel('obd_brut', { octets: Array.from(octets), attenteMs }).then((r) => new Uint8Array(r)),
      ligne: (reglages = {}) => appel('obd_ligne', reglages),
      reveilLigneK: (mode, adresse, vitesse) => appel('obd_kline_reveil', { mode, adresse, vitesse }).then((r) => new Uint8Array(r)),
      fermer: () => appel('obd_fermer'),
    }),"
  } else {
    "obd: null,"
  };
  format!(
    "(() => {{
      const appel = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
      Object.defineProperty(window, '__APPLI_MERE__', {{ value: Object.freeze({{
        version: '{}',
        systeme: '{}',
        {obd}
      }}) }});
    }})();",
    env!("CARGO_PKG_VERSION"),
    std::env::consts::OS,
  )
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  #[allow(unused_mut)]
  let mut builder = tauri::Builder::default();

  #[cfg(desktop)]
  {
    // Une seule fenêtre : relancer l'appli remet la fenêtre existante au premier plan.
    builder = builder
      .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(w) = app.get_webview_window("main") {
          let _ = w.unminimize();
          let _ = w.show();
          let _ = w.set_focus();
        }
      }))
      // Retient la taille et la position de la fenêtre d'une fois sur l'autre.
      .plugin(tauri_plugin_window_state::Builder::default().build())
      .manage(obd::Etat::default())
      .invoke_handler(tauri::generate_handler![
        obd::obd_ports,
        obd::obd_ble_chercher,
        obd::obd_ouvrir,
        obd::obd_envoyer,
        obd::obd_brut,
        obd::obd_ligne,
        obd::obd_kline_reveil,
        obd::obd_fermer,
      ]);
  }

  builder
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .setup(|app| {
      let fenetre = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .initialization_script(script_d_init())
        .on_navigation(|url| {
          if reste_dans_l_appli(url) {
            true
          } else {
            ouvrir_a_l_exterieur(url);
            false
          }
        });

      // Liens « nouvel onglet » : ouverts dans la même fenêtre s'ils sont du
      // portail, sinon dans le navigateur de l'appareil.
      #[cfg(desktop)]
      let fenetre = {
        let app = app.handle().clone();
        fenetre.on_new_window(move |url, _| {
          if reste_dans_l_appli(&url) {
            if let Some(w) = app.get_webview_window("main") {
              let _ = w.navigate(url);
            }
          } else {
            ouvrir_a_l_exterieur(&url);
          }
          tauri::webview::NewWindowResponse::Deny
        })
      };

      #[cfg(desktop)]
      let fenetre = fenetre
        .title("Mes ateliers")
        .inner_size(1280.0, 860.0)
        .min_inner_size(380.0, 600.0)
        .center();

      fenetre.build()?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("erreur au lancement de Mes ateliers");
}

#[cfg(test)]
mod tests {
  use super::*;

  fn u(s: &str) -> Url {
    Url::parse(s).unwrap()
  }

  #[test]
  fn le_portail_et_ses_sous_applis_restent_dans_l_appli() {
    assert!(reste_dans_l_appli(&u("https://diay-ten.vercel.app/")));
    assert!(reste_dans_l_appli(&u("https://diay-ten.vercel.app/mecanique/")));
    assert!(reste_dans_l_appli(&u("https://diay-ten.vercel.app/anglais/lecon")));
    assert!(reste_dans_l_appli(&u("tauri://localhost/index.html")));
    assert!(reste_dans_l_appli(&u("http://tauri.localhost/index.html")));
    assert!(reste_dans_l_appli(&u("https://xekskwmyyafnjuumunqc.supabase.co/auth/v1/verify")));
  }

  #[test]
  fn le_reste_part_a_l_exterieur() {
    assert!(!reste_dans_l_appli(&u("mailto:quelquun@example.com")));
    assert!(!reste_dans_l_appli(&u("https://github.com/")));
    assert!(!reste_dans_l_appli(&u("https://diay-ten.vercel.app.example.com/")));
  }
}

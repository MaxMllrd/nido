//! Relais vers les services qui tournent sur l'ordinateur (IA locale : Ollama,
//! LM Studio…). La page en ligne n'a pas le droit d'appeler http://localhost
//! (règles CORS du navigateur) : l'appli mère fait la requête à sa place.
//!
//! Le script injecté dans la page (lib.rs) redirige ici tout `fetch()` vers
//! localhost, 127.0.0.1 ou [::1], sur un des ports des logiciels d'IA connus
//! (PORTS_IA). Les réponses arrivent morceau par morceau, pour que l'IA puisse
//! « écrire » sa réponse en direct. Rien d'autre ne passe : ni un autre site, ni
//! un autre service de l'ordinateur (base de données, Docker, panneau
//! d'administration…), pour qu'une page piégée ne puisse pas s'en servir.

use serde::Serialize;
use std::collections::HashMap;
use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::Url;

#[derive(Default)]
pub struct Etat {
  suivant: AtomicU64,
  /// Corps de réponse en cours de lecture, par numéro de requête.
  flux: Mutex<HashMap<u64, Arc<Mutex<Receiver<Result<Vec<u8>, String>>>>>>,
}

#[derive(Serialize)]
pub struct Reponse {
  id: u64,
  statut: u16,
  entetes: Vec<(String, String)>,
}

/// Ports des serveurs d'IA locaux : Ollama (11434), LM Studio (1234),
/// llama.cpp / « Autre » d'Auto dIAg (8080), Jan (1337).
pub const PORTS_IA: [u16; 4] = [11434, 1234, 8080, 1337];

pub fn est_local(url: &Url) -> bool {
  matches!(url.scheme(), "http" | "https")
    && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]" | "::1"))
    && url.port_or_known_default().is_some_and(|p| PORTS_IA.contains(&p))
}

/// Envoie la requête et renvoie le code et les en-têtes ; le corps se lit
/// ensuite avec `local_http_lire`.
#[tauri::command]
pub async fn local_http(
  etat: tauri::State<'_, Etat>,
  url: String,
  methode: String,
  entetes: Vec<(String, String)>,
  corps: Option<Vec<u8>>,
) -> Result<Reponse, String> {
  let adresse = Url::parse(&url).map_err(|e| format!("Adresse invalide : {e}"))?;
  if !est_local(&adresse) {
    return Err(format!(
      "Seuls les logiciels d'IA de cet ordinateur passent par l'appli (localhost, ports {:?}).",
      PORTS_IA
    ));
  }
  let methode = methode.to_uppercase();
  if !matches!(methode.as_str(), "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS") {
    return Err(format!("Méthode non gérée : {methode}"));
  }

  let (statut, entetes_rep, mut lecteur) = tauri::async_runtime::spawn_blocking(move || {
    let agent: ureq::Agent = ureq::Agent::config_builder()
      .http_status_as_error(false)
      .timeout_connect(Some(Duration::from_secs(5)))
      .build()
      .into();
    let mut req = ureq::http::Request::builder().method(methode.as_str()).uri(adresse.as_str());
    for (k, v) in &entetes {
      // En-têtes gérés par le client HTTP lui-même.
      if !matches!(k.to_lowercase().as_str(), "host" | "content-length" | "connection") {
        req = req.header(k, v);
      }
    }
    let rep = match corps {
      Some(c) => agent.run(req.body(c).map_err(|e| e.to_string())?),
      None => agent.run(req.body(()).map_err(|e| e.to_string())?),
    }
    .map_err(|e| match e {
      ureq::Error::Io(_) | ureq::Error::ConnectionFailed | ureq::Error::HostNotFound => {
        format!("Rien ne répond sur {} : le logiciel (Ollama, LM Studio…) est-il lancé ?", adresse.origin().ascii_serialization())
      }
      autre => format!("Requête locale impossible : {autre}"),
    })?;
    let statut = rep.status().as_u16();
    let entetes_rep: Vec<(String, String)> = rep
      .headers()
      .iter()
      .filter_map(|(k, v)| Some((k.to_string(), v.to_str().ok()?.to_string())))
      .collect();
    Ok::<_, String>((statut, entetes_rep, rep.into_body().into_reader()))
  })
  .await
  .map_err(|e| e.to_string())??;

  // Le corps est lu dans un fil à part et transmis morceau par morceau.
  let (tx, rx) = channel();
  std::thread::spawn(move || {
    let mut tampon = vec![0u8; 16 * 1024];
    loop {
      match lecteur.read(&mut tampon) {
        Ok(0) => break,
        Ok(n) => {
          if tx.send(Ok(tampon[..n].to_vec())).is_err() {
            break;
          }
        }
        Err(e) => {
          let _ = tx.send(Err(format!("Lecture interrompue : {e}")));
          break;
        }
      }
    }
  });
  let id = etat.suivant.fetch_add(1, Ordering::Relaxed);
  etat.flux.lock().unwrap().insert(id, Arc::new(Mutex::new(rx)));
  Ok(Reponse { id, statut, entetes: entetes_rep })
}

/// Morceau suivant du corps de la réponse `id` (ce qui est arrivé depuis le
/// dernier appel), ou `None` quand tout est lu.
#[tauri::command]
pub async fn local_http_lire(etat: tauri::State<'_, Etat>, id: u64) -> Result<Option<Vec<u8>>, String> {
  let Some(rx) = etat.flux.lock().unwrap().get(&id).cloned() else { return Ok(None) };
  let resultat = tauri::async_runtime::spawn_blocking(move || {
    let rx = rx.lock().unwrap();
    let mut morceau = match rx.recv_timeout(Duration::from_secs(300)) {
      Ok(r) => r?,
      Err(RecvTimeoutError::Disconnected) => return Ok(None),
      Err(RecvTimeoutError::Timeout) => return Err("Le service local ne répond plus.".to_string()),
    };
    // Regroupe ce qui est déjà arrivé, pour limiter les allers-retours.
    while let Ok(suite) = rx.try_recv() {
      morceau.extend(suite?);
    }
    Ok(Some(morceau))
  })
  .await
  .map_err(|e| e.to_string())?;
  if !matches!(resultat, Ok(Some(_))) {
    etat.flux.lock().unwrap().remove(&id);
  }
  resultat
}

/// Abandonne la lecture (requête annulée par la page).
#[tauri::command]
pub fn local_http_fermer(etat: tauri::State<'_, Etat>, id: u64) {
  etat.flux.lock().unwrap().remove(&id);
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn seules_les_adresses_locales_passent() {
    assert!(est_local(&Url::parse("http://127.0.0.1:11434/api/tags").unwrap()));
    assert!(est_local(&Url::parse("http://localhost:1234/v1/models").unwrap()));
    assert!(est_local(&Url::parse("http://[::1]:8080/").unwrap()));
    assert!(!est_local(&Url::parse("http://192.168.0.10/").unwrap()));
    assert!(!est_local(&Url::parse("https://example.com/").unwrap()));
    assert!(!est_local(&Url::parse("http://localhost.example.com/").unwrap()));
    assert!(!est_local(&Url::parse("file:///etc/passwd").unwrap()));
    // Autres services de l'ordinateur : refusés.
    assert!(!est_local(&Url::parse("http://localhost/").unwrap()));
    assert!(!est_local(&Url::parse("http://127.0.0.1:2375/containers/json").unwrap()));
    assert!(!est_local(&Url::parse("http://localhost:5432/").unwrap()));
    assert!(est_local(&Url::parse("http://localhost:1337/v1/models").unwrap()));
  }
}

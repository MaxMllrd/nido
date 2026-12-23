//! Mises à jour automatiques de l'appli mère.
//!
//! Au démarrage (puis toutes les 6 heures si l'appli reste ouverte), l'appli
//! lit `latest.json` sur la release fixe « nido-maj » du dépôt. Si une version
//! plus récente existe, une boîte de dialogue propose de l'installer ; le
//! paquet téléchargé n'est installé que si sa signature correspond à la clé
//! publique de `tauri.conf.json` (plugins.updater.pubkey).
//!
//! Tout se passe côté Rust : aucune page web (portail compris) n'a accès au
//! module de mise à jour.

use std::time::Duration;

use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

/// Délai avant la première vérification, pour ne pas ralentir l'ouverture.
const PREMIERE_VERIFICATION: Duration = Duration::from_secs(8);
/// Intervalle entre deux vérifications quand l'appli reste ouverte.
const INTERVALLE: Duration = Duration::from_secs(6 * 60 * 60);

/// Lance la boucle de vérification en tâche de fond.
pub fn demarrer<R: Runtime>(app: AppHandle<R>) {
  // Pas de vérification pendant le développement (`npm run dev`).
  if cfg!(debug_assertions) {
    return;
  }
  tauri::async_runtime::spawn(async move {
    tokio::time::sleep(PREMIERE_VERIFICATION).await;
    // Version refusée (« Plus tard ») : on ne la repropose qu'au prochain lancement.
    let mut refusee: Option<String> = None;
    loop {
      if let Err(e) = verifier(&app, &mut refusee).await {
        // Hors ligne, release absente… : on réessaiera au prochain tour.
        eprintln!("mise à jour : {e}");
      }
      tokio::time::sleep(INTERVALLE).await;
    }
  });
}

async fn verifier<R: Runtime>(app: &AppHandle<R>, refusee: &mut Option<String>) -> Result<(), String> {
  let maj = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
  let Some(maj) = maj else { return Ok(()) };
  if refusee.as_deref() == Some(maj.version.as_str()) {
    return Ok(());
  }

  let texte = message(&maj.current_version, &maj.version, maj.body.as_deref());
  if !demander(app, &texte).await {
    *refusee = Some(maj.version.clone());
    return Ok(());
  }

  maj.download_and_install(|_, _| {}, || {}).await.map_err(|e| {
    app
      .dialog()
      .message(format!("La mise à jour n'a pas pu être installée : {e}\nRéessaie plus tard."))
      .title("Nido")
      .kind(MessageDialogKind::Error)
      .show(|_| {});
    e.to_string()
  })?;
  // Sur Windows, l'installeur a déjà fermé l'appli. Ailleurs, on relance.
  app.restart();
}

/// Texte de la boîte de dialogue.
pub fn message(actuelle: &str, nouvelle: &str, notes: Option<&str>) -> String {
  let mut texte = format!("La version {nouvelle} de Nido est disponible (tu as la {actuelle}).");
  if let Some(n) = notes.map(str::trim).filter(|n| !n.is_empty()) {
    texte.push_str("\n\nNouveautés :\n");
    texte.push_str(n);
  }
  texte.push_str("\n\nL'installer maintenant ? Nido redémarrera tout seul.");
  texte
}

async fn demander<R: Runtime>(app: &AppHandle<R>, texte: &str) -> bool {
  let (tx, rx) = tokio::sync::oneshot::channel();
  app
    .dialog()
    .message(texte)
    .title("Mise à jour de Nido")
    .kind(MessageDialogKind::Info)
    .buttons(MessageDialogButtons::OkCancelCustom("Installer".into(), "Plus tard".into()))
    .show(move |ok| {
      let _ = tx.send(ok);
    });
  rx.await.unwrap_or(false)
}

#[cfg(test)]
mod tests {
  use super::message;

  #[test]
  fn message_avec_et_sans_nouveautes() {
    let sans = message("0.3.0", "0.4.0", None);
    assert!(sans.contains("0.4.0") && sans.contains("0.3.0"));
    assert!(!sans.contains("Nouveautés"));
    let vide = message("0.3.0", "0.4.0", Some("  "));
    assert!(!vide.contains("Nouveautés"));
    let avec = message("0.3.0", "0.4.0", Some("Mises à jour automatiques"));
    assert!(avec.contains("Nouveautés :\nMises à jour automatiques"));
  }
}

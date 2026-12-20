fn main() {
  // Commandes de l'appli déclarées explicitement, pour pouvoir les autoriser
  // au portail en ligne dans capabilities/portail.json.
  tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
    tauri_build::AppManifest::new().commands(&[
      "obd_ports",
      "obd_ble_chercher",
      "obd_ouvrir",
      "obd_envoyer",
      "obd_brut",
      "obd_ligne",
      "obd_kline_reveil",
      "obd_fermer",
      "local_http",
      "local_http_lire",
      "local_http_fermer",
      "logiciels_dossier",
      "logiciels_choisir_dossier",
      "logiciel_etat",
      "logiciel_installer",
      "logiciel_ouvrir",
      "logiciel_desinstaller",
    ]),
  ))
  .expect("échec de la préparation Tauri");
}

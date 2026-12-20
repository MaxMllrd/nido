//! Installation et mise à jour des logiciels complets (dIAy, Auto dIAg…)
//! depuis l'appli mère.
//!
//! Les versions à jour sont déposées par GitHub dans le stockage Supabase
//! (bucket privé « logiciels ») ; le portail obtient un lien de téléchargement
//! temporaire et le passe ici.
//!
//! Sécurité :
//! - l'utilisateur choisit une fois son dossier d'installation, avec la boîte
//!   de dialogue du système ; la page web ne peut pas en donner un autre ;
//! - chaque logiciel va dans `<dossier>/<id>`, et l'appli note les fichiers
//!   qu'elle y pose (`.mes-ateliers.json`). Lors d'une mise à jour ou d'une
//!   désinstallation, elle ne supprime que ces fichiers-là, et seulement dans
//!   ce dossier : jamais ailleurs ;
//! - les téléchargements ne viennent que du stockage Supabase du projet.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Manager, Url};
use tauri_plugin_dialog::DialogExt;

/// Seule source de téléchargement acceptée.
const HOTE_STOCKAGE: &str = "xekskwmyyafnjuumunqc.supabase.co";
const CHEMIN_STOCKAGE: &str = "/storage/v1/object/sign/logiciels/";
const MANIFESTE: &str = ".mes-ateliers.json";
const TEMPORAIRE: &str = ".mes-ateliers-telechargements";

#[derive(Serialize, Deserialize, Default)]
struct Reglages {
  dossier: Option<PathBuf>,
}

/// Ce que l'appli a installé pour un logiciel.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Installe {
  /// Nom du fichier téléchargé (« AutoDiag-Windows-2026-12-20-ab12cd3.zip ») :
  /// le portail le compare au plus récent pour proposer la mise à jour.
  version: String,
  /// Programme à lancer, relatif au dossier du logiciel.
  lanceur: Option<String>,
  /// Fichiers et dossiers posés par l'appli (premier niveau), relatifs au
  /// dossier du logiciel. Vide si un installateur (NSIS) gère lui-même ses fichiers.
  fichiers: Vec<String>,
  /// Installé par un installateur Windows (NSIS) qui a son propre désinstalleur.
  #[serde(default)]
  installateur: bool,
  date: String,
}

// ---------------------------------------------------------------------------
// Contrôles
// ---------------------------------------------------------------------------

fn id_valide(id: &str) -> Result<(), String> {
  if !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
    Ok(())
  } else {
    Err("Nom de logiciel invalide.".into())
  }
}

fn nom_valide(nom: &str) -> Result<&'static str, String> {
  let ok = !nom.is_empty()
    && nom.len() <= 120
    && !nom.starts_with('.')
    && nom.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'));
  let ext = nom.rsplit('.').next().unwrap_or("").to_lowercase();
  match (ok, ext.as_str()) {
    (true, "zip") => Ok("zip"),
    (true, "exe") => Ok("exe"),
    (true, "dmg") => Ok("dmg"),
    _ => Err("Fichier de logiciel invalide (attendu : .zip, .exe ou .dmg).".into()),
  }
}

fn url_valide(url: &str) -> Result<Url, String> {
  let u = Url::parse(url).map_err(|_| "Lien de téléchargement invalide.".to_string())?;
  if u.scheme() == "https" && u.host_str() == Some(HOTE_STOCKAGE) && u.path().starts_with(CHEMIN_STOCKAGE) {
    Ok(u)
  } else {
    Err("Ce lien ne vient pas du stockage des logiciels : refusé.".into())
  }
}

/// Chemin relatif sûr (pas de « .. », pas de chemin absolu).
fn relatif_sur(chemin: &str) -> Option<PathBuf> {
  let p = Path::new(chemin);
  if chemin.is_empty() || !p.components().all(|c| matches!(c, Component::Normal(_))) {
    return None;
  }
  Some(p.to_path_buf())
}

/// Vérifie que `chemin` est bien à l'intérieur de `racine` (liens résolus).
fn dans(racine: &Path, chemin: &Path) -> bool {
  match (racine.canonicalize(), chemin.canonicalize()) {
    (Ok(r), Ok(c)) => c.starts_with(&r) && c != r,
    _ => false,
  }
}

// ---------------------------------------------------------------------------
// Réglages et état
// ---------------------------------------------------------------------------

fn fichier_reglages(app: &AppHandle) -> Result<PathBuf, String> {
  let d = app.path().app_config_dir().map_err(|e| e.to_string())?;
  fs::create_dir_all(&d).map_err(|e| e.to_string())?;
  Ok(d.join("logiciels.json"))
}

fn lire_reglages(app: &AppHandle) -> Reglages {
  fichier_reglages(app)
    .ok()
    .and_then(|f| fs::read_to_string(f).ok())
    .and_then(|t| serde_json::from_str(&t).ok())
    .unwrap_or_default()
}

fn dossier(app: &AppHandle) -> Result<PathBuf, String> {
  lire_reglages(app)
    .dossier
    .filter(|d| d.is_dir())
    .ok_or_else(|| "Choisis d'abord le dossier où installer tes logiciels.".into())
}

fn lire_manifeste(cible: &Path) -> Option<Installe> {
  serde_json::from_str(&fs::read_to_string(cible.join(MANIFESTE)).ok()?).ok()
}

/// Dossier d'installation choisi, ou `None`.
#[tauri::command]
pub fn logiciels_dossier(app: AppHandle) -> Option<String> {
  dossier(&app).ok().map(|d| d.to_string_lossy().into_owned())
}

/// Ouvre la boîte de dialogue du système pour choisir le dossier d'installation.
#[tauri::command]
pub async fn logiciels_choisir_dossier(app: AppHandle) -> Result<Option<String>, String> {
  let Some(choix) = app.dialog().file().set_title("Dossier où installer tes logiciels").blocking_pick_folder() else {
    return Ok(None);
  };
  let chemin = choix.into_path().map_err(|e| e.to_string())?;
  let reglages = Reglages { dossier: Some(chemin.clone()) };
  fs::write(fichier_reglages(&app)?, serde_json::to_string_pretty(&reglages).unwrap()).map_err(|e| e.to_string())?;
  Ok(Some(chemin.to_string_lossy().into_owned()))
}

/// Ce qui est installé pour `id`, ou `None`.
#[tauri::command]
pub fn logiciel_etat(app: AppHandle, id: String) -> Result<Option<Installe>, String> {
  id_valide(&id)?;
  Ok(dossier(&app).ok().and_then(|d| lire_manifeste(&d.join(&id))))
}

// ---------------------------------------------------------------------------
// Installation
// ---------------------------------------------------------------------------

fn telecharger(url: &Url, vers: &Path) -> Result<(), String> {
  let rep = ureq::get(url.as_str()).call().map_err(|e| format!("Téléchargement impossible : {e}"))?;
  let mut lecteur = rep.into_body().into_reader();
  let mut f = fs::File::create(vers).map_err(|e| format!("Écriture impossible : {e}"))?;
  let mut tampon = vec![0u8; 256 * 1024];
  loop {
    let n = lecteur.read(&mut tampon).map_err(|e| format!("Téléchargement interrompu : {e}"))?;
    if n == 0 {
      break;
    }
    f.write_all(&tampon[..n]).map_err(|e| format!("Écriture impossible : {e}"))?;
  }
  Ok(())
}

/// Décompresse dans `vers` (protégé contre les chemins piégés « ../ »).
fn decompresser(archive: &Path, vers: &Path) -> Result<(), String> {
  let mut zip = zip::ZipArchive::new(fs::File::open(archive).map_err(|e| e.to_string())?)
    .map_err(|e| format!("Archive illisible : {e}"))?;
  for i in 0..zip.len() {
    let mut entree = zip.by_index(i).map_err(|e| e.to_string())?;
    let Some(rel) = entree.enclosed_name() else { continue };
    let dest = vers.join(rel);
    if entree.is_dir() {
      fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
      continue;
    }
    if let Some(parent) = dest.parent() {
      fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut f = fs::File::create(&dest).map_err(|e| e.to_string())?;
    std::io::copy(&mut entree, &mut f).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    if let Some(mode) = entree.unix_mode() {
      use std::os::unix::fs::PermissionsExt;
      let _ = fs::set_permissions(&dest, fs::Permissions::from_mode(mode));
    }
  }
  Ok(())
}

/// Une archive qui contient un seul dossier : on prend son contenu.
fn racine_utile(dossier: &Path) -> PathBuf {
  let entrees: Vec<_> = fs::read_dir(dossier).map(|r| r.flatten().map(|e| e.path()).collect()).unwrap_or_default();
  match entrees.as_slice() {
    [seul] if seul.is_dir() && seul.extension().is_none_or(|e| e != "app") => racine_utile(seul),
    _ => dossier.to_path_buf(),
  }
}

/// Supprime les fichiers notés dans le manifeste, et seulement s'ils sont dans `cible`.
fn supprimer_anciens(cible: &Path, ancien: &Installe) {
  for f in &ancien.fichiers {
    let Some(rel) = relatif_sur(f) else { continue };
    let chemin = cible.join(rel);
    if !dans(cible, &chemin) {
      continue;
    }
    let _ = if chemin.is_dir() { fs::remove_dir_all(&chemin) } else { fs::remove_file(&chemin) };
  }
}

/// Programme à lancer parmi les fichiers posés.
fn trouver_lanceur(cible: &Path, fichiers: &[String]) -> Option<String> {
  let ext_voulue = if cfg!(target_os = "macos") { "app" } else if cfg!(windows) { "exe" } else { "" };
  let candidats: Vec<&String> = fichiers
    .iter()
    .filter(|f| {
      let bas = f.to_lowercase();
      !bas.contains("unins") && Path::new(f).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default() == ext_voulue
    })
    .collect();
  if let Some(c) = candidats.first() {
    return Some((*c).clone());
  }
  // Linux : premier fichier exécutable.
  #[cfg(unix)]
  {
    use std::os::unix::fs::PermissionsExt;
    return fichiers
      .iter()
      .find(|f| fs::metadata(cible.join(f)).map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0).unwrap_or(false))
      .cloned();
  }
  #[allow(unreachable_code)]
  None
}

fn noms_premier_niveau(d: &Path) -> Vec<String> {
  let mut v: Vec<String> = fs::read_dir(d)
    .map(|r| r.flatten().map(|e| e.file_name().to_string_lossy().into_owned()).filter(|n| n != MANIFESTE).collect())
    .unwrap_or_default();
  v.sort();
  v
}

fn maintenant() -> String {
  let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
  s.to_string()
}

fn installer_archive(cible: &Path, archive: &Path, tmp: &Path, nom: &str) -> Result<Installe, String> {
  let deballe = tmp.join("nouveau");
  let _ = fs::remove_dir_all(&deballe);
  fs::create_dir_all(&deballe).map_err(|e| e.to_string())?;
  decompresser(archive, &deballe)?;
  let source = racine_utile(&deballe);
  let nouveaux = noms_premier_niveau(&source);
  if nouveaux.is_empty() {
    return Err("L'archive est vide.".into());
  }
  if let Some(ancien) = lire_manifeste(cible) {
    supprimer_anciens(cible, &ancien);
  }
  for n in &nouveaux {
    let dest = cible.join(n);
    // Un fichier du même nom laissé par autre chose : on le remplace seulement
    // s'il est bien dans le dossier du logiciel.
    if dest.exists() && dans(cible, &dest) {
      let _ = if dest.is_dir() { fs::remove_dir_all(&dest) } else { fs::remove_file(&dest) };
    }
    fs::rename(source.join(n), &dest).map_err(|e| format!("Installation impossible ({n}) : {e}"))?;
  }
  Ok(Installe {
    version: nom.into(),
    lanceur: trouver_lanceur(cible, &nouveaux),
    fichiers: nouveaux,
    installateur: false,
    date: maintenant(),
  })
}

/// Installateur Windows (NSIS) : installation silencieuse dans le dossier choisi.
fn installer_exe(cible: &Path, exe: &Path, nom: &str) -> Result<Installe, String> {
  if !cfg!(windows) {
    return Err("Ce fichier est un installateur Windows.".into());
  }
  // /D doit être le dernier argument, sans guillemets (règle NSIS).
  let statut = Command::new(exe)
    .arg("/S")
    .arg(format!("/D={}", cible.display()))
    .status()
    .map_err(|e| format!("Lancement de l'installateur impossible : {e}"))?;
  if !statut.success() {
    return Err(format!("L'installateur a échoué ({statut})."));
  }
  let fichiers = noms_premier_niveau(cible);
  Ok(Installe { version: nom.into(), lanceur: trouver_lanceur(cible, &fichiers), fichiers: vec![], installateur: true, date: maintenant() })
}

/// Image disque Mac : on copie l'appli (.app) dans le dossier choisi.
fn installer_dmg(cible: &Path, dmg: &Path, tmp: &Path, nom: &str) -> Result<Installe, String> {
  if !cfg!(target_os = "macos") {
    return Err("Ce fichier est une image disque Mac.".into());
  }
  let montage = tmp.join("montage");
  fs::create_dir_all(&montage).map_err(|e| e.to_string())?;
  let ok = Command::new("hdiutil")
    .args(["attach", "-nobrowse", "-readonly", "-mountpoint"])
    .arg(&montage)
    .arg(dmg)
    .status()
    .map_err(|e| e.to_string())?;
  if !ok.success() {
    return Err("Impossible d'ouvrir l'image disque.".into());
  }
  let resultat = (|| {
    let app = fs::read_dir(&montage)
      .map_err(|e| e.to_string())?
      .flatten()
      .map(|e| e.path())
      .find(|p| p.extension().is_some_and(|e| e == "app"))
      .ok_or("Aucune appli dans l'image disque.")?;
    let nom_app = app.file_name().unwrap().to_string_lossy().into_owned();
    if let Some(ancien) = lire_manifeste(cible) {
      supprimer_anciens(cible, &ancien);
    }
    let copie = Command::new("cp").arg("-R").arg(&app).arg(cible).status().map_err(|e| e.to_string())?;
    if !copie.success() {
      return Err("Copie de l'appli impossible.".to_string());
    }
    Ok(Installe { version: nom.into(), lanceur: Some(nom_app.clone()), fichiers: vec![nom_app], installateur: false, date: maintenant() })
  })();
  let _ = Command::new("hdiutil").arg("detach").arg(&montage).arg("-quiet").status();
  resultat
}

/// Télécharge et installe (ou met à jour) le logiciel `id`.
/// `nom` : nom du fichier dans le stockage ; `url` : lien temporaire du stockage.
#[tauri::command]
pub async fn logiciel_installer(app: AppHandle, id: String, nom: String, url: String) -> Result<Installe, String> {
  id_valide(&id)?;
  let genre = nom_valide(&nom)?;
  let url = url_valide(&url)?;
  let racine = dossier(&app)?;
  tauri::async_runtime::spawn_blocking(move || {
    let cible = racine.join(&id);
    fs::create_dir_all(&cible).map_err(|e| format!("Impossible de créer {} : {e}", cible.display()))?;
    let tmp = racine.join(TEMPORAIRE).join(&id);
    let _ = fs::remove_dir_all(&tmp);
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let fichier = tmp.join(&nom);
    let resultat = telecharger(&url, &fichier).and_then(|_| match genre {
      "zip" => installer_archive(&cible, &fichier, &tmp, &nom),
      "exe" => installer_exe(&cible, &fichier, &nom),
      _ => installer_dmg(&cible, &fichier, &tmp, &nom),
    });
    let _ = fs::remove_dir_all(racine.join(TEMPORAIRE));
    let installe = resultat?;
    fs::write(cible.join(MANIFESTE), serde_json::to_string_pretty(&installe).unwrap()).map_err(|e| e.to_string())?;
    Ok(installe)
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Lance le logiciel installé.
#[tauri::command]
pub fn logiciel_ouvrir(app: AppHandle, id: String) -> Result<(), String> {
  id_valide(&id)?;
  let cible = dossier(&app)?.join(&id);
  let installe = lire_manifeste(&cible).ok_or("Ce logiciel n'est pas installé.")?;
  let rel = installe.lanceur.as_deref().and_then(relatif_sur).ok_or("Programme à lancer introuvable.")?;
  let chemin = cible.join(rel);
  if !dans(&cible, &chemin) {
    return Err("Programme à lancer introuvable.".into());
  }
  let lance = if cfg!(target_os = "macos") {
    Command::new("open").arg(&chemin).spawn()
  } else {
    Command::new(&chemin).current_dir(chemin.parent().unwrap_or(&cible)).spawn()
  };
  lance.map(|_| ()).map_err(|e| format!("Lancement impossible : {e}"))
}

/// Désinstalle : supprime uniquement ce que l'appli a posé.
#[tauri::command]
pub async fn logiciel_desinstaller(app: AppHandle, id: String) -> Result<(), String> {
  id_valide(&id)?;
  let cible = dossier(&app)?.join(&id);
  let installe = lire_manifeste(&cible).ok_or("Ce logiciel n'est pas installé.")?;
  tauri::async_runtime::spawn_blocking(move || {
    if installe.installateur {
      let desinstalleur = fs::read_dir(&cible)
        .map_err(|e| e.to_string())?
        .flatten()
        .map(|e| e.path())
        .find(|p| p.file_name().is_some_and(|n| n.to_string_lossy().to_lowercase().starts_with("unins")))
        .ok_or("Désinstalleur introuvable.")?;
      Command::new(desinstalleur).arg("/S").status().map_err(|e| e.to_string())?;
    } else {
      supprimer_anciens(&cible, &installe);
    }
    let _ = fs::remove_file(cible.join(MANIFESTE));
    // Le dossier du logiciel n'est retiré que s'il est vide.
    let _ = fs::remove_dir(&cible);
    Ok(())
  })
  .await
  .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
  use super::*;

  fn dossier_test(nom: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("mes-ateliers-test-{nom}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
  }

  #[test]
  fn controles_des_entrees() {
    assert!(id_valide("autodiag").is_ok());
    assert!(id_valide("../x").is_err());
    assert_eq!(nom_valide("AutoDiag-Windows-2026-12-20-ab12cd3.zip"), Ok("zip"));
    assert!(nom_valide("../../evil.zip").is_err());
    assert!(nom_valide("script.sh").is_err());
    assert!(url_valide("https://xekskwmyyafnjuumunqc.supabase.co/storage/v1/object/sign/logiciels/diay/x.exe?token=a").is_ok());
    assert!(url_valide("https://evil.example.com/storage/v1/object/sign/logiciels/x.exe").is_err());
    assert!(url_valide("http://xekskwmyyafnjuumunqc.supabase.co/storage/v1/object/sign/logiciels/x.exe").is_err());
    assert!(url_valide("https://xekskwmyyafnjuumunqc.supabase.co/rest/v1/x").is_err());
    assert!(relatif_sur("../a").is_none());
    assert!(relatif_sur("/etc").is_none());
    assert!(relatif_sur("a/b.dll").is_some());
  }

  #[test]
  fn mise_a_jour_ne_supprime_que_ses_fichiers() {
    let racine = dossier_test("maj");
    let cible = racine.join("autodiag");
    fs::create_dir_all(&cible).unwrap();
    // Fichier de l'utilisateur, à ne jamais toucher.
    fs::write(cible.join("mes-notes.txt"), "à garder").unwrap();
    fs::write(racine.join("voisin.txt"), "à garder").unwrap();

    let creer_zip = |chemin: &Path, fichiers: &[(&str, &str)]| {
      let mut z = zip::ZipWriter::new(fs::File::create(chemin).unwrap());
      for (n, contenu) in fichiers {
        z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(contenu.as_bytes()).unwrap();
      }
      z.finish().unwrap();
    };
    let tmp = racine.join("tmp");
    fs::create_dir_all(&tmp).unwrap();

    // Version 1 : un dossier racine dans l'archive, aplati à l'installation.
    let v1 = tmp.join("v1.zip");
    creer_zip(&v1, &[("AutoDiag/auto_diag.exe", "v1"), ("AutoDiag/data/ancien.dat", "v1")]);
    let i1 = installer_archive(&cible, &v1, &tmp, "v1.zip").unwrap();
    fs::write(cible.join(MANIFESTE), serde_json::to_string(&i1).unwrap()).unwrap();
    assert_eq!(i1.fichiers, vec!["auto_diag.exe", "data"]);
    assert!(cible.join("data/ancien.dat").exists());

    // Version 2 : « ancien.dat » disparaît, les fichiers de l'utilisateur restent.
    let v2 = tmp.join("v2.zip");
    creer_zip(&v2, &[("auto_diag.exe", "v2"), ("lib.dll", "v2")]);
    let i2 = installer_archive(&cible, &v2, &tmp, "v2.zip").unwrap();
    assert_eq!(fs::read_to_string(cible.join("auto_diag.exe")).unwrap(), "v2");
    assert!(!cible.join("data").exists());
    assert!(cible.join("mes-notes.txt").exists());
    assert!(racine.join("voisin.txt").exists());

    // Un manifeste trafiqué ne peut pas faire supprimer hors du dossier.
    let piege = Installe { fichiers: vec!["../voisin.txt".into(), "/etc/hosts".into()], ..i2 };
    supprimer_anciens(&cible, &piege);
    assert!(racine.join("voisin.txt").exists());
    let _ = fs::remove_dir_all(&racine);
  }

  #[test]
  fn archive_piegee_ignoree() {
    let racine = dossier_test("piege");
    let z_path = racine.join("p.zip");
    let mut z = zip::ZipWriter::new(fs::File::create(&z_path).unwrap());
    z.start_file("../../evade.txt", zip::write::SimpleFileOptions::default()).unwrap();
    z.write_all(b"x").unwrap();
    z.start_file("ok.txt", zip::write::SimpleFileOptions::default()).unwrap();
    z.write_all(b"x").unwrap();
    z.finish().unwrap();
    let dest = racine.join("d");
    fs::create_dir_all(&dest).unwrap();
    decompresser(&z_path, &dest).unwrap();
    assert!(dest.join("ok.txt").exists());
    assert!(!racine.parent().unwrap().join("evade.txt").exists());
    let _ = fs::remove_dir_all(&racine);
  }
}

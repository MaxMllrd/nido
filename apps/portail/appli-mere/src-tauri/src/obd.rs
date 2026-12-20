//! Pont vers les interfaces de diagnostic auto, pour Auto dIAg.
//!
//! Interfaces gérées :
//! - **ELM327 Bluetooth classique** : une fois appairé dans les réglages du
//!   système, il apparaît comme un port série (COM3, /dev/cu.OBDII, /dev/rfcomm0).
//! - **ELM327 / STN USB, câbles FORScan** (vLinker FS, OBDLink EX, ELM327
//!   modifiés avec inverseur HS/MS-CAN) : port série USB (FTDI, CH340, CP210x…).
//! - **ELM327 Wi‑Fi** : connexion TCP, en général 192.168.0.10:35000.
//! - **ELM327 Bluetooth basse consommation (BLE)** : Vgate iCar Pro BLE, vLinker MC+…
//! - **Câbles KKL / « VAG-COM » 409.1** (ligne K, ISO 9141-2 et KWP2000) : mode
//!   « kkl », qui imite un ELM327 (voir kkl.rs). Pour les protocoles maison
//!   (KW1281…), mode « brut » avec `obd_kline_reveil` et `obd_brut`.
//!
//! Les câbles VCDS d'origine Ross-Tech (HEX-V2, HEX-NET) utilisent un protocole
//! fermé et chiffré réservé au logiciel VCDS : ils ne peuvent pas être pilotés ici.
//!
//! Dialogue ELM327 : on envoie une commande texte (« ATZ », « 010C »…) terminée
//! par un retour chariot, l'interface répond puis affiche son invite « > ».

use btleplug::api::{
  Central as _, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter, WriteType,
};
use btleplug::platform::{Manager, Peripheral};
use futures_util::StreamExt;
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::{Mutex, Notify};

/// Vitesses essayées, dans l'ordre, quand le site n'en impose pas.
/// 38400 : la plupart des ELM327 ; 115200 : STN, vLinker, OBDLink ; 9600 : vieux clones.
const VITESSES: [u32; 6] = [38400, 115200, 9600, 230400, 500000, 57600];

/// Services BLE connus des ELM327 : (service, caractéristique à lire, à écrire).
const SERVICES_BLE: [(u16, u16, u16); 3] = [(0xFFF0, 0xFFF1, 0xFFF2), (0xFFE0, 0xFFE1, 0xFFE1), (0x18F0, 0x2AF0, 0x2AF1)];

// ---------------------------------------------------------------------------
// État
// ---------------------------------------------------------------------------

enum Lien {
  Serie(Box<dyn serialport::SerialPort>),
  Tcp(TcpStream),
  Ble(LienBle),
  Kkl(Arc<std::sync::Mutex<crate::kkl::Kkl>>),
}

struct LienBle {
  appareil: Peripheral,
  ecriture: Characteristic,
  type_ecriture: WriteType,
  recu: Arc<std::sync::Mutex<Vec<u8>>>,
  signal: Arc<Notify>,
  tache: tauri::async_runtime::JoinHandle<()>,
}

#[derive(Default)]
pub struct Etat {
  lien: Mutex<Option<Lien>>,
  /// Appareils BLE vus au dernier balayage, par identifiant.
  vus_ble: Mutex<HashMap<String, Peripheral>>,
}

async fn fermer_lien(lien: Option<Lien>) {
  if let Some(Lien::Ble(b)) = lien {
    b.tache.abort();
    let _ = b.appareil.disconnect().await;
  }
}

// ---------------------------------------------------------------------------
// Liste des interfaces
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct Interface {
  /// Adresse à passer à `obd_ouvrir` : « COM3 », « /dev/cu.OBDII »,
  /// « wifi:192.168.0.10:35000 » ou « ble:<identifiant> ».
  adresse: String,
  /// Description lisible (« Bluetooth », « USB : FTDI FT232R »…).
  description: String,
  /// « serie », « wifi » ou « ble ».
  transport: &'static str,
  /// Probablement une interface de diagnostic (nom ou puce typique).
  probable: bool,
}

const INDICES: [&str; 16] = [
  "obd", "elm", "vlink", "vgate", "icar", "konnwei", "obdlink", "stn", "forscan", "kkl", "vag", "rfcomm", "ftdi",
  "ft232", "ch340", "cp210",
];

fn semble_obd(texte: &str) -> bool {
  let t = texte.to_lowercase();
  INDICES.iter().any(|i| t.contains(i))
}

fn decrire_port(p: &serialport::SerialPortInfo) -> Interface {
  use serialport::SerialPortType::*;
  let (description, extra, bluetooth) = match &p.port_type {
    BluetoothPort => ("Bluetooth".to_string(), String::new(), true),
    UsbPort(u) => {
      let texte = format!("{} {}", u.manufacturer.clone().unwrap_or_default(), u.product.clone().unwrap_or_default());
      // Puces USB-série courantes des câbles OBD, FORScan et KKL.
      let puce = match u.vid {
        0x0403 => " (FTDI)",
        0x1A86 => " (CH340)",
        0x10C4 => " (CP210x)",
        0x067B => " (PL2303)",
        _ => "",
      };
      (format!("USB : {}{}", texte.trim(), puce).replace(":  (", ": ("), format!("{texte}{puce}"), false)
    }
    PciPort | Unknown => ("Port série".to_string(), String::new(), false),
  };
  Interface {
    probable: bluetooth || semble_obd(&p.port_name) || semble_obd(&extra),
    adresse: p.port_name.clone(),
    description,
    transport: "serie",
  }
}

/// Ports série (Bluetooth classique, USB) et adresses Wi‑Fi habituelles.
/// Les interfaces probables viennent en premier.
#[tauri::command]
pub fn obd_ports() -> Result<Vec<Interface>, String> {
  let mut liste: Vec<Interface> = serialport::available_ports()
    .map_err(|e| format!("Impossible de lister les ports : {e}"))?
    .iter()
    // Sur Mac, chaque port existe en « tty. » et « cu. » : « cu. » est celui à ouvrir.
    .filter(|p| !(cfg!(target_os = "macos") && p.port_name.starts_with("/dev/tty.")))
    .map(decrire_port)
    .collect();
  liste.sort_by_key(|i| !i.probable);
  for (adresse, description) in [
    ("wifi:192.168.0.10:35000", "Wi‑Fi : ELM327 (adresse habituelle)"),
    ("wifi:192.168.4.1:35000", "Wi‑Fi : ELM327 (autre adresse courante)"),
  ] {
    liste.push(Interface { adresse: adresse.into(), description: description.into(), transport: "wifi", probable: false });
  }
  Ok(liste)
}

/// Cherche les interfaces Bluetooth basse consommation pendant `secondes` (3 par défaut).
#[tauri::command]
pub async fn obd_ble_chercher(etat: tauri::State<'_, Etat>, secondes: Option<u64>) -> Result<Vec<Interface>, String> {
  let gestion = Manager::new().await.map_err(|e| format!("Bluetooth indisponible : {e}"))?;
  let adaptateur = gestion
    .adapters()
    .await
    .map_err(|e| format!("Bluetooth indisponible : {e}"))?
    .into_iter()
    .next()
    .ok_or("Aucun adaptateur Bluetooth trouvé, ou Bluetooth désactivé.")?;
  adaptateur.start_scan(ScanFilter::default()).await.map_err(|e| format!("Recherche Bluetooth impossible : {e}"))?;
  tokio::time::sleep(Duration::from_secs(secondes.unwrap_or(3).clamp(1, 15))).await;
  let _ = adaptateur.stop_scan().await;

  let mut vus = etat.vus_ble.lock().await;
  vus.clear();
  let mut liste = Vec::new();
  for appareil in adaptateur.peripherals().await.map_err(|e| e.to_string())? {
    let Ok(Some(proprietes)) = appareil.properties().await else { continue };
    let Some(nom) = proprietes.local_name else { continue };
    let services_obd = proprietes.services.iter().any(|s| SERVICES_BLE.iter().any(|(svc, _, _)| *s == uuid_court(*svc)));
    let id = appareil.id().to_string();
    liste.push(Interface {
      adresse: format!("ble:{id}"),
      description: format!("Bluetooth BLE : {nom}"),
      transport: "ble",
      probable: services_obd || semble_obd(&nom),
    });
    vus.insert(id, appareil);
  }
  liste.sort_by_key(|i| !i.probable);
  Ok(liste)
}

fn uuid_court(court: u16) -> uuid::Uuid {
  uuid::Uuid::from_u128(((court as u128) << 96) | 0x0000_0000_0000_1000_8000_0080_5F9B_34FB)
}

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------

#[derive(Serialize)]
pub struct Connexion {
  adresse: String,
  transport: &'static str,
  /// Vitesse retenue (ports série uniquement).
  vitesse: Option<u32>,
  /// Réponse à « ATI » (« ELM327 v1.5 », « STN2120 v5.6 »…), absente en mode brut.
  identite: Option<String>,
}

fn ouvrir_serie(port: &str, vitesse: u32) -> Result<Box<dyn serialport::SerialPort>, String> {
  serialport::new(port, vitesse).timeout(Duration::from_millis(50)).open().map_err(|e| {
    format!("Impossible d'ouvrir {port} : {e}. Vérifie que l'interface est appairée ou branchée, et contact mis.")
  })
}

/// Demande son identité à un ELM327 / STN. `None` s'il ne répond pas en ELM.
fn identifier(lien: &mut (impl Read + Write + ?Sized)) -> Option<String> {
  let _ = lien.write_all(b"\r");
  let _ = lire_jusqu_invite(lien, Duration::from_millis(300));
  lien.write_all(b"ATI\r").ok()?;
  let rep = lire_jusqu_invite(lien, Duration::from_millis(1500)).ok()?;
  rep.lines().rev().find(|l| !l.eq_ignore_ascii_case("ATI")).map(str::to_string).filter(|l| !l.is_empty() && l != "?")
}

/// Ouvre une interface.
/// - `adresse` : celle donnée par `obd_ports` ou `obd_ble_chercher`.
/// - `mode` :
///   - « auto » (par défaut) : ELM327 / STN, vitesse détectée si absente, identité lue ;
///   - « elm » : ELM327 à la `vitesse` donnée (38400 par défaut), sans rien lui envoyer ;
///   - « kkl » : câble KKL sur la ligne K, qui se pilote ensuite comme un ELM327 ;
///   - « brut » : octets bruts (`obd_brut`), `vitesse` 10400 par défaut.
#[tauri::command]
pub async fn obd_ouvrir(
  etat: tauri::State<'_, Etat>,
  adresse: String,
  vitesse: Option<u32>,
  mode: Option<String>,
) -> Result<Connexion, String> {
  let mode = mode.unwrap_or_else(|| "auto".into());
  if !matches!(mode.as_str(), "auto" | "elm" | "kkl" | "brut") {
    return Err("Mode inconnu : « auto », « elm », « kkl » ou « brut ».".into());
  }
  let brut = mode != "auto";
  let mut garde = etat.lien.lock().await;
  fermer_lien(garde.take()).await;

  if mode == "kkl" {
    if adresse.starts_with("wifi:") || adresse.starts_with("ble:") {
      return Err("Le mode KKL demande un câble USB (port série).".into());
    }
    *garde = Some(Lien::Kkl(crate::kkl::Kkl::ouvrir(&adresse)?));
    return Ok(Connexion { adresse, transport: "serie", vitesse: Some(10400), identite: Some("KKL ligne K".into()) });
  }

  if let Some(cible) = adresse.strip_prefix("wifi:") {
    let addr = cible
      .to_socket_addrs()
      .map_err(|e| format!("Adresse Wi‑Fi invalide : {e}"))?
      .next()
      .ok_or("Adresse Wi‑Fi invalide.")?;
    let mut tcp = TcpStream::connect_timeout(&addr, Duration::from_secs(4))
      .map_err(|e| format!("Connexion Wi‑Fi impossible : {e}. Connecte d'abord l'ordinateur au Wi‑Fi de l'interface."))?;
    tcp.set_read_timeout(Some(Duration::from_millis(50))).ok();
    tcp.set_nodelay(true).ok();
    let identite = if brut { None } else { identifier(&mut tcp) };
    *garde = Some(Lien::Tcp(tcp));
    return Ok(Connexion { adresse, transport: "wifi", vitesse: None, identite });
  }

  if let Some(id) = adresse.strip_prefix("ble:") {
    let appareil = etat
      .vus_ble
      .lock()
      .await
      .get(id)
      .cloned()
      .ok_or("Appareil Bluetooth inconnu : relance la recherche.")?;
    let mut lien = connecter_ble(appareil).await?;
    let identite = if brut { None } else { ble_identifier(&mut lien).await };
    *garde = Some(Lien::Ble(lien));
    return Ok(Connexion { adresse, transport: "ble", vitesse: None, identite });
  }

  // Port série : vitesse imposée, ou essai des vitesses courantes.
  if brut || vitesse.is_some() {
    let v = vitesse.unwrap_or(if mode == "brut" { 10400 } else { 38400 });
    let mut port = ouvrir_serie(&adresse, v)?;
    let identite = if brut { None } else { identifier(port.as_mut()) };
    *garde = Some(Lien::Serie(port));
    return Ok(Connexion { adresse, transport: "serie", vitesse: Some(v), identite });
  }
  let mut derniere_erreur = None;
  for v in VITESSES {
    match ouvrir_serie(&adresse, v) {
      Ok(mut port) => {
        if let Some(identite) = identifier(port.as_mut()) {
          *garde = Some(Lien::Serie(port));
          return Ok(Connexion { adresse, transport: "serie", vitesse: Some(v), identite: Some(identite) });
        }
      }
      // Port absent ou occupé : inutile d'essayer d'autres vitesses.
      Err(e) => {
        derniere_erreur = Some(e);
        break;
      }
    }
  }
  Err(derniere_erreur.unwrap_or_else(|| {
    format!("L'interface sur {adresse} ne répond pas comme un ELM327. Pour un câble KKL, choisis le mode « kkl ».")
  }))
}

async fn connecter_ble(appareil: Peripheral) -> Result<LienBle, String> {
  appareil.connect().await.map_err(|e| format!("Connexion Bluetooth impossible : {e}"))?;
  appareil.discover_services().await.map_err(|e| format!("Services Bluetooth introuvables : {e}"))?;
  let carac = appareil.characteristics();

  // Service ELM connu en priorité, sinon la première paire « notification + écriture ».
  let connue = SERVICES_BLE.iter().find_map(|(svc, lit, ecrit)| {
    let l = carac.iter().find(|c| c.service_uuid == uuid_court(*svc) && c.uuid == uuid_court(*lit))?;
    let e = carac.iter().find(|c| c.service_uuid == uuid_court(*svc) && c.uuid == uuid_court(*ecrit))?;
    Some((l.clone(), e.clone()))
  });
  let (lecture, ecriture) = match connue {
    Some(paire) => paire,
    None => {
      let l = carac.iter().find(|c| c.properties.intersects(CharPropFlags::NOTIFY | CharPropFlags::INDICATE));
      let e = carac
        .iter()
        .find(|c| c.properties.intersects(CharPropFlags::WRITE | CharPropFlags::WRITE_WITHOUT_RESPONSE));
      match (l, e) {
        (Some(l), Some(e)) => (l.clone(), e.clone()),
        _ => {
          let _ = appareil.disconnect().await;
          return Err("Cet appareil Bluetooth n'est pas une interface OBD reconnue.".into());
        }
      }
    }
  };
  let type_ecriture = if ecriture.properties.contains(CharPropFlags::WRITE_WITHOUT_RESPONSE) {
    WriteType::WithoutResponse
  } else {
    WriteType::WithResponse
  };

  appareil.subscribe(&lecture).await.map_err(|e| format!("Abonnement Bluetooth impossible : {e}"))?;
  let mut flux = appareil.notifications().await.map_err(|e| e.to_string())?;
  let recu = Arc::new(std::sync::Mutex::new(Vec::new()));
  let signal = Arc::new(Notify::new());
  let (r, s, uuid_lecture) = (recu.clone(), signal.clone(), lecture.uuid);
  let tache = tauri::async_runtime::spawn(async move {
    while let Some(n) = flux.next().await {
      if n.uuid == uuid_lecture {
        r.lock().unwrap().extend_from_slice(&n.value);
        s.notify_one();
      }
    }
  });
  Ok(LienBle { appareil, ecriture, type_ecriture, recu, signal, tache })
}

async fn ble_ecrire(b: &LienBle, donnees: &[u8]) -> Result<(), String> {
  // Paquets de 20 octets : taille sûre pour tous les adaptateurs BLE.
  for morceau in donnees.chunks(20) {
    b.appareil.write(&b.ecriture, morceau, b.type_ecriture).await.map_err(|e| format!("Envoi Bluetooth impossible : {e}"))?;
  }
  Ok(())
}

/// Attend des octets BLE pendant `delai`, et s'arrête à l'invite « > » si `invite`.
async fn ble_lire(b: &LienBle, delai: Duration, invite: bool) -> Vec<u8> {
  let fin = Instant::now() + delai;
  loop {
    if invite && b.recu.lock().unwrap().contains(&b'>') {
      break;
    }
    let reste = fin.saturating_duration_since(Instant::now());
    if reste.is_zero() || tokio::time::timeout(reste, b.signal.notified()).await.is_err() {
      break;
    }
  }
  std::mem::take(&mut *b.recu.lock().unwrap())
}

async fn ble_identifier(b: &mut LienBle) -> Option<String> {
  ble_ecrire(b, b"\r").await.ok()?;
  ble_lire(b, Duration::from_millis(300), true).await;
  ble_ecrire(b, b"ATI\r").await.ok()?;
  let rep = nettoyer(&ble_lire(b, Duration::from_millis(1500), true).await).ok()?;
  rep.lines().rev().find(|l| !l.eq_ignore_ascii_case("ATI")).map(str::to_string)
}

// ---------------------------------------------------------------------------
// Échanges
// ---------------------------------------------------------------------------

/// Lit jusqu'à l'invite « > » de l'ELM327 (ou jusqu'au délai).
pub fn lire_jusqu_invite(source: &mut (impl Read + ?Sized), delai: Duration) -> Result<String, String> {
  nettoyer(&lire_pendant(source, delai, true)?)
}

/// Lit pendant `delai` ; s'arrête à l'invite « > » si `invite`.
fn lire_pendant(source: &mut (impl Read + ?Sized), delai: Duration, invite: bool) -> Result<Vec<u8>, String> {
  let debut = Instant::now();
  let mut recu = Vec::new();
  let mut tampon = [0u8; 512];
  while debut.elapsed() < delai {
    match source.read(&mut tampon) {
      Ok(0) => {
        if !invite {
          std::thread::sleep(Duration::from_millis(5));
        }
      }
      Ok(n) => {
        recu.extend_from_slice(&tampon[..n]);
        if invite && recu.contains(&b'>') {
          break;
        }
      }
      Err(e) if matches!(e.kind(), std::io::ErrorKind::TimedOut | std::io::ErrorKind::WouldBlock) => {}
      Err(e) => return Err(format!("Lecture impossible : {e}")),
    }
  }
  Ok(recu)
}

fn nettoyer(recu: &[u8]) -> Result<String, String> {
  if !recu.contains(&b'>') {
    return Err("L'interface n'a pas répondu à temps.".into());
  }
  let texte = String::from_utf8_lossy(recu);
  Ok(
    texte
      .replace(['>', '\0'], "")
      .replace('\r', "\n")
      .lines()
      .map(str::trim)
      .filter(|l| !l.is_empty())
      .collect::<Vec<_>>()
      .join("\n"),
  )
}

/// Envoie une commande ELM327 / STN (« ATSP0 », « 010C », « STPX… ») et renvoie
/// la réponse, sans l'invite. `delaiMs` : 5000 par défaut.
#[tauri::command]
pub async fn obd_envoyer(etat: tauri::State<'_, Etat>, commande: String, delai_ms: Option<u64>) -> Result<String, String> {
  let delai = Duration::from_millis(delai_ms.unwrap_or(5000).min(60_000));
  let ligne = format!("{}\r", commande.trim());
  let mut garde = etat.lien.lock().await;
  match garde.as_mut().ok_or("Aucune interface connectée.")? {
    Lien::Serie(p) => {
      let _ = p.clear(serialport::ClearBuffer::Input);
      p.write_all(ligne.as_bytes()).map_err(|e| format!("Envoi impossible : {e}"))?;
      lire_jusqu_invite(p.as_mut(), delai)
    }
    Lien::Tcp(t) => {
      let _ = lire_pendant(t, Duration::from_millis(1), false);
      t.write_all(ligne.as_bytes()).map_err(|e| format!("Envoi impossible : {e}"))?;
      lire_jusqu_invite(t, delai)
    }
    Lien::Ble(b) => {
      b.recu.lock().unwrap().clear();
      ble_ecrire(b, ligne.as_bytes()).await?;
      nettoyer(&ble_lire(b, delai, true).await)
    }
    // Ligne K : peut prendre plusieurs secondes (réveil), hors du fil principal.
    Lien::Kkl(k) => {
      let k = k.clone();
      tauri::async_runtime::spawn_blocking(move || k.lock().unwrap().envoyer(&commande))
        .await
        .map_err(|e| e.to_string())
    }
  }
}

/// Mode brut (câbles KKL, protocoles maison) : envoie `octets` (peut être vide)
/// puis renvoie tout ce qui arrive pendant `attenteMs` (200 par défaut).
/// Attention : sur la ligne K, les octets envoyés reviennent en écho.
#[tauri::command]
pub async fn obd_brut(etat: tauri::State<'_, Etat>, octets: Vec<u8>, attente_ms: Option<u64>) -> Result<Vec<u8>, String> {
  let attente = Duration::from_millis(attente_ms.unwrap_or(200).min(10_000));
  let mut garde = etat.lien.lock().await;
  match garde.as_mut().ok_or("Aucune interface connectée.")? {
    Lien::Serie(p) => {
      p.write_all(&octets).map_err(|e| format!("Envoi impossible : {e}"))?;
      lire_pendant(p.as_mut(), attente, false)
    }
    Lien::Tcp(t) => {
      t.write_all(&octets).map_err(|e| format!("Envoi impossible : {e}"))?;
      lire_pendant(t, attente, false)
    }
    Lien::Ble(b) => {
      ble_ecrire(b, &octets).await?;
      Ok(ble_lire(b, attente, false).await)
    }
    Lien::Kkl(_) => Err("En mode KKL, envoie des commandes OBD avec obd_envoyer (ou ouvre en mode « brut »).".into()),
  }
}

/// Réglages de la ligne série : vitesse, et broches DTR / RTS (certains câbles
/// KKL et FORScan s'en servent pour l'alimentation ou le choix de la ligne).
#[tauri::command]
pub async fn obd_ligne(
  etat: tauri::State<'_, Etat>,
  vitesse: Option<u32>,
  dtr: Option<bool>,
  rts: Option<bool>,
) -> Result<(), String> {
  let mut garde = etat.lien.lock().await;
  let Some(Lien::Serie(p)) = garde.as_mut() else {
    return Err("Réglage réservé aux interfaces série (USB, Bluetooth classique).".into());
  };
  if let Some(v) = vitesse {
    p.set_baud_rate(v).map_err(|e| e.to_string())?;
  }
  if let Some(d) = dtr {
    p.write_data_terminal_ready(d).map_err(|e| e.to_string())?;
  }
  if let Some(r) = rts {
    p.write_request_to_send(r).map_err(|e| e.to_string())?;
  }
  Ok(())
}

/// Réveil d'un calculateur sur la ligne K avec un câble KKL.
/// - `mode` « 5bauds » (ISO 9141 / KW1281, VAG) : envoie `adresse` (0x01 = moteur
///   chez VAG, 0x33 = OBD) à 5 bauds, puis repasse à `vitesse` (10400 par défaut)
///   et renvoie ce que le calculateur répond (0x55, puis ses deux octets clés).
/// - `mode` « rapide » (ISO 14230 / KWP2000) : impulsion 25 ms bas, 25 ms haut ;
///   le site envoie ensuite StartCommunication avec `obd_brut`.
#[tauri::command]
pub async fn obd_kline_reveil(
  etat: tauri::State<'_, Etat>,
  mode: String,
  adresse: Option<u8>,
  vitesse: Option<u32>,
) -> Result<Vec<u8>, String> {
  let mut garde = etat.lien.lock().await;
  let Some(Lien::Serie(p)) = garde.as_mut() else {
    return Err("Le réveil ligne K demande un câble KKL (USB série).".into());
  };
  let v = vitesse.unwrap_or(10400);
  p.set_baud_rate(v).map_err(|e| e.to_string())?;
  let _ = p.clear(serialport::ClearBuffer::All);
  let ligne = |p: &mut Box<dyn serialport::SerialPort>, haut: bool| if haut { p.clear_break() } else { p.set_break() };

  // Ligne au repos (haute) avant de commencer, comme l'exige la norme.
  ligne(p, true).map_err(|e| e.to_string())?;
  match mode.as_str() {
    "5bauds" => {
      std::thread::sleep(Duration::from_millis(300));
      let octet = adresse.unwrap_or(0x33);
      let bit = Duration::from_millis(200);
      // Bit de départ, 8 bits de poids faible en premier, bit d'arrêt.
      ligne(p, false).map_err(|e| e.to_string())?;
      std::thread::sleep(bit);
      for i in 0..8 {
        ligne(p, (octet >> i) & 1 == 1).map_err(|e| e.to_string())?;
        std::thread::sleep(bit);
      }
      ligne(p, true).map_err(|e| e.to_string())?;
      let _ = p.clear(serialport::ClearBuffer::Input);
      std::thread::sleep(bit);
      lire_pendant(p.as_mut(), Duration::from_millis(400), false)
    }
    "rapide" => {
      std::thread::sleep(Duration::from_millis(300));
      ligne(p, false).map_err(|e| e.to_string())?;
      std::thread::sleep(Duration::from_millis(25));
      ligne(p, true).map_err(|e| e.to_string())?;
      std::thread::sleep(Duration::from_millis(25));
      let _ = p.clear(serialport::ClearBuffer::Input);
      Ok(Vec::new())
    }
    _ => Err("Mode inconnu : « 5bauds » ou « rapide ».".into()),
  }
}

#[tauri::command]
pub async fn obd_fermer(etat: tauri::State<'_, Etat>) -> Result<(), String> {
  let mut garde = etat.lien.lock().await;
  fermer_lien(garde.take()).await;
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn reponse_nettoyee_jusqu_a_l_invite() {
    let mut src: &[u8] = b"010C\r41 0C 1A F8 \r\r>";
    assert_eq!(lire_jusqu_invite(&mut src, Duration::from_millis(200)).unwrap(), "010C\n41 0C 1A F8");
  }

  #[test]
  fn pas_d_invite_donne_une_erreur() {
    let mut src: &[u8] = b"SEARCHING...";
    assert!(lire_jusqu_invite(&mut src, Duration::from_millis(50)).is_err());
  }

  #[test]
  fn identite_elm_lue_apres_l_echo() {
    struct Faux(Vec<u8>, usize);
    impl Read for Faux {
      fn read(&mut self, b: &mut [u8]) -> std::io::Result<usize> {
        // Première lecture : invite seule ; ensuite : réponse à ATI.
        let rep: &[u8] = if self.1 == 0 { b">" } else { b"ATI\rELM327 v1.5\r\r>" };
        self.1 += 1;
        b[..rep.len()].copy_from_slice(rep);
        Ok(rep.len())
      }
    }
    impl Write for Faux {
      fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0.extend_from_slice(b);
        Ok(b.len())
      }
      fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
      }
    }
    let mut f = Faux(Vec::new(), 0);
    assert_eq!(identifier(&mut f).as_deref(), Some("ELM327 v1.5"));
    assert_eq!(f.0, b"\rATI\r");
  }

  #[test]
  fn uuid_court_bluetooth() {
    assert_eq!(uuid_court(0xFFF0).to_string(), "0000fff0-0000-1000-8000-00805f9b34fb");
  }

  #[test]
  fn reperage_des_interfaces() {
    assert!(semble_obd("OBDII"));
    assert!(semble_obd("vLinker FS"));
    assert!(semble_obd("USB : FTDI FT232R"));
    assert!(!semble_obd("Souris"));
  }
}

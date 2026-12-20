//! Câble KKL (« VAG-COM 409.1 », puce FTDI ou CH340) : pilotage direct de la
//! ligne K (ISO 9141-2 et ISO 14230-4 KWP2000), sans puce ELM327.
//!
//! Comme dans le logiciel PC d'Auto dIAg (lib/core/kkl_transport.dart), ce mode
//! imite un ELM327 : il répond aux commandes AT et renvoie les trames OBD au
//! même format texte (en-têtes affichés). Le site n'a donc rien de spécial à
//! faire. Les temps de la norme (6 ms entre octets, réveil 5 bauds…) sont tenus
//! ici, côté natif, ce qui serait impossible depuis la page web.
//! Ne marche que sur les voitures dont la prise OBD utilise la ligne K
//! (la plupart de celles d'avant 2008).

use std::collections::VecDeque;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

pub struct Kkl {
  port: Box<dyn serialport::SerialPort>,
  /// Octets reçus avec leur heure d'arrivée (pour séparer les messages).
  rx: VecDeque<(u8, Instant)>,
  /// 0 = pas encore initialisé, 3 = ISO 9141-2, 4 = KWP 5 bauds, 5 = KWP rapide.
  protocole: u8,
  derniere_activite: Instant,
}

/// Attente active : `sleep` n'est pas assez précis pour les 6 ms entre octets.
fn attente_active(ms: u64) {
  let debut = Instant::now();
  while debut.elapsed() < Duration::from_millis(ms) {
    std::hint::spin_loop();
  }
}

fn somme(trame: &[u8]) -> u8 {
  trame.iter().fold(0u8, |a, b| a.wrapping_add(*b))
}

pub fn trame_kwp(donnees: &[u8]) -> Vec<u8> {
  let mut t = vec![0xC0 | donnees.len() as u8, 0x33, 0xF1];
  t.extend_from_slice(donnees);
  t.push(somme(&t));
  t
}

pub fn trame_iso(donnees: &[u8]) -> Vec<u8> {
  let mut t = vec![0x68, 0x6A, 0xF1];
  t.extend_from_slice(donnees);
  t.push(somme(&t));
  t
}

/// Met le message au format texte d'un ELM327 avec en-têtes (3 octets d'en-tête).
pub fn formater(m: &[u8], protocole: u8) -> String {
  let msg: Vec<u8> = if protocole != 3 && (m[0] & 0x3F) == 0 && m.len() > 4 {
    // Retire l'octet de longueur séparé pour garder un en-tête de 3 octets.
    [&m[..3], &m[4..]].concat()
  } else {
    m.to_vec()
  };
  msg.iter().map(|b| format!("{b:02X}")).collect::<Vec<_>>().join(" ")
}

/// Découpe les octets reçus en messages : longueur pour KWP, silence de plus
/// de 15 ms pour ISO 9141.
pub fn decouper(octets: &[(u8, Instant)], protocole: u8) -> Vec<Vec<u8>> {
  let mut messages = Vec::new();
  let mut i = 0;
  while i < octets.len() {
    let f = octets[i].0;
    let long = if protocole != 3 && f & 0x80 != 0 {
      let l = (f & 0x3F) as usize;
      if l == 0 {
        if i + 3 < octets.len() { 4 + octets[i + 3].0 as usize + 1 } else { octets.len() - i }
      } else {
        3 + l + 1
      }
    } else {
      let mut j = i + 1;
      while j < octets.len() && octets[j].1.duration_since(octets[j - 1].1) < Duration::from_millis(15) {
        j += 1;
      }
      j - i
    };
    let fin = (i + long).min(octets.len());
    messages.push(octets[i..fin].iter().map(|e| e.0).collect());
    i = fin;
  }
  messages
}

impl Kkl {
  pub fn ouvrir(nom: &str) -> Result<Arc<Mutex<Kkl>>, String> {
    let port = serialport::new(nom, 10400)
      .data_bits(serialport::DataBits::Eight)
      .stop_bits(serialport::StopBits::One)
      .parity(serialport::Parity::None)
      .flow_control(serialport::FlowControl::None)
      .timeout(Duration::from_millis(2))
      .open()
      .map_err(|e| format!("Impossible d'ouvrir {nom} : {e}. Installe le pilote FTDI ou CH340 si besoin."))?;
    let kkl = Arc::new(Mutex::new(Kkl { port, rx: VecDeque::new(), protocole: 0, derniere_activite: Instant::now() }));
    garder_en_vie(Arc::downgrade(&kkl));
    Ok(kkl)
  }

  /// Récupère ce qui est arrivé sur le port.
  fn recevoir(&mut self) {
    let mut tampon = [0u8; 256];
    if let Ok(n) = self.port.read(&mut tampon) {
      let t = Instant::now();
      self.rx.extend(tampon[..n].iter().map(|b| (*b, t)));
    }
  }

  fn vider(&mut self) {
    self.recevoir();
    self.rx.clear();
  }

  fn lire_octets(&mut self, n: usize, delai_ms: u64) -> Vec<u8> {
    let fin = Instant::now() + Duration::from_millis(delai_ms);
    while self.rx.len() < n && Instant::now() < fin {
      self.recevoir();
    }
    let nb = n.min(self.rx.len());
    self.rx.drain(..nb).map(|e| e.0).collect()
  }

  fn ecrire(&mut self, octets: &[u8]) {
    for b in octets {
      let _ = self.port.write_all(&[*b]);
      attente_active(6); // P4 : délai entre octets du testeur
    }
    // La ligne K renvoie l'écho de ce qu'on envoie : on l'enlève.
    self.lire_octets(octets.len(), 100);
  }

  /// Lit les réponses jusqu'à ce que la ligne reste silencieuse.
  fn lire_messages(&mut self, premier_delai_ms: u64, silence_ms: u64) -> Vec<Vec<u8>> {
    let debut = Instant::now();
    let mut dernier_nb = usize::MAX;
    let mut dernier_changement = debut;
    loop {
      self.recevoir();
      let maintenant = Instant::now();
      if self.rx.len() != dernier_nb {
        dernier_nb = self.rx.len();
        dernier_changement = maintenant;
      }
      if self.rx.is_empty() && maintenant.duration_since(debut) > Duration::from_millis(premier_delai_ms) {
        break;
      }
      if !self.rx.is_empty() && maintenant.duration_since(dernier_changement) > Duration::from_millis(silence_ms) {
        break;
      }
    }
    let octets: Vec<_> = self.rx.drain(..).collect();
    decouper(&octets, self.protocole)
  }

  /// Init rapide KWP2000 : 25 ms bas, 25 ms haut, puis StartCommunication.
  fn init_rapide(&mut self) -> bool {
    std::thread::sleep(Duration::from_millis(350)); // ligne au repos (W5)
    self.vider();
    let _ = self.port.set_break();
    attente_active(25);
    let _ = self.port.clear_break();
    attente_active(25);
    self.ecrire(&trame_kwp(&[0x81]));
    self.lire_messages(300, 60).iter().any(|m| m.len() >= 4 && m.contains(&0xC1))
  }

  /// Init 5 bauds : envoie l'adresse 0x33 bit par bit (200 ms par bit).
  /// Renvoie le second octet clé, ou `None` en cas d'échec.
  fn init_lent(&mut self) -> Option<u8> {
    std::thread::sleep(Duration::from_millis(2600)); // ligne au repos
    self.vider();
    const ADRESSE: u8 = 0x33;
    // Bit de départ (bas), 8 bits de données (poids faible en premier), bit d'arrêt (haut).
    let bits = std::iter::once(0).chain((0..8).map(|i| (ADRESSE >> i) & 1)).chain(std::iter::once(1));
    for bit in bits {
      let _ = if bit == 0 { self.port.set_break() } else { self.port.clear_break() };
      std::thread::sleep(Duration::from_millis(200));
    }
    let _ = self.port.clear_break();
    self.vider();
    let sync = self.lire_octets(3, 600);
    if sync.len() < 3 || sync[0] != 0x55 {
      return None;
    }
    let kb2 = sync[2];
    std::thread::sleep(Duration::from_millis(30)); // W4
    self.ecrire(&[!kb2]);
    let ack = self.lire_octets(1, 200);
    if ack.first() != Some(&!ADRESSE) {
      return None;
    }
    std::thread::sleep(Duration::from_millis(60));
    Some(kb2)
  }

  fn initialiser(&mut self) -> bool {
    if self.init_rapide() {
      self.protocole = 5;
    } else {
      let Some(kb) = self.init_lent() else { return false };
      // Octets clés 08 08 ou 94 94 : ISO 9141-2, sinon KWP2000.
      self.protocole = if kb == 0x08 || kb == 0x94 { 3 } else { 4 };
    }
    self.derniere_activite = Instant::now();
    true
  }

  fn requete(&mut self, donnees: &[u8]) -> Vec<String> {
    let trame = if self.protocole == 3 { trame_iso(donnees) } else { trame_kwp(donnees) };
    self.vider();
    self.ecrire(&trame);
    let mut messages = self.lire_messages(1000, 60);
    // 7F xx 78 : réponse en attente, on attend la suite.
    let mut garde = 0;
    while garde < 10
      && !messages.is_empty()
      && messages.iter().all(|m| m.len() >= 6 && m[m.len() - 4] == 0x7F && m[m.len() - 2] == 0x78)
    {
      garde += 1;
      messages = self.lire_messages(5000, 60);
    }
    self.derniere_activite = Instant::now();
    messages.iter().filter(|m| m.len() >= 5).map(|m| formater(m, self.protocole)).collect()
  }

  /// Traite une commande « façon ELM327 ».
  pub fn envoyer(&mut self, commande: &str) -> String {
    let c = commande.trim().to_uppercase().replace(' ', "");
    if c.starts_with("AT") {
      return match c.as_str() {
        "ATZ" | "ATWS" | "ATI" => "KKL ligne K".into(),
        "ATDPN" => self.protocole.to_string(),
        "ATRV" => String::new(),
        _ => "OK".into(),
      };
    }
    if c.is_empty() || !c.len().is_multiple_of(2) || !c.chars().all(|ch| ch.is_ascii_hexdigit()) {
      return "?".into();
    }
    if self.protocole == 0 && !self.initialiser() {
      return "UNABLE TO CONNECT".into();
    }
    let donnees: Vec<u8> = (0..c.len()).step_by(2).map(|i| u8::from_str_radix(&c[i..i + 2], 16).unwrap()).collect();
    let lignes = self.requete(&donnees);
    if lignes.is_empty() { "NO DATA".into() } else { lignes.join("\n") }
  }
}

/// Sans échange pendant 5 s, le calculateur coupe la session : on envoie
/// « 0100 » après 2,5 s de silence. S'arrête quand la connexion est fermée.
fn garder_en_vie(kkl: Weak<Mutex<Kkl>>) {
  std::thread::spawn(move || {
    loop {
      std::thread::sleep(Duration::from_secs(1));
      let Some(k) = kkl.upgrade() else { break };
      // Si une requête est en cours, elle tient déjà la session.
      if let Ok(mut k) = k.try_lock()
        && k.protocole != 0
        && k.derniere_activite.elapsed() >= Duration::from_millis(2500)
      {
        k.envoyer("0100");
      }
    }
  });
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn trames_avec_somme_de_controle() {
    assert_eq!(trame_kwp(&[0x81]), vec![0xC1, 0x33, 0xF1, 0x81, 0x66]);
    assert_eq!(trame_iso(&[0x01, 0x00]), vec![0x68, 0x6A, 0xF1, 0x01, 0x00, 0xC4]);
  }

  #[test]
  fn decoupage_kwp_par_longueur() {
    let t = Instant::now();
    let octets: Vec<_> = [0x83, 0xF1, 0x10, 0x41, 0x0C, 0x1A, 0xFF, 0x82, 0xF1, 0x10, 0x41, 0x00, 0xFF]
      .iter()
      .map(|b| (*b, t))
      .collect();
    let m = decouper(&octets, 5);
    assert_eq!(m.len(), 2);
    assert_eq!(formater(&m[0], 5), "83 F1 10 41 0C 1A FF");
  }

  #[test]
  fn decoupage_iso_par_silence() {
    let t = Instant::now();
    let plus_tard = t + Duration::from_millis(40);
    let octets = vec![(0x48, t), (0x6B, t), (0x10, t), (0x41, plus_tard), (0x00, plus_tard)];
    assert_eq!(decouper(&octets, 3).len(), 2);
  }

  #[test]
  fn octet_de_longueur_separe_retire() {
    assert_eq!(formater(&[0x80, 0xF1, 0x10, 0x02, 0x41, 0x0C, 0x00], 5), "80 F1 10 41 0C 00");
  }
}

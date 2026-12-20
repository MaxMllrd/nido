/// Types de câbles et adaptateurs que l'utilisateur peut choisir.
enum CableType {
  elm327Bluetooth(
    'ELM327 Bluetooth',
    'Appaire d\'abord l\'adaptateur dans les paramètres Bluetooth de Windows '
        '(code souvent 1234 ou 0000). Il apparaît ensuite comme un port COM.',
    supported: true,
    defaultBaud: 38400,
  ),
  elm327Usb(
    'ELM327 USB (câble)',
    'Branche le câble. S\'il n\'apparaît pas, installe le pilote CH340 ou FTDI '
        'selon la puce du câble.',
    supported: true,
    defaultBaud: 38400,
  ),
  fordElm327(
    'Câble Ford (ELM327 avec interrupteur HS/MS-CAN)',
    'Laisse l\'interrupteur sur HS-CAN pour le moteur. Ce câble se pilote '
        'comme un ELM327 USB.',
    supported: true,
    defaultBaud: 38400,
  ),
  kklVag(
    'Câble KKL « VAG-COM 409.1 » (ligne K, expérimental)',
    'Pilotage direct de la ligne K. Marche seulement sur les voitures dont la '
        'prise OBD utilise la ligne K (la plupart d\'avant 2008), pas sur les '
        'voitures récentes en CAN. La connexion prend 5 à 10 secondes. Installe '
        'le pilote FTDI ou CH340 si le port n\'apparaît pas.',
    supported: true,
    defaultBaud: 10400,
  ),
  hexCanVcds(
    'Câble VCDS HEX-CAN (copie)',
    'Ce câble ne parle que le langage du logiciel VCDS et ne peut pas être '
        'piloté par ce programme. Utilise un ELM327 à la place.',
    supported: false,
    defaultBaud: 0,
  ),
  simulator(
    'Simulateur (sans voiture)',
    'Fausse voiture avec quelques défauts, pour essayer le logiciel.',
    supported: true,
    defaultBaud: 0,
  );

  const CableType(this.label, this.help,
      {required this.supported, required this.defaultBaud});

  final String label;
  final String help;
  final bool supported;
  final int defaultBaud;

  bool get usesSerialPort => supported && this != CableType.simulator;
}

/// Vitesses essayées tour à tour quand la vitesse n'est pas connue.
const autoBaudRates = [38400, 115200, 9600, 57600, 230400, 500000];

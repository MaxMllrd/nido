// Catalogue des marques et modèles courants en France, pour la saisie
// assistée dans « Mon garage ». La saisie reste libre : un modèle absent
// peut toujours être tapé à la main.

const carCatalog = <String, List<String>>{
  'Abarth': ['500', '595', '695', '124 Spider'],
  'Alfa Romeo': ['147', '156', '159', 'Giulietta', 'Giulia', 'MiTo', 'Stelvio', 'Tonale'],
  'Audi': ['A1', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'Q2', 'Q3', 'Q5', 'Q7', 'Q8', 'TT', 'e-tron'],
  'BMW': ['Série 1', 'Série 2', 'Série 3', 'Série 4', 'Série 5', 'Série 7', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'Z4', 'i3', 'iX'],
  'BYD': ['Atto 3', 'Dolphin', 'Seal', 'Han', 'Tang'],
  'Chevrolet': ['Aveo', 'Captiva', 'Cruze', 'Spark', 'Trax'],
  'Citroën': ['C1', 'C2', 'C3', 'C3 Aircross', 'C3 Picasso', 'C4', 'C4 Picasso', 'C4 Cactus', 'C5', 'C5 Aircross', 'C5 X', 'C8', 'Berlingo', 'Jumpy', 'Jumper', 'Xsara', 'Xsara Picasso', 'Saxo', 'DS3', 'ë-C4', 'Ami'],
  'Cupra': ['Born', 'Formentor', 'Leon', 'Ateca', 'Tavascan'],
  'Dacia': ['Logan', 'Sandero', 'Sandero Stepway', 'Duster', 'Lodgy', 'Dokker', 'Jogger', 'Spring'],
  'DS': ['DS 3', 'DS 3 Crossback', 'DS 4', 'DS 5', 'DS 7', 'DS 9'],
  'Fiat': ['500', '500X', '500L', 'Panda', 'Punto', 'Grande Punto', 'Tipo', 'Doblo', 'Ducato', 'Bravo', 'Multipla', 'Qubo', 'Fiorino'],
  'Ford': ['Fiesta', 'Focus', 'Focus II', 'Focus III', 'Focus IV', 'Mondeo', 'Ka', 'Ka+', 'Fusion', 'B-Max', 'C-Max', 'S-Max', 'Galaxy', 'Kuga', 'Puma', 'EcoSport', 'Edge', 'Mustang', 'Mustang Mach-E', 'Ranger', 'Transit', 'Transit Connect', 'Transit Custom', 'Tourneo Connect', 'Tourneo Custom'],
  'Honda': ['Jazz', 'Civic', 'Accord', 'CR-V', 'HR-V', 'ZR-V', 'e:Ny1', 'Insight', 'FR-V', 'CR-Z', 'Honda e'],
  'Hyundai': ['i10', 'i20', 'i30', 'i40', 'ix20', 'ix35', 'Kona', 'Tucson', 'Santa Fe', 'Bayon', 'Ioniq', 'Ioniq 5', 'Getz'],
  'Jaguar': ['XE', 'XF', 'XJ', 'E-Pace', 'F-Pace', 'I-Pace', 'X-Type'],
  'Jeep': ['Renegade', 'Compass', 'Cherokee', 'Grand Cherokee', 'Wrangler', 'Avenger'],
  'Kia': ['Picanto', 'Rio', 'Ceed', 'ProCeed', 'Stonic', 'Niro', 'Sportage', 'Sorento', 'Soul', 'Venga', 'XCeed', 'EV6'],
  'Land Rover': ['Defender', 'Discovery', 'Discovery Sport', 'Freelander', 'Range Rover', 'Range Rover Evoque', 'Range Rover Sport', 'Range Rover Velar'],
  'Lexus': ['CT', 'IS', 'ES', 'NX', 'RX', 'UX', 'LBX'],
  'Mazda': ['2', '3', '5', '6', 'CX-3', 'CX-30', 'CX-5', 'CX-60', 'MX-5', 'MX-30'],
  'Mercedes-Benz': ['Classe A', 'Classe B', 'Classe C', 'Classe E', 'Classe S', 'CLA', 'CLS', 'GLA', 'GLB', 'GLC', 'GLE', 'ML', 'Vito', 'Sprinter', 'Citan', 'EQA', 'EQC'],
  'MG': ['MG3', 'MG4', 'MG5', 'ZS', 'HS', 'Marvel R'],
  'Mini': ['Mini', 'Clubman', 'Countryman', 'Paceman', 'Cabrio'],
  'Mitsubishi': ['Space Star', 'Colt', 'ASX', 'Eclipse Cross', 'Outlander', 'L200', 'Pajero'],
  'Nissan': ['Micra', 'Note', 'Juke', 'Qashqai', 'X-Trail', 'Leaf', 'Pulsar', 'Navara', 'NV200', 'Ariya'],
  'Opel': ['Corsa', 'Astra', 'Insignia', 'Meriva', 'Zafira', 'Mokka', 'Crossland', 'Grandland', 'Adam', 'Karl', 'Agila', 'Vectra', 'Combo', 'Vivaro', 'Movano'],
  'Peugeot': ['106', '107', '108', '206', '207', '208', '2008', '306', '307', '308', '3008', '406', '407', '408', '508', '5008', '806', '807', 'Partner', 'Rifter', 'Expert', 'Boxer', 'Bipper', 'RCZ', 'e-208', 'e-2008'],
  'Porsche': ['911', 'Boxster', 'Cayman', 'Cayenne', 'Macan', 'Panamera', 'Taycan'],
  'Renault': ['Twingo', 'Clio', 'Clio II', 'Clio III', 'Clio IV', 'Clio V', 'Captur', 'Mégane', 'Mégane II', 'Mégane III', 'Mégane IV', 'Scénic', 'Grand Scénic', 'Kadjar', 'Austral', 'Arkana', 'Koleos', 'Laguna', 'Talisman', 'Espace', 'Kangoo', 'Trafic', 'Master', 'Zoé', 'Modus', 'Fluence', 'Symbol'],
  'Seat': ['Ibiza', 'Leon', 'Arona', 'Ateca', 'Tarraco', 'Alhambra', 'Altea', 'Toledo', 'Mii', 'Exeo', 'Cordoba'],
  'Škoda': ['Citigo', 'Fabia', 'Scala', 'Rapid', 'Octavia', 'Superb', 'Kamiq', 'Karoq', 'Kodiaq', 'Yeti', 'Roomster', 'Enyaq'],
  'Smart': ['Fortwo', 'Forfour', '#1', '#3'],
  'SsangYong': ['Tivoli', 'Korando', 'Rexton'],
  'Subaru': ['Impreza', 'XV', 'Forester', 'Outback', 'Legacy', 'BRZ'],
  'Suzuki': ['Alto', 'Celerio', 'Swift', 'Baleno', 'Ignis', 'SX4', 'S-Cross', 'Vitara', 'Grand Vitara', 'Jimny'],
  'Tesla': ['Model 3', 'Model Y', 'Model S', 'Model X'],
  'Toyota': ['Aygo', 'Aygo X', 'Yaris', 'Yaris Cross', 'Auris', 'Corolla', 'C-HR', 'RAV4', 'Prius', 'Avensis', 'Verso', 'Land Cruiser', 'Hilux', 'Proace', 'bZ4X'],
  'Volkswagen': ['Up', 'Fox', 'Lupo', 'Polo', 'Golf', 'Golf Plus', 'Golf SW', 'Jetta', 'Bora', 'Passat', 'Arteon', 'Scirocco', 'Beetle', 'T-Cross', 'T-Roc', 'Tiguan', 'Touareg', 'Touran', 'Sharan', 'Caddy', 'Transporter', 'Crafter', 'ID.3', 'ID.4'],
  'Volvo': ['C30', 'S40', 'S60', 'S80', 'S90', 'V40', 'V50', 'V60', 'V70', 'V90', 'XC40', 'XC60', 'XC90', 'EX30'],
};

/// Marques et modèles de motos et scooters courants en France.
const motoCatalog = <String, List<String>>{
  'Aprilia': ['RS 125', 'RS 457', 'RS 660', 'RSV4', 'Tuono 125', 'Tuono 660', 'Tuono V4', 'Tuareg 660', 'Shiver 900', 'Dorsoduro 900', 'SR GT', 'SX 125'],
  'Benelli': ['TRK 502', 'TRK 702', 'Leoncino 500', 'Leoncino 800', '502C', '752S', 'BN 125', 'Imperiale 400'],
  'Beta': ['RR 125', 'RR 300', 'Alp 4.0', 'RR Enduro 4T', 'Xtrainer'],
  'BMW Motorrad': ['G 310 R', 'G 310 GS', 'F 750 GS', 'F 800 GS', 'F 850 GS', 'F 900 R', 'F 900 XR', 'R 1200 GS', 'R 1250 GS', 'R 1300 GS', 'R 1250 RT', 'R nineT', 'R 18', 'S 1000 R', 'S 1000 RR', 'S 1000 XR', 'K 1600 GT', 'C 400 X', 'C 400 GT', 'CE 04'],
  'Brixton': ['Crossfire 500', 'Felsberg 125', 'Cromwell 1200', 'Sunray 125'],
  'Can-Am': ['Spyder', 'Ryker'],
  'CFMoto': ['300NK', '450NK', '650NK', '700CL-X', '800MT', '450MT', '450SR', '800NK'],
  'Ducati': ['Monster', 'Monster 821', 'Monster 937', 'Scrambler Icon', 'Scrambler 1100', 'Multistrada V2', 'Multistrada V4', 'Multistrada 950', 'Multistrada 1260', 'DesertX', 'Hypermotard 950', 'Panigale V2', 'Panigale V4', 'Streetfighter V2', 'Streetfighter V4', 'Diavel', 'XDiavel', 'SuperSport 950'],
  'Fantic': ['Caballero 500', 'Caballero 125', 'XEF 125', 'XMF 125'],
  'GasGas': ['EC 250', 'EC 300', 'MC 250', 'SM 700', 'ES 700'],
  'Harley-Davidson': ['Sportster 883', 'Sportster 1200', 'Sportster S', 'Nightster', 'Iron 883', 'Forty-Eight', 'Street Bob', 'Fat Bob', 'Fat Boy', 'Softail Standard', 'Low Rider', 'Heritage Classic', 'Breakout', 'Road King', 'Street Glide', 'Road Glide', 'Pan America', 'Street 750'],
  'Honda': ['CB 125 R', 'CB 125 F', 'CB 500 F', 'CB 500 X', 'CB 650 R', 'CB 750 Hornet', 'CB 1000 R', 'CBR 125 R', 'CBR 500 R', 'CBR 650 R', 'CBR 600 RR', 'CBR 1000 RR', 'CRF 300 L', 'CRF 1100 L Africa Twin', 'XL 750 Transalp', 'NC 750 X', 'NT 1100', 'Rebel 500', 'Rebel 1100', 'CMX 125', 'MSX 125 Grom', 'Monkey 125', 'Gold Wing', 'Deauville', 'Varadero', 'Forza 125', 'Forza 350', 'Forza 750', 'PCX 125', 'SH 125', 'SH 350', 'X-ADV'],
  'Husqvarna': ['Svartpilen 125', 'Svartpilen 401', 'Svartpilen 801', 'Vitpilen 401', 'Vitpilen 801', 'Norden 901', '701 Enduro', '701 Supermoto', 'TE 300', 'FE 350'],
  'Indian': ['Scout', 'Scout Bobber', 'Chief', 'Chieftain', 'FTR', 'Springfield', 'Roadmaster'],
  'Kawasaki': ['Z125', 'Z400', 'Z500', 'Z650', 'Z650 RS', 'Z750', 'Z800', 'Z900', 'Z900 RS', 'Z H2', 'Ninja 125', 'Ninja 400', 'Ninja 500', 'Ninja 650', 'Ninja ZX-6R', 'Ninja ZX-10R', 'Ninja 1000 SX', 'Ninja H2', 'Versys 650', 'Versys 1000', 'Versys-X 300', 'Vulcan S', 'ER-6n', 'Eliminator 500', 'KLR 650', 'KLX 230', 'W800'],
  'Kymco': ['Agility', 'People S', 'Like', 'Downtown', 'X-Town', 'AK 550', 'DT X360', 'CV3'],
  'KTM': ['125 Duke', '390 Duke', '690 Duke', '790 Duke', '890 Duke', '990 Duke', '1290 Super Duke R', 'RC 125', 'RC 390', '390 Adventure', '790 Adventure', '890 Adventure', '1290 Super Adventure', '690 SMC R', '690 Enduro R', 'EXC 300', 'EXC-F 350', 'SX-F 450'],
  'Mash': ['Five Hundred', 'Seventy', 'Scrambler 400', 'Dirt Track 125'],
  'Moto Guzzi': ['V7', 'V9', 'V85 TT', 'V100 Mandello', 'Stelvio', 'California', 'Audace', 'Griso'],
  'Moto Morini': ['X-Cape 650', 'Seiemmezzo', 'Corsaro'],
  'MV Agusta': ['Brutale 800', 'Brutale 1000', 'Dragster 800', 'F3 800', 'Turismo Veloce', 'Superveloce', 'Enduro Veloce'],
  'Peugeot Motocycles': ['Django', 'Kisbee', 'Speedfight', 'Tweet', 'Pulsion', 'Metropolis', 'XP400', 'Citystar'],
  'Piaggio': ['Liberty', 'Medley', 'Beverly', 'MP3 300', 'MP3 400', 'MP3 500', 'MP3 530', 'Zip', 'Typhoon', '1'],
  'Royal Enfield': ['Classic 350', 'Bullet 350', 'Meteor 350', 'Hunter 350', 'Himalayan', 'Himalayan 450', 'Scram 411', 'Interceptor 650', 'Continental GT 650', 'Super Meteor 650', 'Shotgun 650'],
  'Sherco': ['SE 300', 'SEF 250', '125 SM-R', '300 SE Factory'],
  'Suzuki': ['GSX-S125', 'GSX-R125', 'GSX-8S', 'GSX-8R', 'GSX-S750', 'GSX-S950', 'GSX-S1000', 'GSX-S1000 GT', 'GSX-R600', 'GSX-R750', 'GSX-R1000', 'GSR 600', 'GSR 750', 'SV 650', 'Gladius', 'Bandit 650', 'Bandit 1250', 'Hayabusa', 'V-Strom 250', 'V-Strom 650', 'V-Strom 800', 'V-Strom 1050', 'DR-Z 400', 'Katana', 'Burgman 125', 'Burgman 400', 'Address'],
  'SWM': ['Gran Milano', 'Superdual', 'Ace of Spades'],
  'SYM': ['Symphony', 'Fiddle', 'Jet 14', 'Cruisym', 'Joymax Z', 'Maxsym TL', 'ADX 125', 'NH T 125'],
  'Triumph': ['Trident 660', 'Street Triple', 'Speed Triple', 'Tiger 660', 'Tiger 850', 'Tiger 900', 'Tiger 1200', 'Tiger Sport 660', 'Bonneville T100', 'Bonneville T120', 'Speed Twin 900', 'Speed Twin 1200', 'Speed 400', 'Scrambler 400 X', 'Scrambler 900', 'Scrambler 1200', 'Thruxton', 'Rocket 3', 'Daytona 660', 'Street Twin'],
  'Vespa': ['Primavera', 'Sprint', 'GTS 125', 'GTS 300', 'GTV', 'Elettrica', 'LX', 'ET4'],
  'Voge': ['300 Rally', '500 DS', '525 DSX', '650 DS', '900 DSX', 'SR4 Max'],
  'Yamaha': ['MT-125', 'MT-03', 'MT-07', 'MT-09', 'MT-10', 'YZF-R125', 'YZF-R3', 'YZF-R7', 'YZF-R6', 'YZF-R1', 'XSR 125', 'XSR 700', 'XSR 900', 'Tracer 7', 'Tracer 9', 'Ténéré 700', 'Super Ténéré', 'FZ6', 'FZ8', 'Fazer', 'XJ6', 'XJR 1300', 'WR 125', 'WR 450F', 'YZ 250F', 'Bolt', 'XV 950', 'NMAX 125', 'XMAX 125', 'XMAX 300', 'TMAX', 'Tricity'],
  'Zero Motorcycles': ['S', 'SR', 'SR/F', 'SR/S', 'DSR/X', 'FX'],
  'Zontes': ['125 G1', '350 T', '350 R', '350 X', '350 D'],
};

/// Marques qui commencent par (ou contiennent) le texte tapé.
Iterable<String> matchMakes(String q, {bool moto = false}) {
  final cat = moto ? motoCatalog : carCatalog;
  final t = q.toLowerCase().trim();
  if (t.isEmpty) return cat.keys;
  return cat.keys.where((m) => m.toLowerCase().contains(t));
}

String _fold(String s) => s.toLowerCase().trim().replaceAll('š', 's').replaceAll('ë', 'e');

/// Modèles d'une marque (casse et accents de la marque ignorés au mieux).
List<String> modelsFor(String make, {bool moto = false}) {
  final cat = moto ? motoCatalog : carCatalog;
  final t = _fold(make);
  for (final e in cat.entries) {
    final k = _fold(e.key);
    if (k == t || (t.length >= 3 && k.startsWith(t)) || (t == 'vw' && k == 'volkswagen') || (t == 'mercedes' && k == 'mercedes-benz') || (t == 'bmw' && k == 'bmw motorrad') || (t == 'peugeot' && k == 'peugeot motocycles')) {
      return e.value;
    }
  }
  return const [];
}

/// Marque connue uniquement pour ses deux-roues (pour cocher « Moto » d'office).
bool isMotoOnlyMake(String make) {
  final t = _fold(make);
  if (t.isEmpty) return false;
  final inMoto = motoCatalog.keys.any((k) => _fold(k) == t);
  final inCar = carCatalog.keys.any((k) => _fold(k) == t);
  return inMoto && !inCar;
}

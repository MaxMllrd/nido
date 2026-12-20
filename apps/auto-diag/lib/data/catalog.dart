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

/// Marques qui commencent par (ou contiennent) le texte tapé.
Iterable<String> matchMakes(String q) {
  final t = q.toLowerCase().trim();
  if (t.isEmpty) return carCatalog.keys;
  return carCatalog.keys.where((m) => m.toLowerCase().contains(t));
}

/// Modèles d'une marque (casse et accents de la marque ignorés au mieux).
List<String> modelsFor(String make) {
  final t = make.toLowerCase().trim().replaceAll('š', 's').replaceAll('ë', 'e');
  for (final e in carCatalog.entries) {
    final k = e.key.toLowerCase().replaceAll('š', 's').replaceAll('ë', 'e');
    if (k == t || (t.length >= 3 && k.startsWith(t)) || (t == 'vw' && k == 'volkswagen') || (t == 'mercedes' && k == 'mercedes-benz')) {
      return e.value;
    }
  }
  return const [];
}

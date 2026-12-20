// Fenêtre d'accueil : dIAg a besoin d'un adaptateur pour parler à la
// voiture. Explique lequel choisir selon le véhicule et l'usage, avec des
// liens de recherche Amazon triés par avis clients. Affichée une seule fois
// au premier lancement, puis accessible depuis Paramètres > Câble.

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

const _seenKey = 'adapterGuideSeen';

/// Recherche Amazon.fr triée par avis clients (« les mieux notés »).
Uri amazonSearch(String query) =>
    Uri.https('www.amazon.fr', '/s', {'k': query, 's': 'review-rank'});

/// Affiche la fenêtre au premier lancement seulement.
Future<void> maybeShowAdapterGuide(BuildContext context) async {
  final prefs = await SharedPreferences.getInstance();
  if (prefs.getBool(_seenKey) ?? false) return;
  if (!context.mounted) return;
  await showAdapterGuide(context);
  await prefs.setBool(_seenKey, true);
}

Future<void> showAdapterGuide(BuildContext context) => showDialog<void>(
  context: context,
  builder: (_) => const AdapterGuideDialog(),
);

enum VehicleKind { recentCar, oldCar, moto }

class AdapterChoice {
  const AdapterChoice(
    this.title,
    this.badge,
    this.why,
    this.limits,
    this.query,
  );
  final String title;
  final String badge;
  final String why;
  final String limits;
  final String? query;
}

const _recentCar = <AdapterChoice>[
  AdapterChoice(
    'ELM327 Bluetooth « classique » (Vgate iCar Pro Bluetooth 3.0)',
    'Le plus simple · 20 à 35 €',
    'Sans fil : tu le branches sous le volant et tu l\'appaires dans Windows. Parfait pour lire et effacer les codes et voir les valeurs en direct.',
    'Prends une version Bluetooth 3.0 ou « classique » : les versions Bluetooth 4.0 / BLE seules ne créent pas de port COM sur Windows. Les modèles à 5 € sont souvent des copies peu fiables.',
    'Vgate iCar Pro Bluetooth 3.0 OBD2',
  ),
  AdapterChoice(
    'OBDLink MX+ (Bluetooth)',
    'Le meilleur sans fil · 100 à 140 €',
    'Puce STN bien plus rapide et fiable qu\'un ELM327. Idéal pour les données en direct, les calculateurs constructeur et les futures fonctions (anciennes VAG, Ford).',
    'Plus cher. Fonctionne sur Windows en Bluetooth classique.',
    'OBDLink MX+',
  ),
  AdapterChoice(
    'OBDLink EX (câble USB)',
    'Le plus fiable · 60 à 80 €',
    'Câble USB : aucune coupure possible pendant une écriture. C\'est le choix recommandé pour le codage des options et les réglages des calculateurs.',
    'Il faut un PC portable dans la voiture.',
    'OBDLink EX USB',
  ),
  AdapterChoice(
    'ELM327 USB avec puce FTDI et interrupteur HS/MS-CAN',
    'Petit budget filaire · 15 à 30 €',
    'Câble USB économique. L\'interrupteur donne accès au second réseau des Ford (confort, tableau de bord).',
    'Vérifie la mention « FTDI » et « PIC18F25K80 » dans l\'annonce : les autres copies gèrent mal certaines commandes.',
    'ELM327 USB FTDI interrupteur HS MS CAN',
  ),
];

const _oldCar = <AdapterChoice>[
  AdapterChoice(
    'D\'abord : vérifie si ta voiture a une prise OBD2',
    'Gratuit',
    'Cherche une prise trapézoïdale à 16 broches sous le volant, près du boîtier de fusibles ou sous le cendrier. En Europe, les essences d\'après 2001 et les diesels d\'après 2004 en ont une, et beaucoup de voitures plus anciennes aussi.',
    'Si tu la trouves, prends un adaptateur de l\'onglet « Voiture récente ».',
    null,
  ),
  AdapterChoice(
    'VAG d\'avant 2001 (prise ronde 2x2) : câble KKL USB + adaptateur 2x2',
    'Expérimental · 15 à 25 €',
    'Le logiciel a un mode « câble KKL » expérimental qui peut lire les codes moteur sur ces voitures.',
    'Ne permet pas le codage. Résultats variables selon le calculateur.',
    'câble KKL 409.1 USB adaptateur VAG 2x2 OBD2',
  ),
  AdapterChoice(
    'Peugeot / Citroën (prise 30 broches), Renault (prise 12 broches)…',
    'Non pris en charge',
    'Des adaptateurs vers OBD2 existent, mais ils ne changent que la forme de la prise : les calculateurs de ces voitures parlent un langage propre à la marque qu\'un ELM327 ne comprend pas.',
    'Pour ces voitures, il faut un outil dédié à la marque. dIAg ne pourra pas les lire.',
    'adaptateur PSA 30 broches OBD2',
  ),
];

const _moto = <AdapterChoice>[
  AdapterChoice(
    'ELM327 Bluetooth + câble adaptateur pour ta marque de moto',
    'Selon le modèle · 30 à 50 €',
    'Beaucoup de motos récentes (Euro 4, environ 2016 et après) ont une prise de diagnostic, mais pas au format voiture : il faut un câble adaptateur vers la prise OBD2 16 broches (Honda 4 ou 6 broches, Yamaha 3 ou 4 broches, KTM 6 broches, Kawasaki, Suzuki, Ducati…).',
    'Toutes les motos ne parlent pas le langage OBD standard : sur certaines Honda, Yamaha ou Ducati, seule une partie des codes sera lisible. Vérifie les avis pour ton modèle exact avant d\'acheter.',
    'câble adaptateur moto OBD2 16 broches',
  ),
  AdapterChoice(
    'Adaptateur Bluetooth « classique » (Vgate iCar Pro Bluetooth 3.0)',
    'À brancher sur le câble ci-dessus · 20 à 35 €',
    'Compact, il tient sous la selle.',
    'Comme pour les voitures : la version Bluetooth 3.0 / classique est nécessaire sur Windows.',
    'Vgate iCar Pro Bluetooth 3.0 OBD2',
  ),
];

class AdapterGuideDialog extends StatefulWidget {
  const AdapterGuideDialog({super.key});

  @override
  State<AdapterGuideDialog> createState() => _AdapterGuideDialogState();
}

class _AdapterGuideDialogState extends State<AdapterGuideDialog> {
  VehicleKind kind = VehicleKind.recentCar;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final choices = switch (kind) {
      VehicleKind.recentCar => _recentCar,
      VehicleKind.oldCar => _oldCar,
      VehicleKind.moto => _moto,
    };
    return AlertDialog(
      title: const Text('Bienvenue dans dIAg'),
      content: SizedBox(
        width: 820,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Pour lire ta voiture, dIAg a besoin d\'un adaptateur branché sur sa prise de diagnostic : un boîtier Bluetooth (sans fil) ou un câble USB (plus fiable). '
                'Sans adaptateur, tu peux déjà tout essayer avec le mode « Simulateur » dans Paramètres > Câble et connexion.',
              ),
              const SizedBox(height: 16),
              Text('Quel véhicule as-tu ?', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              SegmentedButton<VehicleKind>(
                segments: const [
                  ButtonSegment(
                    value: VehicleKind.recentCar,
                    icon: Icon(Icons.directions_car),
                    label: Text('Voiture avec prise OBD2'),
                  ),
                  ButtonSegment(
                    value: VehicleKind.oldCar,
                    icon: Icon(Icons.car_repair),
                    label: Text('Voiture ancienne'),
                  ),
                  ButtonSegment(
                    value: VehicleKind.moto,
                    icon: Icon(Icons.two_wheeler),
                    label: Text('Moto'),
                  ),
                ],
                selected: {kind},
                onSelectionChanged: (v) => setState(() => kind = v.first),
              ),
              const SizedBox(height: 16),
              for (final c in choices) _card(theme, c),
              const SizedBox(height: 8),
              Text(
                'Les liens ouvrent une recherche Amazon triée par avis clients : vérifie la compatibilité avec ton modèle dans les avis avant d\'acheter. '
                'En résumé : Bluetooth pour le confort, câble USB pour modifier des réglages en toute sécurité.',
                style: theme.textTheme.bodySmall,
              ),
            ],
          ),
        ),
      ),
      actions: [
        FilledButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('C\'est compris'),
        ),
      ],
    );
  }

  Widget _card(ThemeData theme, AdapterChoice c) => Card(
    margin: const EdgeInsets.only(bottom: 10),
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(c.title, style: theme.textTheme.titleMedium),
              ),
              Chip(label: Text(c.badge)),
            ],
          ),
          const SizedBox(height: 4),
          Text(c.why),
          const SizedBox(height: 4),
          Text(
            c.limits,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 8),
          if (c.query != null)
            OutlinedButton.icon(
              onPressed: () => launchUrl(amazonSearch(c.query!)),
              icon: const Icon(Icons.shopping_cart_outlined),
              label: const Text('Voir les mieux notés sur Amazon'),
            ),
        ],
      ),
    ),
  );
}

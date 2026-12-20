/// Catalogue des interventions courantes, utilisé par l'assistant guidé
/// « Nouvelle intervention » : on choisit un soin, on répond à quelques
/// questions, et l'intervention (titre, pièces, entretien) se remplit seule.
library;

/// Une réponse possible à une question.
class WizardOption {
  const WizardOption(this.label, {this.parts = const [], this.planIds = const [], this.title, this.preselected = false, this.note});

  final String label;

  /// Pièces ou produits. `{e}` est remplacé par l'essieu choisi (« avant »…).
  final List<String> parts;

  /// Lignes du plan d'entretien remises à zéro par cette opération.
  final List<String> planIds;

  /// Morceau de titre (par défaut, le libellé).
  final String? title;
  final bool preselected;

  /// Remarque ajoutée aux notes de l'intervention.
  final String? note;
}

class WizardQuestion {
  const WizardQuestion(this.id, this.text, this.options, {this.multi = true, this.axle = false});
  final String id;
  final String text;
  final List<WizardOption> options;
  final bool multi;

  /// Question « avant / arrière / les deux / je ne sais pas ».
  final bool axle;
}

class JobCategory {
  const JobCategory(this.id, this.label, this.questions, {this.alsoDo = const []});
  final String id;
  final String label;
  final List<WizardQuestion> questions;

  /// « À faire en même temps » : proposé à la fin.
  final List<WizardOption> alsoDo;
}

const axleQuestion = WizardQuestion('essieu', 'Sur quel essieu ?', [
  WizardOption('Avant', title: 'avant'),
  WizardOption('Arrière', title: 'arrière'),
  WizardOption('Les deux', title: 'avant et arrière'),
  WizardOption('Je ne sais pas', title: '(essieu à déterminer)', note: 'Essieu à déterminer au démontage.'),
], multi: false, axle: true);

/// Suffixes d'essieu pour les pièces, selon la réponse.
List<String> axleSuffixes(String? answer) => switch (answer) {
      'Avant' => [' avant'],
      'Arrière' => [' arrière'],
      'Les deux' => [' avant', ' arrière'],
      _ => [''],
    };

const jobCatalog = <JobCategory>[
  JobCategory('vidange', 'Vidange et filtres', [
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Huile + filtre à huile', title: 'vidange', parts: ['Huile moteur', 'Filtre à huile', 'Joint de bouchon de vidange'], planIds: ['vidange'], preselected: true),
      WizardOption('Filtre à air', parts: ['Filtre à air'], planIds: ['filtre_air']),
      WizardOption('Filtre d\'habitacle', parts: ['Filtre d\'habitacle'], planIds: ['filtre_habitacle']),
      WizardOption('Filtre à gazole', parts: ['Filtre à gazole'], planIds: ['filtre_gazole']),
      WizardOption('Filtre à essence', parts: ['Filtre à essence'], planIds: ['filtre_essence']),
    ]),
  ], alsoDo: [
    WizardOption('Remise à zéro du témoin d\'entretien', note: 'Témoin d\'entretien remis à zéro.'),
    WizardOption('Contrôle des niveaux (refroidissement, frein, lave-glace)', note: 'Niveaux contrôlés.'),
    WizardOption('Contrôle pression des pneus', planIds: ['pneus']),
  ]),
  JobCategory('freins', 'Freins', [
    axleQuestion,
    WizardQuestion('quoi', 'Qu\'est-ce que tu changes ?', [
      WizardOption('Plaquettes', parts: ['Plaquettes de frein{e}'], planIds: ['plaquettes'], preselected: true),
      WizardOption('Disques', parts: ['Disques de frein{e}'], planIds: ['plaquettes']),
      WizardOption('Mâchoires / tambours', parts: ['Mâchoires de frein{e}', 'Tambours de frein{e}']),
      WizardOption('Étriers', parts: ['Étrier de frein{e}']),
      WizardOption('Flexibles', parts: ['Flexible de frein{e}']),
    ]),
  ], alsoDo: [
    WizardOption('Purge du liquide de frein', parts: ['Liquide de frein DOT 4'], planIds: ['liquide_frein']),
    WizardOption('Témoins d\'usure', parts: ['Témoin d\'usure plaquettes{e}']),
    WizardOption('Nettoyant frein et graisse', parts: ['Nettoyant frein']),
  ]),
  JobCategory('distribution', 'Distribution', [
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Kit de distribution', parts: ['Kit de distribution'], planIds: ['distribution'], preselected: true),
      WizardOption('Pompe à eau', parts: ['Pompe à eau'], planIds: ['distribution'], preselected: true),
      WizardOption('Courroie d\'accessoires + galet', parts: ['Courroie d\'accessoires', 'Galet tendeur'], planIds: ['accessoires']),
    ]),
  ], alsoDo: [
    WizardOption('Liquide de refroidissement', parts: ['Liquide de refroidissement'], planIds: ['liquide_refroidissement']),
    WizardOption('Joint spi d\'arbre à cames', parts: ['Joint spi arbre à cames']),
  ]),
  JobCategory('embrayage', 'Embrayage', [
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Kit d\'embrayage', parts: ['Kit d\'embrayage'], preselected: true),
      WizardOption('Volant moteur bimasse', parts: ['Volant moteur bimasse']),
      WizardOption('Butée hydraulique', parts: ['Butée d\'embrayage hydraulique']),
    ]),
  ], alsoDo: [
    WizardOption('Purge / liquide d\'embrayage', parts: ['Liquide de frein DOT 4']),
    WizardOption('Vidange de boîte', parts: ['Huile de boîte'], planIds: ['boite']),
    WizardOption('Joint spi de vilebrequin', parts: ['Joint spi vilebrequin']),
  ]),
  JobCategory('pneus', 'Pneus', [
    axleQuestion,
    WizardQuestion('quoi', 'Qu\'est-ce que tu fais ?', [
      WizardOption('Pneus neufs', parts: ['Pneus{e} (x2)'], planIds: ['pneus'], preselected: true),
      WizardOption('Permutation', title: 'permutation', planIds: ['pneus']),
      WizardOption('Réparation crevaison', parts: ['Mèche / champignon de réparation']),
    ]),
  ], alsoDo: [
    WizardOption('Équilibrage', note: 'Équilibrage fait.'),
    WizardOption('Géométrie / parallélisme', note: 'Géométrie à faire ou faite.'),
    WizardOption('Valves neuves', parts: ['Valves']),
  ]),
  JobCategory('batterie', 'Batterie et charge', [
    WizardQuestion('quoi', 'Que fais-tu ?', [
      WizardOption('Batterie neuve', parts: ['Batterie'], planIds: ['batterie'], preselected: true),
      WizardOption('Alternateur', parts: ['Alternateur']),
      WizardOption('Démarreur', parts: ['Démarreur']),
    ]),
  ], alsoDo: [
    WizardOption('Nettoyage des cosses', note: 'Cosses nettoyées.'),
    WizardOption('Contrôle de la charge (13,8 à 14,7 V moteur tournant)', planIds: ['batterie']),
  ]),
  JobCategory('clim', 'Climatisation', [
    WizardQuestion('quoi', 'Que fais-tu ?', [
      WizardOption('Recharge de clim', parts: ['Recharge de clim'], planIds: ['clim'], preselected: true),
      WizardOption('Recherche de fuite', parts: ['Traceur UV']),
      WizardOption('Compresseur', parts: ['Compresseur de clim']),
      WizardOption('Condenseur', parts: ['Condenseur de clim']),
    ]),
  ], alsoDo: [
    WizardOption('Filtre d\'habitacle', parts: ['Filtre d\'habitacle'], planIds: ['filtre_habitacle']),
    WizardOption('Désinfection du circuit', parts: ['Nettoyant clim']),
  ]),
  JobCategory('suspension', 'Suspension et direction', [
    axleQuestion,
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Amortisseurs', parts: ['Amortisseurs{e} (x2)'], preselected: true),
      WizardOption('Coupelles', parts: ['Coupelles d\'amortisseur{e}']),
      WizardOption('Ressorts', parts: ['Ressorts de suspension{e}']),
      WizardOption('Biellettes de barre stabilisatrice', parts: ['Biellettes de barre stabilisatrice{e}']),
      WizardOption('Rotules', parts: ['Rotule de direction{e}']),
      WizardOption('Silentblocs / triangles', parts: ['Triangle de suspension{e}']),
    ]),
  ], alsoDo: [
    WizardOption('Géométrie / parallélisme', note: 'Géométrie à faire après intervention.'),
  ]),
  JobCategory('allumage', 'Allumage et injection', [
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Bougies d\'allumage', parts: ['Bougies d\'allumage'], planIds: ['bougies']),
      WizardOption('Bobines d\'allumage', parts: ['Bobine d\'allumage']),
      WizardOption('Bougies de préchauffage', parts: ['Bougies de préchauffage']),
      WizardOption('Injecteurs', parts: ['Injecteur']),
    ]),
  ], alsoDo: [
    WizardOption('Effacement des codes défaut après réparation', note: 'Codes défaut effacés après réparation.'),
  ]),
  JobCategory('echappement', 'Échappement et antipollution', [
    WizardQuestion('quoi', 'Que remplaces-tu ?', [
      WizardOption('Silencieux', parts: ['Silencieux']),
      WizardOption('Catalyseur', parts: ['Catalyseur']),
      WizardOption('Sonde lambda', parts: ['Sonde lambda']),
      WizardOption('Nettoyage FAP', parts: ['Nettoyant FAP']),
      WizardOption('Vanne EGR (nettoyage ou remplacement)', parts: ['Vanne EGR']),
    ]),
  ], alsoDo: [
    WizardOption('Joints et colliers', parts: ['Joints et colliers d\'échappement']),
    WizardOption('Effacement des codes défaut après réparation', note: 'Codes défaut effacés après réparation.'),
  ]),
];

/// Résultat de l'assistant : de quoi remplir une intervention.
class WizardResult {
  WizardResult(this.title, this.parts, this.planIds, this.notes);
  final String title;
  final List<String> parts;
  final List<String> planIds;
  final String notes;
}

/// Calcule titre, pièces et entretien à partir des réponses.
/// [answers] : id de question -> libellés choisis ; [alsoDo] : libellés choisis.
WizardResult buildWizardResult(JobCategory c, Map<String, Set<String>> answers, Set<String> alsoDo) {
  final axle = answers['essieu']?.firstOrNull;
  final suffixes = axleSuffixes(axle);
  final parts = <String>[];
  final plan = <String>[];
  final notes = <String>[];
  final titleBits = <String>[];

  void apply(WizardOption o) {
    for (final p in o.parts) {
      if (p.contains('{e}')) {
        for (final s in suffixes) {
          parts.add(p.replaceAll('{e}', s));
        }
      } else {
        parts.add(p);
      }
    }
    plan.addAll(o.planIds);
    if (o.note != null) notes.add(o.note!);
  }

  for (final q in c.questions) {
    final chosen = answers[q.id] ?? const {};
    for (final o in q.options.where((o) => chosen.contains(o.label))) {
      apply(o);
      if (!q.axle) titleBits.add((o.title ?? o.label).toLowerCase());
    }
  }
  for (final o in c.alsoDo.where((o) => alsoDo.contains(o.label))) {
    apply(o);
  }

  final axleTitle = axle == null ? '' : ' ${axleQuestion.options.firstWhere((o) => o.label == axle).title}';
  final what = titleBits.isEmpty ? '' : ' : ${titleBits.join(', ')}';
  return WizardResult(
    '${c.label}$axleTitle$what',
    parts.toSet().toList(),
    plan.toSet().toList(),
    notes.join('\n'),
  );
}

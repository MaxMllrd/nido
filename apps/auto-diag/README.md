# Auto-dIAg

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#auto-diag-lauto-et-la-moto). Ici : le détail d’Auto dIAg. Tâches : [docs/taches/auto-diag.md](../../docs/taches/auto-diag.md).

Logiciel de diagnostic automobile multimarque pour PC Windows, compatible avec
les adaptateurs **ELM327** en Bluetooth et en câble USB.

## Ce qu'il fait

- **Lit les codes défaut** du calculateur moteur : enregistrés, en attente et permanents.
- **Efface les codes** et éteint le voyant moteur, après confirmation.
- Pour chaque code, il affiche d'abord **une phrase simple en français**, puis
  **l'intitulé officiel traduit**, et les **pièces à vérifier**, de la plus probable
  à la moins probable.
- **Véhicule** : plaque, marque, modèle, motorisation et **VIN**. Le VIN peut être lu
  directement dans la voiture.
- **Pièces** : liens de recherche déjà remplis avec le véhicule (Oscaro, Autodoc, Google).
- **Données figées** : l'état du moteur au moment où le défaut est apparu.
- **Prêt pour le contrôle technique** : l'état des tests antipollution embarqués.
- **En direct** : régime, vitesse, températures, turbo, débit d'air, sondes lambda,
  corrections de mélange… avec des courbes. Lecture groupée de 6 valeurs par
  requête en CAN, pour aller plus vite. Enregistrement en CSV, lisible dans Excel.
- **Performances** : chrono 0 à 100 km/h, reprise 80 à 120 km/h, puissance estimée.
- **Historique** de chaque diagnostic par véhicule, sauvegardé automatiquement en
  fichiers dans `Documents\AutoDiag`, avec un export PDF :
  - `historique.json` : l'historique complet, relu au démarrage, avec une copie `.bak` ;
  - `historique_codes.csv` : le journal, avec une ligne par code et par lecture ou effacement
    (état, calculateur, voyant, km depuis effacement, km voyant allumé, batterie) ;
  - `suivi_codes.csv` : le suivi par code (situation actuelle, première et dernière fois vu,
    nombre de lectures, effacé ou non et quand, revenu après effacement).
- **Mon garage** : plusieurs véhicules, choisis à tout moment dans la barre du haut
  (bouton + pour en ajouter un). Les infos du véhicule choisi sont envoyées aux
  recherches de pièces et à l'assistant IA.
- **Budget** : sous chaque code, le prix indicatif des pièces probables et un coût
  global, pièces seules ou avec la main-d'œuvre d'un garage (taux réglable).
- **Travaux** : entretien à prévoir selon le kilométrage et l'âge (plan modifiable),
  travaux exigés par les codes défaut actifs, et interventions faites.
- **Assistant guidé** : « Nouvelle intervention » propose les soins courants (vidange,
  freins, distribution…), pose les bonnes questions (avant, arrière, les deux…) et ce
  qui se fait en même temps, puis prépare le **compte rendu par mail** : code défaut,
  pièces changées, coût, kilométrage et toutes les données du véhicule.
- **Assistant IA** : un mécanicien virtuel qui connaît le véhicule, ses codes et son
  entretien. Fonctionne avec une IA locale gratuite (Ollama, LM Studio, détectés
  automatiquement) ou n'importe quelle IA en ligne par clé API (OpenAI, Anthropic,
  Mistral, Gemini, Groq, OpenRouter…). Une clé rangée dans Nido passe par le relais
  `ia-relais` et ne quitte pas le serveur ; une clé saisie dans le logiciel reste sur l'appareil.
- **Simulateur** pour essayer le logiciel sans voiture.
- **Photo du véhicule** : la sienne (bouton « Ma photo »), rangée dans les Documents de Nido quand on est connecté,
  donc la même sur le PC, le téléphone et la version en ligne ; sinon la photo du modèle (Wikipédia, licence libre).
- **Documents du véhicule** : carte grise, factures, contrôles techniques, assurance… rangés depuis la fiche dans les
  Documents de Nido (privés, 150 Mo par personne, corbeille de 30 jours), à ouvrir sur tous ses appareils.
- **Motos et scooters** : une fiche peut être « Moto » (36 marques au catalogue), avec un plan d'entretien adapté (chaîne, soupapes, fourche) et la prise de diagnostic de chaque marque.
- **Introduction** : selon le type, la marque, le modèle et l'année saisis, dit si le véhicule est
  lisible par dIAg, liste ce qu'il faut acheter (adaptateur, câble moto, outils) avec des recherches
  Amazon, et propose une série de petits tutos.

Huit onglets : Introduction, Mon garage, Diagnostic (codes, en direct, performances), Travaux,
Boutique, Assistant IA, Historique et Paramètres (câble, IA, mail et budget). La connexion se
lance depuis la barre du haut.

Les enregistrements CSV et les rapports PDF sont rangés dans `Documents\AutoDiag`.

## Installation

1. Ouvre l'onglet **Actions** du dépôt, puis la dernière exécution réussie de
   « Auto dIAg – logiciels Windows et Mac ».
2. Télécharge l'archive **AutoDiag-Windows**, décompresse-la, puis lance `auto_diag.exe`.

## Brancher l'adaptateur

| Câble | Ce qu'il faut faire |
|---|---|
| ELM327 Bluetooth | Appaire-le dans les paramètres Bluetooth de Windows (code 1234 ou 0000). Il apparaît comme un port COM. |
| ELM327 USB | Branche-le. Installe le pilote CH340 ou FTDI s'il n'apparaît pas. |
| Câble Ford (interrupteur HS/MS-CAN) | Mets l'interrupteur sur HS-CAN. Il se pilote comme un ELM327 USB. |
| KKL « VAG-COM 409.1 » | Expérimental : ligne K seulement (voitures d'avant 2008 environ), connexion en 5 à 10 s. |
| VCDS HEX-CAN (copie) | Incompatible, car il ne parle que le langage du logiciel VCDS. |

Mets le contact, moteur arrêté, puis clique sur **Se connecter**. La vitesse du port est
détectée automatiquement.

## Limites connues

- Les mesures de performance se font uniquement sur circuit ou sur une route fermée.
- Le câble KKL n'a pas encore été essayé sur une vraie voiture.
- Les commandes OBD standard couvrent le **moteur et l'antipollution**. L'ABS,
  l'airbag et l'habitacle utilisent des protocoles propres à chaque marque.
- Les codes propres à une marque (P1xxx…) n'ont qu'une description générale.
- Pas de recherche automatique par plaque, car elle demande un service payant.

## Développement

```
flutter pub get
flutter test
flutter run -d windows
```

Code : `lib/core` (communication ELM327 et OBD), `lib/data` (base des codes en
français, VIN, pièces), `lib/ui` (écrans).

<!-- Note de déploiement (21/12/2026) : relance le build Vercel après le transfert du dépôt dans Nido-LM (5e essai, après reconnexion). -->

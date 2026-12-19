# Auto-dIAg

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
- **Simulateur** pour essayer le logiciel sans voiture.

Les enregistrements CSV et les rapports PDF sont rangés dans `Documents\AutoDiag`.

## Installation

1. Ouvre l'onglet **Actions** du dépôt, puis la dernière exécution réussie de
   « Fabriquer le logiciel Windows ».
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

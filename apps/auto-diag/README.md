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
- **Simulateur** pour essayer le logiciel sans voiture.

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
| KKL « VAG-COM 409.1 » | Pas encore pris en charge. |
| VCDS HEX-CAN (copie) | Incompatible, car il ne parle que le langage du logiciel VCDS. |

Mets le contact, moteur arrêté, puis clique sur **Se connecter**. La vitesse du port est
détectée automatiquement.

## Limites connues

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

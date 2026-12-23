# Nido : l'appli mère

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#lappli-nido-pour-ordinateur). Ici : le détail technique de l’appli pour ordinateur. Tâches : [docs/taches/appli-mere.md](../../docs/taches/appli-mere.md).

Logiciel Windows, Mac, Linux et Android qui ouvre le portail
(https://diay-ten.vercel.app) et toutes les sous-applis, comme sur le site.
Compte, thème, applis masquées et clé API sont ceux du site : ils sont donc
identiques sur tous les appareils. Sur iPhone, on installe le site depuis Safari
(Partager > Sur l'écran d'accueil).

## Ce que l'appli ajoute au site

Chaque page n'a que les droits dont elle a besoin (`src-tauri/capabilities/`) :

| Page | Droits |
| --- | --- |
| tout le site (`site.json`, Parley compris) | thème de la barre de titre |
| accueil du portail, `/` (`portail.json`) | « Enregistrer sous », IA locale, logiciels complets, liens externes |
| Auto dIAg, `/mecanique/` (`mecanique.json`) | dongle OBD, IA locale, liens externes |

Attention : pour Tauri, une adresse `https://site/` seule veut dire « toutes les pages » ;
l'accueil s'écrit donc `https://diay-ten.vercel.app/{index.html}?`.

- Une vraie fenêtre, qui retient sa taille ; relancer l'appli remet la fenêtre au premier plan.
- Les liens externes s'ouvrent dans le navigateur, et les `mailto:` dans la messagerie.
- Enregistrer des fichiers avec la boîte « Enregistrer sous » du système (exports de dIAy) :
  seul le fichier choisi par l'utilisateur devient accessible, rien d'autre sur le disque.
- La barre de titre suit le thème clair / sombre du portail (`localStorage['portail.theme']`).
- **IA locale** (Ollama, LM Studio…) : tout `fetch()` de la page vers `localhost`,
  `127.0.0.1` ou `[::1]` sur les ports 11434, 1234, 8080 ou 1337 passe par l'appli (pas de
  blocage CORS), réponse en direct morceau par morceau. Aucune autre adresse ni aucun autre
  port n'est relayé. Voir `src-tauri/src/local.rs`.
- **Logiciels complets** (dIAy, Auto dIAg…) : boutons Installer / Ouvrir / Mise à jour
  sur les cartes du portail (`src/hub/LogicielAppliMere.tsx`). L'utilisateur choisit une
  fois son dossier ; chaque logiciel va dans `<dossier>/<id>` avec un manifeste
  `.mes-ateliers.json` des fichiers posés. Une mise à jour ou une désinstallation ne
  supprime que ces fichiers, et seulement dans ce dossier. Téléchargements acceptés
  uniquement depuis le stockage Supabase « logiciels ». Voir `src-tauri/src/logiciels.rs`.
- Sur ordinateur, l'accès aux interfaces de diagnostic auto, pour Auto dIAg :
  `window.__APPLI_MERE__.obd` (voir `src-tauri/src/obd.rs`).

| Interface | Comment | Mode |
| --- | --- | --- |
| ELM327 Bluetooth classique | appairer dans les réglages du système, puis choisir son port (COM…, /dev/cu.…) | auto |
| ELM327 / STN USB, câbles FORScan (vLinker FS, OBDLink EX, ELM327 avec inverseur HS/MS-CAN) | port USB (pilote FTDI / CH340 si besoin) | auto |
| ELM327 Wi‑Fi | se connecter au Wi‑Fi de l'interface, adresse `wifi:192.168.0.10:35000` | auto |
| ELM327 Bluetooth BLE (Vgate iCar Pro BLE…) | `chercherBle()` puis l'adresse `ble:…` | auto |
| Câble KKL « VAG-COM 409.1 » (ligne K, voitures d'avant 2008 environ) | port USB | kkl |
| Câble VCDS HEX-V2 / HEX-NET (Ross-Tech) | protocole fermé réservé à VCDS : impossible | — |

```js
const obd = window.__APPLI_MERE__?.obd;            // null sur Android, absent dans un navigateur
const liste = [...await obd.ports(), ...await obd.chercherBle()];
await obd.ouvrir(liste[0].adresse);                 // { identite: 'ELM327 v1.5', vitesse: 38400, … }
await obd.envoyer('010C');                          // '41 0C 1A F8'
await obd.ouvrir('COM4', { mode: 'kkl' });          // câble KKL, ensuite mêmes commandes qu'un ELM327
```

## Installer Nido

Guide pas à pas pour tout le monde : [INSTALLER.md](INSTALLER.md) (joint aussi à chaque release).

Dans [Releases](https://github.com/Nido-LM/nido/releases), la dernière « Nido x.y.z » :
- **Windows** : `Nido_x.y.z_x64-setup.exe` (installation pour l'utilisateur, sans droits administrateur).
  Windows peut afficher « éditeur inconnu » : « Informations complémentaires » > « Exécuter quand même ».
- **Mac** : le `.dmg`, glisser Nido dans Applications ; première ouverture : clic droit > Ouvrir.
- **Linux** : l'`.AppImage` (se met à jour tout seul) ou le `.deb`.

## Mises à jour automatiques

À chaque ouverture (puis toutes les 6 heures si elle reste ouverte), l'appli lit
`https://github.com/Nido-LM/nido/releases/download/nido-maj/latest.json`. Si une version plus récente existe,
elle demande « Installer / Plus tard », télécharge le paquet, vérifie sa signature avec la clé publique de
`tauri.conf.json` (`plugins.updater.pubkey`), l'installe et redémarre. « Plus tard » : reproposée au prochain lancement.
Tout est côté Rust (`src-tauri/src/maj.rs`) : aucune page web n'a accès au module de mise à jour.

Publier une version :
1. monter la version dans `package.json`, `src-tauri/Cargo.toml` et `src-tauri/tauri.conf.json` ;
2. après fusion dans `main`, pousser le tag `nido-vX.Y.Z` : le workflow construit les installeurs signés,
   crée la release « Nido X.Y.Z », puis copie son `latest.json` dans la release fixe `nido-maj`.
   Un lancement manuel (« Run workflow ») publie une bêta, jamais proposée en mise à jour.

La clé privée de signature est dans les secrets du dépôt : `TAURI_SIGNING_PRIVATE_KEY` (contenu du fichier `.key`)
et `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Pour en créer une : `npx tauri signer generate -w ~/.tauri/nido.key`,
puis mettre le `.pub` dans `tauri.conf.json`. **Si la clé est perdue**, les appli mères déjà installées ne peuvent
plus se mettre à jour : il faut une nouvelle clé et réinstaller Nido à la main une fois.

La signature « éditeur » de Windows et de Mac (qui enlève les alertes) est une autre affaire : voir
`docs/taches/appli-mere.md`.

## Développer

```sh
cd apps/appli-mere
npm install
npm run dev        # lance l'appli
cd src-tauri && cargo test
```

L'adresse du portail est dans `accueil/index.html` et `src-tauri/src/lib.rs`.
Les installeurs sont construits par `.github/workflows/appli-mere.yml`, seulement
à la demande (onglet Actions > « Run workflow ») ou en poussant un tag
`nido-vX.Y.Z`, pour économiser les minutes GitHub Actions. Ils arrivent
dans Releases.

Android (en pause : onglet Actions > « Run workflow » > cocher Android) : pour que les mises à jour s'installent par-dessus l'ancienne
version, ajouter les secrets `ANDROID_KEYSTORE` (fichier .jks en base64) et
`ANDROID_KEYSTORE_PASSWORD` au dépôt. Sans eux, l'APK est signé avec une clé
jetable.

# Nido Loisirs

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md#nido-loisirs-les-balades-à-moto). Ici : le détail de Nido Loisirs. Tâches : [docs/taches/loisirs.md](../../docs/taches/loisirs.md).

Découvrir des activités et préparer des balades à moto. Adresse : `/loisirs/`. Nido Moto n'est pas une appli
à part : c'est l'onglet « Balade moto » de Nido Loisirs (architecture Nido Core).

## Ce que fait l'appli

| Onglet | Fonctions |
| --- | --- |
| 🏍️ Balade moto | **Boucle** (départ = arrivée, 30 à 400 km, direction au choix ou au hasard) ou **trajet** A → B avec étapes posées sur la carte. Profil BRouter « balade moto » (départementales et communales, villes contournées), étapes de boucle prises dans des villages calmes loin des zones denses, allers-retours en cul-de-sac retirés. 3 propositions classées par **note balade** (petites routes, virages, peu de ville), avec la part de petites routes, grandes routes et ville. Réglages : éviter autoroutes, péages, chemins non goudronnés, villes, style petites routes / équilibré / plus direct. Enregistrer, **rouler avec un GPS** (GPX, Google Maps, Waze). **Arrêts** : essence, restos, cafés, points de vue et cols à moins de 800 m de la route, à ajouter d'un clic (liste ou icône sur la carte), rangés dans l'ordre du trajet avec leur kilomètre ; alerte au-delà de 150 km sans station prévue ; bouton « Faire passer la route par les arrêts ». |
| ⭐ Mes balades | Mes balades et celles partagées avec moi. Renommer, notes, GPX, arrêts (ajouter, retirer, refaire passer la route), partage avec un groupe Nido (lecture seule), corbeille 30 jours, import d'un fichier GPX. |
| 🧭 Découvrir | Lieux de loisirs autour de la zone affichée (à visiter, nature, sport, baignade, culture, points de vue), lien « Y aller à moto » qui prépare le trajet. |

Lancer en local : `npm install`, `npm run dev` (http://localhost:5173/loisirs/), `npm test`, `npm run build`.

## Données et sécurité

- Table `loisirs_itineraires` (migration `supabase/migrations/20261221110000_loisirs_itineraires.sql`), **privée** :
  RLS propriétaire seul. Une balade n'est visible par d'autres que si on la partage :
  `core_partager('loisirs_itineraire', id, groupe)`, toujours en lecture seule. Être dans un groupe ne partage rien.
- Mise à la corbeille ou effacement : le partage est retiré automatiquement (déclencheur).
- Le propriétaire, l'identifiant et la date de création ne peuvent pas être modifiés (déclencheur).
- **Arrêts** (migration `20261223000000_loisirs_arrets_et_lieux.sql`) : colonne `arrets` de la balade (30 au plus : nom,
  catégorie, position), visible par ceux à qui la balade est partagée. Chaque arrêt est aussi rangé dans **`core_lieux`**,
  le carnet de lieux commun à toutes les applis Nido (privé, propriétaire seul, un lieu OpenStreetMap rangé une seule fois,
  2 000 lieux au plus) : Resto et Sorties s'en serviront. Tests : `supabase/tests/isolation_lieux.sql`.
  Tant que la migration n'est pas appliquée, l'appli marche sans arrêts (elle lit les balades sans la colonne).
- Tracé limité à 20 000 points (simplifié à 5 m près avant l'envoi), 60 points de passage, ~1,5 Mo par balade.
- Tests : `supabase/tests/isolation_loisirs.sql` (19 vérifications : isolation entre deux personnes, partage à un groupe,
  lecture seule, corbeille, effacement, suppression du compte). Lancement : `supabase/tests/lancer.sh`.
- La position de l'appareil n'est jamais enregistrée ni envoyée à Nido ; seuls les points utiles au calcul partent
  vers le service de routage (comme pour n'importe quel GPS en ligne).

## Services externes (tous gratuits, sans clé, sans compte)

| Service | Sert à | Licence | Coût / quotas | Limites et risques |
| --- | --- | --- | --- | --- |
| **BRouter** (brouter.de) | calcul des itinéraires avec notre profil « balade moto » (`src/lib/profilMoto.ts`, dérivé de `car-vario`), envoyé au serveur une fois par session (`POST /brouter/profile`, identifiant `custom_…` temporaire, renvoyé s'il est oublié) | logiciel MIT, données OpenStreetMap (ODbL) | gratuit, serveur d'un bénévole, pas de quota publié | aucune garantie de disponibilité ; usage raisonnable attendu (3 à 6 requêtes par clic, une par seconde). Parfois saturé (« operation killed by thread-priority-watchdog ») : l'appli réessaie, puis calcule **section par section** (entre deux points de passage) : les petites requêtes passent bien mieux (vérifié le 23/12/2026 : 6 boucles sur 6 sur les petites routes, contre 2 sur 6 avant). Une section qui ne passe toujours pas est calculée seule par OSRM (badge « secours sur X km »). Si le profil est refusé, retour à `car-vario` réglé au mieux. **Auto-hébergeable** si le serveur public ferme ou limite. |
| **OSRM** (router.project-osrm.org) | secours si BRouter ne répond pas | BSD-2, données ODbL | gratuit, serveur de démonstration | usage léger ; **refuse tout paramètre `exclude`** (vérifié le 21/12/2026) : l'itinéraire de secours peut passer par l'autoroute (badge « secours »). Sans dénivelé ni variantes. |
| **Fond de carte OpenStreetMap** (tile.openstreetmap.org) | carte | données ODbL, attribution obligatoire (affichée) | gratuit, sans SLA | interdit : téléchargement hors ligne, préchargement, usage massif. Peut bloquer sans préavis en cas d'abus. Pour un usage hors ligne, il faudra une autre source (ex. tuiles auto-hébergées). |
| **Nominatim** (nominatim.openstreetmap.org) | recherche d'adresse | ODbL | gratuit | 1 requête / seconde au plus, **pas d'autocomplétion** (recherche quand on valide), résultats gardés en mémoire. |
| **Overpass API** (overpass-api.de, secours : overpass.private.coffee) | villages-étapes des boucles (une requête par clic), lieux de loisirs, arrêts le long d'une balade | données ODbL | gratuit | ~10 000 requêtes / jour par adresse IP, saturé aux heures de pointe (message « réessaie dans une minute »). Pas d'avis ni de notes : OpenStreetMap n'en a pas. |
| **Leaflet** (npm) | affichage de la carte | BSD-2 | gratuit | — |

**Ce qui ne peut pas se faire gratuitement (ou pas bien)** : un vrai calcul « routes les plus sinueuses » comme
Kurviger ou Calimoto (algorithmes propriétaires et payants) ; ici on s'en approche en favorisant les petites routes
et en classant plusieurs propositions par sinuosité mesurée. Les avis et notes des lieux (Google, TripAdvisor) sont
payants ou interdits de réutilisation. La navigation guidée pas à pas en roulant n'est pas dans l'appli : on envoie la balade à une appli GPS.

## Rouler avec un GPS : ce que chaque option permet vraiment

| Option | Ce qui se passe | Fidélité au tracé |
| --- | --- | --- |
| **GPX (tracé exact)** | Fichier avec le tracé complet + un point de route tous les 5 km. Sur téléphone, partage direct vers l'appli quand le navigateur le permet, sinon téléchargement. | **Exacte** avec OsmAnd (gratuit, Android et iPhone, « suivre la trace » avec guidage vocal), Calimoto, Kurviger, Scenic, GPS Garmin / TomTom. |
| **Google Maps** | Liens « itinéraire » par parties d'environ 40 km : 3 points de guidage + une destination chacune (Google n'accepte que 3 étapes par lien sur téléphone), sans autoroute ni péage. On ouvre la partie suivante à la fin de chacune. | Proche : Google recalcule sa route entre les points, qui sont assez serrés (~10 km) pour le garder sur la balade. |
| **Waze** | Un lien par point, tous les ~12 km, en mode moto sans autoroute ni péage. | Approximative : Waze n'accepte **qu'une destination, ni étapes ni tracé** (doc officielle des liens Waze). Entre deux points, il choisit sa propre route. |

## Mise en ligne (faite le 21/12/2026)

1. Appliquer la migration `20261221110000_loisirs_itineraires` **après** `20261221000000_parley_profils_et_projets` et `20261221100000_homy_budget` (Homy)
   (elle reprend sa version de `core_proprietaire_ressource` et y ajoute les balades).
2. Créer le projet Vercel (Root Directory `apps/loisirs`) et ajouter la redirection `/loisirs/` dans `apps/portail/vercel.json`.
3. Ajouter l'appli dans `portail_apps` (id `loisirs`, adresse `/loisirs/`, catégorie Loisirs ou Sorties).

Déployée sur Vercel : projet `loisirs` (Root Directory `apps/loisirs`), servie par le portail sous `/loisirs/` (réécriture vers loisirs-mx-m6.vercel.app).

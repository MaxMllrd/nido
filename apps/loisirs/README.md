# Nido Loisirs

Découvrir des activités et préparer des balades à moto. Adresse : `/loisirs/`. Nido Moto n'est pas une appli
à part : c'est l'onglet « Balade moto » de Nido Loisirs (architecture Nido Core).

## Ce que fait l'appli

| Onglet | Fonctions |
| --- | --- |
| 🏍️ Balade moto | **Boucle** (départ = arrivée, 30 à 400 km, direction au choix ou au hasard) ou **trajet** A → B avec étapes posées sur la carte. 3 propositions classées de la plus sinueuse à la moins sinueuse (note « virages » de 1 à 5). Réglages : éviter autoroutes, péages, chemins non goudronnés, contourner les villes, style petites routes / équilibré / plus direct. Enregistrer, exporter en GPX, chercher les arrêts le long de la route (points de vue, cols, stations-service, cafés et restos). |
| ⭐ Mes balades | Mes balades et celles partagées avec moi. Renommer, notes, GPX, arrêts, partage avec un groupe Nido (lecture seule), corbeille 30 jours, import d'un fichier GPX. |
| 🧭 Découvrir | Lieux de loisirs autour de la zone affichée (à visiter, nature, sport, baignade, culture, points de vue), lien « Y aller à moto » qui prépare le trajet. |

Lancer en local : `npm install`, `npm run dev` (http://localhost:5173/loisirs/), `npm test`, `npm run build`.

## Données et sécurité

- Table `loisirs_itineraires` (migration `supabase/migrations/20261221110000_loisirs_itineraires.sql`), **privée** :
  RLS propriétaire seul. Une balade n'est visible par d'autres que si on la partage :
  `core_partager('loisirs_itineraire', id, groupe)`, toujours en lecture seule. Être dans un groupe ne partage rien.
- Mise à la corbeille ou effacement : le partage est retiré automatiquement (déclencheur).
- Le propriétaire, l'identifiant et la date de création ne peuvent pas être modifiés (déclencheur).
- Tracé limité à 20 000 points (simplifié à 5 m près avant l'envoi), 60 points de passage, ~1,5 Mo par balade.
- Tests : `supabase/tests/isolation_loisirs.sql` (19 vérifications : isolation entre deux personnes, partage à un groupe,
  lecture seule, corbeille, effacement, suppression du compte). Lancement : `supabase/tests/lancer.sh`.
- La position de l'appareil n'est jamais enregistrée ni envoyée à Nido ; seuls les points utiles au calcul partent
  vers le service de routage (comme pour n'importe quel GPS en ligne).

## Services externes (tous gratuits, sans clé, sans compte)

| Service | Sert à | Licence | Coût / quotas | Limites et risques |
| --- | --- | --- | --- | --- |
| **BRouter** (brouter.de) | calcul des itinéraires, profil `car-vario` réglable | logiciel MIT, données OpenStreetMap (ODbL) | gratuit, serveur d'un bénévole, pas de quota publié | aucune garantie de disponibilité ; usage raisonnable attendu (l'appli fait 3 à 6 requêtes par clic, une par seconde). Pas de profil moto officiel : on règle le profil voiture. Les voies rapides (trunk) ne peuvent pas être évitées par réglage. **Auto-hébergeable** (Java + fichiers de données gratuits) si le serveur public ferme ou limite. |
| **OSRM** (router.project-osrm.org) | secours si BRouter ne répond pas | BSD-2, données ODbL | gratuit, serveur de démonstration | réservé à un usage léger ; profil voiture sans dénivelé ni variantes (badge « secours » sur la proposition). |
| **Fond de carte OpenStreetMap** (tile.openstreetmap.org) | carte | données ODbL, attribution obligatoire (affichée) | gratuit, sans SLA | interdit : téléchargement hors ligne, préchargement, usage massif. Peut bloquer sans préavis en cas d'abus. Pour un usage hors ligne, il faudra une autre source (ex. tuiles auto-hébergées). |
| **Nominatim** (nominatim.openstreetmap.org) | recherche d'adresse | ODbL | gratuit | 1 requête / seconde au plus, **pas d'autocomplétion** (recherche quand on valide), résultats gardés en mémoire. |
| **Overpass API** (overpass-api.de) | lieux de loisirs, arrêts le long d'une balade | données ODbL | gratuit | ~10 000 requêtes / jour par adresse IP, saturé aux heures de pointe (message « réessaie dans une minute »). Pas d'avis ni de notes : OpenStreetMap n'en a pas. |
| **Leaflet** (npm) | affichage de la carte | BSD-2 | gratuit | — |

**Ce qui ne peut pas se faire gratuitement (ou pas bien)** : un vrai calcul « routes les plus sinueuses » comme
Kurviger ou Calimoto (algorithmes propriétaires et payants) ; ici on s'en approche en favorisant les petites routes
et en classant plusieurs propositions par sinuosité mesurée. Les avis et notes des lieux (Google, TripAdvisor) sont
payants ou interdits de réutilisation. La navigation guidée pas à pas en roulant n'est pas prévue : on exporte le
GPX vers l'appli GPS du téléphone (OsmAnd, gratuite et libre) ou le GPS moto.

## Après la fusion (fait par Max)

1. Appliquer la migration `20261221110000_loisirs_itineraires` **après** `20261221000000_parley_profils_et_projets` et `20261221100000_homy_budget` (Homy)
   (elle reprend sa version de `core_proprietaire_ressource` et y ajoute les balades).
2. Créer le projet Vercel (Root Directory `apps/loisirs`) et ajouter la redirection `/loisirs/` dans `apps/portail/vercel.json`.
3. Ajouter l'appli dans `portail_apps` (id `loisirs`, adresse `/loisirs/`, catégorie Loisirs ou Sorties).

Déployée sur Vercel : projet `loisirs` (Root Directory `apps/loisirs`), servie par le portail sous `/loisirs/` (réécriture vers loisirs-mx-m6.vercel.app).

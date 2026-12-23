# Nido Banque (version de test)

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : le module bancaire.

Ses opérations bancaires dans un coffre que personne d’autre ne peut ouvrir. Chacun a le sien, avec son compte Nido.
Module **séparé et temporaire** : il est fait pour être branché dans Homy plus tard, si Léa est d’accord. Homy n’est pas modifiée.

## Ce qu’il fait

- **Coffre** ouvert par une clé d’accès (Face ID, Touch ID, Windows Hello), avec un code de secours à noter.
- **Import** d’un fichier de la banque : CSV Caisse d’Épargne, texte LCL, OFX ou QIF. Réimporter n’ajoute pas de doublon.
- **Connexion aux banques** en lecture seule, par [Enable Banking](https://enablebanking.com). Un bouton « Actualiser » va chercher
  les nouvelles opérations : rien ne part vers la banque sans qu’on appuie.
- **Coffre commun** pour un compte joint : chacun l’ouvre avec sa propre clé d’accès, après une invitation par code. Import de
  fichiers seulement, sans connexion aux banques.
- **Opérations** par mois et par compte, totaux, recherche dans tout l’historique.
- **Verrouillage** après 5 minutes sans activité ou 2 minutes hors de l’appli.

En ligne : <https://nido-banque.vercel.app>. Suite prévue : [les tâches](../../docs/taches/banque.md).

## Qui peut lire quoi

| Où | Ce qui s’y trouve |
| --- | --- |
| L’appareil, coffre ouvert | Les opérations, en mémoire seulement |
| Supabase | Des blocs chiffrés, le nombre de blocs, le propriétaire, les noms des appareils |
| Le relais (`supabase/functions/banque-relais`) | Les opérations, en mémoire, le temps de les transmettre ; rien n’est gardé ni journalisé |
| Enable Banking et la banque | Qui tu es et tes opérations : c’est inévitable |
| Sauvegarde de nuit | La même chose que Supabase |

- Une clé au hasard (AES-256-GCM) chiffre un bloc par mois et par compte. La taille des blocs est arrondie à 4 Kio.
- Cette clé est elle-même chiffrée par le secret de la clé d’accès (extension WebAuthn PRF) ou par le code de secours (160 bits).
- Chaque bloc est lié à son propriétaire, son identifiant et sa révision : le serveur ne peut pas les échanger.
- Supabase exige la **double authentification** et ne montre à chacun que ses lignes, même à un administrateur.
- Les IBAN et longs numéros sont retirés avant le chiffrement. On peut aussi masquer les noms dans les virements.

**Limites.** Celui qui peut mettre en ligne une version piégée de l’appli pourrait voler la clé à l’ouverture : garder la double
authentification sur GitHub, Vercel et Supabase. Le serveur pourrait aussi effacer des blocs, ou en remettre d’anciens avec
leur ancienne révision. Sans clé d’accès **ni** code de secours, le coffre est perdu.

## Le coffre commun

Il a sa propre clé, tirée au hasard. Chaque membre la garde **dans son coffre personnel** : ouvrir le sien suffit pour ouvrir le commun.

1. Un membre crée une invitation. Son code (160 bits) enferme la clé du commun ; il est affiché une fois, sur son écran seulement.
2. Il le donne à l’autre personne, de vive voix ou sur papier. Le code sert une fois, pendant 24 heures.
3. L’autre le saisit. Une preuve tirée du code la fait entrer, et le code ouvre la clé, qui est rangée dans son coffre.

Supabase ne garde que l’empreinte de la preuve et la clé enfermée : ni le code, ni la clé. Il sait en revanche **qui partage un coffre
avec qui**. Quatre personnes au plus, toutes avec les mêmes droits. Quand la dernière part, tout est effacé.

**Limite.** Quelqu’un qui part garde ce qu’il a déjà lu, et la clé n’est pas changée : c’est le serveur qui lui refuse l’accès ensuite.
Pour repartir d’une clé neuve, créer un nouveau coffre commun et y réimporter les fichiers.

## Connexion aux banques

On s’identifie chez sa banque, jamais dans Nido. La banque donne une **autorisation** de lecture, 180 jours au plus. Elle est
chiffrée dans le coffre, avec les opérations. La clé Enable Banking est un secret Supabase. Il faut les **deux** pour lire un
compte : la base et les secrets de Supabase ne suffisent pas. Celui qui pourrait remplacer le relais par une version piégée,
lui, verrait passer les opérations. Le relais ne connaît que cinq
demandes, toutes en lecture : aucun paiement n’est possible.

Chaque personne fait **sa propre inscription**, car l’offre gratuite ne couvre que ses propres comptes :

1. Créer une application **Production** sur Enable Banking, avec l’adresse de retour `https://nido-banque.vercel.app/`.
2. L’activer en y reliant ses comptes (« Activate by linking accounts »).
3. Ranger l’identifiant et le contenu du fichier `.pem` dans les secrets des Edge Functions de Supabase, sous les deux noms
   que l’onglet « Banques » affiche. **Jamais dans le dépôt.**

La plupart des banques ne donnent l’historique complet que pendant la première heure : l’appli le lit dès la connexion.

## Pourquoi une adresse à part

Toutes les applis servies sous l’adresse de Nido partagent le même espace dans le navigateur : une faille dans l’une pourrait
atteindre l’autre. Ici, pas de réécriture dans le portail, pas de kit commun, une session séparée, et une politique
([`vercel.json`](vercel.json)) qui n’autorise que ses propres scripts et Supabase.

## Lancer

```bash
npm install
npm run dev     # http://localhost:5173/
npm test        # chiffrement, lecture des fichiers, doublons, coffre commun
```

La base a ses tests dans `supabase/tests/isolation_banque.sql` et `isolation_banque_commun.sql`.

## Le brancher dans une autre appli

Le module tient dans `src/Banque.tsx`, `src/coeur`, `src/ecrans` (sauf `Connexion.tsx`), `src/lib/serveur.ts` et `src/banque.css`.
`App.tsx` n’est que l’habillage de la version séparée.

```tsx
<Banque magasin={magasinSupabase(supabase, utilisateur)} utilisateur={utilisateur} relais={relaisSupabase(supabase)} />
```

À savoir avant de le faire :

1. **Homy est l’appli de Léa** : définir le périmètre avec elle et attendre son accord.
2. La session doit avoir passé la double authentification, sinon Supabase ne renvoie rien.
3. Une clé d’accès ne marche qu’à l’adresse où elle a été créée. À la nouvelle adresse, chacun ouvre une fois avec son code de
   secours, puis ajoute son appareil dans les réglages. L’historique suit, rien n’est à réimporter.
4. Le relais n’accepte que l’adresse de Nido Banque (`APPLI` dans `logique.ts`), à changer aussi chez Enable Banking.
   `App.tsx` montre comment lire le retour de la banque.
5. On perd l’isolation décrite plus haut : la politique de sécurité de l’appli d’accueil est à durcir avant.

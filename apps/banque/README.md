# Nido Banque (version de test)

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : le module bancaire.

Ses opérations bancaires dans un coffre que personne d’autre ne peut ouvrir. Chacun a le sien, avec son compte Nido.
Module **séparé et temporaire** : il est fait pour être branché dans Homy plus tard, si Léa est d’accord. Homy n’est pas modifiée.

## Ce qu’il fait

- **Coffre** ouvert par une clé d’accès (Face ID, Touch ID, Windows Hello), avec un code de secours à noter.
- **Import** d’un fichier de la banque : CSV Caisse d’Épargne, texte LCL, OFX ou QIF. Réimporter n’ajoute pas de doublon.
- **Opérations** par mois et par compte, totaux, recherche dans tout l’historique.
- **Verrouillage** après 5 minutes sans activité ou 2 minutes hors de l’appli.

Il n’y a **aucune connexion à une banque** pour l’instant : elle viendra ensuite (voir [les tâches](../../docs/taches/banque.md)).

## Qui peut lire quoi

| Où | Ce qui s’y trouve |
| --- | --- |
| L’appareil, coffre ouvert | Les opérations, en mémoire seulement |
| Supabase | Des blocs chiffrés, le nombre de blocs, le propriétaire, les noms des appareils |
| Sauvegarde de nuit | La même chose que Supabase |

- Une clé au hasard (AES-256-GCM) chiffre un bloc par mois et par compte. La taille des blocs est arrondie à 4 Kio.
- Cette clé est elle-même chiffrée par le secret de la clé d’accès (extension WebAuthn PRF) ou par le code de secours (160 bits).
- Chaque bloc est lié à son propriétaire, son identifiant et sa révision : le serveur ne peut pas les échanger.
- Supabase exige la **double authentification** et ne montre à chacun que ses lignes, même à un administrateur.
- Les IBAN et longs numéros sont retirés avant le chiffrement. On peut aussi masquer les noms dans les virements.

**Limites.** Celui qui peut mettre en ligne une version piégée de l’appli pourrait voler la clé à l’ouverture : garder la double
authentification sur GitHub, Vercel et Supabase. Le serveur pourrait aussi effacer des blocs, ou en remettre d’anciens avec
leur ancienne révision. Sans clé d’accès **ni** code de secours, le coffre est perdu.

## Pourquoi une adresse à part

Toutes les applis servies sous l’adresse de Nido partagent le même espace dans le navigateur : une faille dans l’une pourrait
atteindre l’autre. Ici, pas de réécriture dans le portail, pas de kit commun, une session séparée, et une politique
([`vercel.json`](vercel.json)) qui n’autorise que ses propres scripts et Supabase.

## Lancer

```bash
npm install
npm run dev     # http://localhost:5173/
npm test        # chiffrement, lecture des fichiers, doublons
```

La base a ses tests dans `supabase/tests/isolation_banque.sql`.

## Le brancher dans une autre appli

Le module tient dans `src/Banque.tsx`, `src/coeur`, `src/ecrans` (sauf `Connexion.tsx`), `src/lib/serveur.ts` et `src/banque.css`.
`App.tsx` n’est que l’habillage de la version séparée.

```tsx
<Banque magasin={magasinSupabase(supabase, utilisateur)} utilisateur={utilisateur} />
```

À savoir avant de le faire :

1. **Homy est l’appli de Léa** : définir le périmètre avec elle et attendre son accord.
2. La session doit avoir passé la double authentification, sinon Supabase ne renvoie rien.
3. Une clé d’accès ne marche qu’à l’adresse où elle a été créée. À la nouvelle adresse, chacun ouvre une fois avec son code de
   secours, puis ajoute son appareil dans les réglages. L’historique suit, rien n’est à réimporter.
4. On perd l’isolation décrite plus haut : la politique de sécurité de l’appli d’accueil est à durcir avant.

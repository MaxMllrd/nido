# Nido IA

> 🏠 Vue d’ensemble de Nido, toutes les applis et toutes les tâches : [README principal](../../README.md). Ici : discuter avec des agents qui se relaient.

On discute, un agent répond. S’il n’a plus de quota, le suivant reprend la même conversation.

## Comment ça marche

```
Téléphone ou PC ── session Nido ──> /ia/api/parler (fonction Vercel)
                                       │  garde la question et la réponse dans Supabase
                                       ▼
                         Machine jetable de la personne (Vercel Sandbox) : OpenCode, sans outil
                                       │  pare-feu : deux sorties seulement
                         ┌─────────────┴──────────────┐
                         ▼                            ▼
              ia-relais (ajoute la clé)          opencode.ai
              Gemini, Mistral, Claude            modèles offerts, sans clé
```

- **La base garde la conversation, pas OpenCode.** À chaque question, l’agent la reçoit en entier (les 200 000 derniers
  caractères). Le relais ne perd donc rien, et la machine peut disparaître à tout moment.
- **Le relais** (`serveur/relais.js`) : au premier refus d’OpenCode (quota, clé, panne, 40 s sans un mot), on passe au modèle
  suivant de l’agent, puis à l’agent suivant. Les agents et leurs modèles sont dans `commun/agents.js`.
- **La machine** (`serveur/machine.js`) s’allume à la première question et s’éteint seule après quelques minutes.
- **La réponse va au bout** même si le téléphone se verrouille : la page la relit au retour.

## Ce que ça expose

| Où | Ce qui est ouvert | Ce qu’on y trouverait |
| --- | --- | --- |
| La maison et la tour | Rien. Elles ne servent pas | — |
| `/ia/api/parler` | Public, mais refuse sans session Nido valide. 200 questions par jour et par personne | — |
| La machine d’OpenCode | Une adresse publique au hasard, derrière un mot de passe de 256 bits, quelques minutes à la fois | Aucune clé ni session : le pare-feu les ajoute dehors. Les questions en cours, effacées après chaque réponse |
| Supabase | Comme le reste de Nido : chacun ne lit que ses lignes | Les conversations, que l’administrateur de la base peut techniquement lire |
| L’agent qui répond | Il reçoit la conversation, selon ses propres conditions | — |

OpenCode n’a aucun outil : ni terminal, ni fichiers, ni Internet. Une réponse s’affiche sans HTML ni image, donc sans rien charger.
Les modèles offerts retenus annoncent ne rien garder et ne pas s’entraîner sur les messages
([liste d’OpenCode](https://opencode.ai/docs/zen)) ; ils changent souvent.

## Limites gratuites (Vercel, offre Hobby)

Par mois : 5 h de processeur, 420 Go·h de mémoire, 5 000 allumages ([détail](https://vercel.com/docs/sandbox/pricing)). Mesuré en
local avec OpenCode 1.19.6 : environ 6 s de processeur au premier message, moins d’une demi-seconde ensuite, 470 Mo de mémoire.
Soit de l’ordre de 200 h de discussion ou 3 000 réveils. Au-delà, l’appli s’arrête jusqu’au mois suivant ; rien n’est facturé.

## Développer

```bash
npm install
npm test        # relais, refus, arrêt, pare-feu, avec un faux OpenCode
npm run dev     # l'écran seul ; la fonction /ia/api/parler demande « vercel dev » et un projet relié
```

La partie serveur est en JavaScript vérifié par TypeScript (`checkJs`) : Vercel la prend telle quelle, sans étape de compilation.

## Mettre en ligne

Après la fusion :

1. Vercel : nouveau projet, Root Directory `apps/ia`, « Vercel Authentication » désactivée. Aucune variable à saisir.
2. Appliquer la migration `20261224000000_ia_conversations`.
3. `apps/portail/vercel.json` : redirection `/ia` et réécriture `/ia/:path*` vers l’adresse **réelle** du projet. À ne pas écrire
   avant de la connaître : une adresse prise par quelqu’un d’autre serait servie sous le nom de Nido, avec la session de chacun.
4. Essayer, puis activer « Nido IA » dans Admin › Applis.

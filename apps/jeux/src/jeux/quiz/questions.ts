/**
 * Une question par ligne : « question | réponse | réponse | réponse | réponse ».
 * « … » est remplacé par le prénom de la personne dont on parle (« de … » devient « d’Anna » tout seul).
 * Pour rester naturel : une vraie phrase interrogative, des réponses qui y répondent mot pour mot, et rien qui
 * suppose un homme ou une femme (ni « il / elle », ni « (e) »). Le numéro d'un thème sert à ranger
 * ses scores : pour ajouter un thème, garder le rang de « Grand mélange » et de « Nos questions ».
 */
export type Question = { q: string; r: string[] }
const TEXTES: Record<string, string> = {
  'Tout doux': `
Quel est le petit-déjeuner idéal de … ? | Sucré | Salé | Juste une boisson chaude | Rien du tout
Comment est-ce que … préfère passer un dimanche ? | Sous la couette | En balade | Avec des amis | À bricoler ou à créer
Quelle est la saison préférée de … ? | Le printemps | L’été | L’automne | L’hiver
Quel genre de film est-ce que … choisit pour la soirée ? | Une comédie | Une histoire d’amour | Un film d’horreur | Un film d’action
Quel superpouvoir choisirait … ? | Voler | Devenir invisible | Remonter le temps | Lire dans les pensées
À quel animal est-ce que … ressemble le plus ? | À un chat | À un chien | À un ours | À un oiseau
Que fait … pour se détendre ? | Écouter de la musique | Jouer | Regarder une série | Faire la sieste
Quel est le moment de la journée préféré de … ? | Le matin tôt | Le midi | La fin d’après-midi | La nuit
Que fait … dans une soirée karaoké ? | Chanter en premier | Chanter à deux | Filmer les autres | S’enfuir
Quelle couleur va le mieux au caractère de … ? | Le rouge | Le bleu | Le jaune | Le vert
Quel temps met … de bonne humeur ? | Un grand soleil | Une pluie fine | De la neige | Un bel orage
Quelle musique est-ce que … met le plus souvent ? | De la pop | Du rap | Du rock | Un peu de tout
Que préfère … le vendredi soir ? | Sortir | Rester au calme | Inviter du monde | Se coucher tôt
Quel cadeau ferait le plus plaisir à … ? | Quelque chose d’utile | Une surprise faite main | Un moment à partager | Un objet repéré depuis longtemps
Quel bruit est-ce que … trouve le plus apaisant ? | La pluie | Les vagues | Un feu de cheminée | Le silence
Que fait … en premier en se levant ? | Regarder son téléphone | Boire quelque chose | Se doucher | Se rendormir
Quelle fête est-ce que … préfère dans l’année ? | Noël | Son anniversaire | Le Nouvel An | Halloween
Que choisirait … pour une soirée jeux ? | Un jeu de cartes | Un jeu de société | Un jeu vidéo | Un jeu d’ambiance
Quelle odeur est-ce que … adore ? | Le pain chaud | Le café | L’herbe coupée | Le linge propre
Quel compagnon est-ce que … aimerait avoir à la maison ? | Un chat | Un chien | Un animal original | Aucun, merci
Quel endroit de la maison est-ce que … préfère ? | Le canapé | Le lit | La cuisine | L’extérieur
Où est-ce que … se sent le mieux ? | À la mer | À la montagne | En forêt | En ville
Que lit … le plus volontiers ? | Des romans | Des BD ou des mangas | Des articles | Surtout des messages
Quel sport est-ce que … préfère regarder ? | Le football | Le tennis | Les sports mécaniques | Aucun
Que fait … d’une heure de libre inattendue ? | Faire une sieste | Ranger | Sortir | Ne rien faire, et c’est parfait
Quelle qualité décrit le mieux … ? | La douceur | L’humour | La curiosité | Le courage
Quelle tenue est-ce que … préfère ? | Un pyjama | Un jean et des baskets | Une tenue chic | Une tenue de sport
Quel petit plaisir est-ce que … s’offre le plus souvent ? | Une gourmandise | Un vêtement | Un jeu ou un film | Une grasse matinée
Quelle est la place préférée de … au cinéma ? | Tout au fond | Au milieu | Devant | Au bord de l’allée
Comment est-ce que … préfère se déplacer ? | À pied | En voiture | À moto ou à vélo | En train
Que préfère … dans un parc d’attractions ? | Les sensations fortes | Les manèges tranquilles | Les spectacles | Les stands de nourriture
Quel message est-ce que … préfère recevoir ? | Un mot tendre | Une blague | Une photo | Une bonne nouvelle`,
  'La vie à deux': `
De quoi est-ce que … a besoin les jours de mauvaise humeur ? | D’un câlin | D’un peu d’espace | De quelque chose à manger | D’une bonne blague
Quelle tâche ménagère est-ce que … déteste le plus ? | La vaisselle | L’aspirateur | Le linge | Les poubelles
Quelle preuve d’amour touche le plus … ? | Des mots doux | Du temps à deux | Un petit cadeau | Un coup de main
Que fait … pendant un film ? | S’endormir | Tout commenter | Regarder son téléphone | Suivre chaque minute
Quel rôle est-ce que … préfère en voiture ? | Conduire | Lire la carte | Choisir la musique | Dormir
Qu’est-ce que … a remarqué en premier chez l’autre ? | Le sourire | Les yeux | L’humour | La voix
Que fait … après une dispute ? | Revenir très vite | Bouder un peu | Vouloir en parler tout de suite | Faire une blague
Quel est le rendez-vous parfait pour … ? | Un restaurant | Un pique-nique | Une soirée à la maison | Une activité un peu folle
Comment se passe une nuit à côté de … ? | Adieu la couette | Des pieds glacés | Un vrai radiateur | Un calme parfait
Que fait … au supermarché ? | Suivre la liste | Remplir le chariot de gourmandises | Comparer les prix | Chercher la sortie
Que préfère … pour son anniversaire ? | Une surprise | Un dîner à deux | Une grande fête | Que personne n’en parle
Quelle qualité est-ce que … admire le plus dans votre couple ? | La complicité | L’humour | La patience | Le grain de folie
Comment est … au réveil ? | En pleine forme | Sans un mot avant le café | D’humeur câline | Déjà en retard
Quel petit nom est-ce que … préfère entendre ? | Mon cœur | Mon amour | Un surnom rigolo | Son prénom, tout simplement
Où est-ce que … vous imagine dans dix ans ? | À la campagne | En ville | À l’étranger | Exactement au même endroit
Qui a toujours raison, d’après … ? | Soi-même, évidemment | L’autre, à contrecœur | Personne | Ça dépend du sujet
Que fait … quand l’autre est malade ? | Tout prendre en main | Préparer une soupe | Garder ses distances | Tomber malade aussi
Qu’est-ce qui agace le plus … à la maison ? | Le désordre | Le bruit | Les lumières allumées | Les placards ouverts
Comment est-ce que … annonce une mauvaise nouvelle ? | Tout de suite, sans détour | Après un long suspense | Par message | En espérant que ça passe
Que fait … des restes du repas ? | Les manger le lendemain | Les congeler | Les oublier au frigo | Quels restes ?
Quel message est-ce que … envoie le plus souvent à l’autre ? | « Tu rentres quand ? » | « Je t’aime » | « On mange quoi ? » | Une vidéo rigolote
Comment est-ce que … prépare une valise pour deux jours ? | En cinq minutes | Avec une liste | En prenant trop de choses | En oubliant l’essentiel
Qui choisit la série du soir, d’après … ? | Toujours la même personne | Chacun son tour | On cherche encore | Le hasard
Que ferait … avec une soirée sans l’autre ? | Voir des amis | Regarder sa série en cachette | Commander à manger | Attendre son retour
Comment est-ce que … réagit quand l’autre conduit ? | Avec confiance | En donnant des conseils | En freinant dans le vide | En s’endormant
Quel compliment touche le plus … ? | Sur son physique | Sur son intelligence | Sur son humour | Sur sa gentillesse
Quelle température est-ce que … veut dans la chambre ? | Bien fraîche | Juste tiède | Très chaude | Fenêtre ouverte, même en hiver
Que fait … quand l’autre raconte la même histoire ? | L’écouter quand même | Finir l’histoire à sa place | Rire au même endroit | Changer de sujet
Quel défaut est-ce que … reconnaît volontiers ? | L’impatience | L’étourderie | L’entêtement | Aucun, voyons
Quel souvenir est-ce que … garde de votre premier rendez-vous ? | Le lieu | La conversation | Les regards | Le trac
Quelle corvée est-ce que … ferait pour faire plaisir ? | Cuisiner | Repasser | Faire les courses | Sortir les poubelles sous la pluie
Que fait … au lit avant d’éteindre la lumière ? | Discuter | Regarder une série | Rester sur son téléphone | Dormir déjà`,
  'Fous rires': `
Quel rôle aurait … dans un film d’horreur ? | La première victime | L’unique survivant | Le grand méchant | Aucun, la télé est déjà éteinte
Que fait … face à une araignée ? | Hurler | La mettre dehors | L’écraser | Lui donner un nom
Quelle est la bêtise la plus probable de … ? | Oublier ses clés | Se tromper de train | Brûler le repas | Écrire au mauvais contact
Quel meuble serait … ? | Un canapé moelleux | Une étagère bien rangée | Un tiroir à bazar | Une lampe design
Que ferait … sur une île déserte ? | Diriger le camp | Pêcher | Bronzer | Paniquer
Quelle est l’excuse préférée de … ? | « J’arrive dans cinq minutes » | « Je n’avais plus de batterie » | « Ce n’est pas moi » | « J’allais le faire »
Quel est le talent caché de … ? | Imiter les gens | Dormir n’importe où | Retenir des détails inutiles | Danser, mais mal
Combien de temps est-ce que … survivrait aux zombies ? | Une heure | Une semaine | Un an | Assez pour régner sur eux
Quel est le pire défaut de … au jeu ? | Détester perdre | Tricher un peu | Ne pas lire les règles | Abandonner vite
Dans quel état est le téléphone de … ? | Toujours presque vide | Toujours chargé | Toujours introuvable | Plein de photos ratées
Que fait … devant un miroir ? | Se recoiffer | Faire des grimaces | Danser | Passer sans regarder
Dans quelle pose serait la statue de … ? | En train de manger | En train de dormir | En train de râler | En train de rire
Que fait … quand le GPS tombe en panne ? | Demander son chemin | Jurer que c’est par là | S’arrêter pour manger | Accuser l’autre
Quel serait le titre du livre sur la vie de … ? | « Encore cinq minutes » | « J’avais un plan » | « Ce n’était pas prévu » | « Où sont mes clés ? »
Quel méchant serait … ? | Un génie incompris | Un méchant trop gentil | Un maître du chaos | Un méchant en retard
Pour quel délit est-ce qu’on arrêterait … ? | Un excès de vitesse | Un vol de nourriture | Un rire trop bruyant | Une sieste interdite
Que fait … en entendant sa chanson préférée ? | Chanter faux, mais fort | Danser sur place | Monter le son | Raconter un souvenir
Si … était un réveil, quel bruit ferait-il ? | Un coq enroué | Une fanfare | Un doux murmure | Rien, il serait en panne
Quelle émission de télé est-ce que … gagnerait ? | Un concours de cuisine | Une aventure sur une île | Un jeu de culture générale | Un concours de sieste
Comment danse … ? | Comme une star | Comme un robot | Seulement avec les bras | Près du buffet
Quel objet est-ce que … perd le plus souvent ? | Ses clés | Son téléphone | Une chaussette | Le fil de la conversation
Que ferait … avec une machine à remonter le temps ? | Rencontrer une célébrité | Corriger une gaffe | Revoir les dinosaures | Refaire une sieste
Que crierait … en sautant en parachute ? | « Je regrette ! » | « Encore ! » | « Maman ! » | Rien, silence total
Quel métier est-ce que … ne devrait jamais faire ? | Pilote de ligne | Chirurgien | Dompteur de lions | Arbitre
Que trouve-t-on au fond du sac de … ? | De vieux tickets | De quoi survivre trois jours | Des miettes | Un objet mystère
Que fait … quand personne ne regarde ? | Parler à voix haute | Danser | Manger en cachette | Inventer des chansons
Comment est-ce que … monte un meuble en kit ? | En suivant la notice | Sans la notice | Avec trois vis en trop | En appelant à l’aide
Quel serait le cri de guerre de … ? | « À table ! » | « On verra bien ! » | « C’est parti ! » | « Cinq minutes ! »
Quel record est-ce que … pourrait battre ? | La plus longue sieste | Le plus de pâtes mangées | La plus longue douche | Le plus d’onglets ouverts
Comment réagit … à une blague nulle ? | Avec un fou rire | En levant les yeux au ciel | Avec une blague pire | En faisant semblant de comprendre
Que ferait … en découvrant un fantôme chez vous ? | Lui parler | Déménager | Lui demander un loyer | Accuser l’autre
Quel légume serait … ? | Un piment | Une pomme de terre | Un artichaut | Une courgette discrète`,
  'À table !': `
Quelle pizza commande … ? | La plus simple | Celle avec le plus de fromage | Celle avec de la viande | La plus bizarre
À quel dessert est-ce que … ne résiste jamais ? | Au chocolat | À la glace | À une tarte aux fruits | Au gâteau de la famille
Quelle est la boisson de soirée de … ? | De l’eau | Un soda ou un jus | Une bière ou du vin | Un cocktail
Quel plat est-ce que … pourrait manger toute sa vie ? | Des pâtes | Du fromage | Des frites | Des sushis
Que grignote … devant un film ? | Du popcorn | Des chips | Des bonbons | Rien du tout
Quelle cuisine du monde est-ce que … préfère ? | L’italienne | L’asiatique | L’orientale | La française
Comment se débrouille … en cuisine ? | Comme un grand chef | Grâce aux pâtes au beurre | En improvisant | En commandant
Que fait … d’un plat raté ? | Le manger quand même | Le jeter et commander | En rire | Accuser la recette
À quel point est-ce que … aime manger épicé ? | Pas du tout | Un tout petit peu | Beaucoup | Jusqu’aux larmes
Que choisit … au restaurant ? | Toujours le même plat | Le plat du jour | Le plus copieux | Le même plat que l’autre
Que fait … avec l’assiette de l’autre ? | Piquer une frite | Demander avant de goûter | Échanger les assiettes | Ne jamais y toucher
Quel aliment est-ce que … refuse de manger ? | Les fruits de mer | Les abats | Certains légumes | Aucun, tout est bon
Comment est-ce que … aime ses œufs ? | Au plat | Brouillés | À la coque | Pas du tout
Quel fromage est-ce que … préfère ? | Un fromage doux | Un fromage qui sent fort | Du fromage fondu | Aucun
Quel est le repas préféré de … ? | Le petit-déjeuner | Le déjeuner | Le goûter | Le dîner
Quelle glace choisit … ? | Au chocolat | À la vanille | Aux fruits | Le parfum le plus étrange
Que prépare … pour épater ses invités ? | Un plat mijoté | Un beau dessert | Un apéritif parfait | Une réservation au restaurant
Que met … en premier dans son assiette ? | La viande ou le poisson | Les légumes | Les féculents | La sauce
Quel café boit … ? | Un café noir | Un café au lait | Un café très sucré | Jamais de café
Que ferait … avec un buffet à volonté ? | Tout goûter | Attaquer les desserts | Rester raisonnable | Regretter ensuite
Quel est le péché mignon de … ? | Le chocolat | Le fromage | Les chips | Les viennoiseries
Que mange … en rentrant très tard ? | Des pâtes | Des tartines | Un reste froid | Rien du tout
Quelle sauce est-ce que … met partout ? | Du ketchup | De la mayonnaise | Une sauce piquante | Aucune sauce
Que fait … quand le frigo est vide ? | Inventer une recette | Commander | Aller faire les courses | Rouvrir le frigo, au cas où
Quel goûter d’enfance est-ce que … mangerait encore ? | Une tartine au chocolat | Des crêpes | Des biscuits | Une compote
Quelle partie du repas est-ce que … préfère ? | L’apéritif | L’entrée | Le plat | Le dessert
Quel burger commande … ? | Le classique | Le double | Le végétarien | Celui sans crudités
Que fait … pendant que l’autre cuisine ? | Aider | Goûter à tout | Mettre la table | Disparaître
À quelle vitesse mange … ? | À toute vitesse | À un rythme normal | Très lentement | Ça dépend s’il y a des frites
Que préfère … à l’apéritif ? | Les olives | La charcuterie | Les chips | Les légumes à croquer
Quelle crêpe préfère … ? | Au sucre | Au chocolat | À la confiture | Salée
Quel plat est-ce que … rêve de savoir faire ? | Des sushis | De bons macarons | Un grand plat de famille | Une vraie pizza`,
  'Voyages et aventures': `
Où est-ce que … rêve de passer ses vacances ? | À la plage | À la montagne | Dans une grande ville | Sur les routes
Quel objet est-ce que … emporte toujours en voyage ? | Un bon livre | De quoi manger | Son oreiller | Trois chargeurs
Comment est-ce que … prépare un voyage ? | En planifiant tout | En prévoyant les grandes lignes | En improvisant sur place | En laissant faire l’autre
Quel logement est-ce que … choisit en vacances ? | Un hôtel confortable | Une maison à louer | Une tente | Une cabane dans les arbres
Que fait … dans l’avion ? | Dormir | Regarder des films | Coller son nez au hublot | Serrer les accoudoirs
Quelle destination attire le plus … ? | Le Japon | L’Islande | L’Italie | Les États-Unis
Que rapporte … de voyage ? | Un aimant | Des spécialités à manger | Des centaines de photos | Du linge sale
Que fait … en arrivant à l’hôtel ? | Tester le lit | Ouvrir tous les placards | Ressortir aussitôt | Demander le wifi
Quelle aventure est-ce que … accepterait demain ? | Un saut en parachute | Une plongée | Une nuit dans le désert | Une randonnée tranquille
Que fait … à la plage ? | Nager | Bronzer | Construire un château | Se plaindre du sable
Quand arrive … à la gare ? | Une heure en avance | Juste à l’heure | En courant | Après le départ du train
Que ferait … en se perdant à l’étranger ? | Explorer | Demander de l’aide | Ouvrir une carte | S’asseoir à une terrasse
Quelle langue est-ce que … aimerait parler ? | L’espagnol | L’italien | Le japonais | La langue des signes
Quel moyen de transport est-ce que … choisirait pour un tour du monde ? | Un voilier | Un van | Une moto | Le train
Qu’est-ce que … préfère visiter ? | Les musées | Les marchés | Les grands espaces | Les restaurants
Que redoute … en voyage ? | Perdre ses papiers | Tomber malade | Mal manger | Devoir rentrer
Que choisit … pour un week-end à deux ? | Un spa | Une capitale | Une cabane isolée | La maison, sans réveil
Quel paysage laisse … sans voix ? | Un coucher de soleil en mer | Un sommet enneigé | Une aurore boréale | Une ville la nuit
Que ferait … dans l’espace ? | Admirer la Terre | Faire des pirouettes | Demander à rentrer | Prendre des photos
Comment est-ce que … supporte un long trajet en voiture ? | En chantant | En dormant | En mangeant | En demandant si on arrive bientôt
À quoi ressemble le bagage de … ? | À un petit sac à dos | À une valise bien rangée | À une valise qui ferme mal | À un déménagement
Quelle époque est-ce que … aimerait visiter ? | L’Antiquité | Le Moyen Âge | Les années folles | Le futur
Que fait … quand il pleut en vacances ? | Sortir quand même | Jouer aux cartes | Visiter un musée | Râler
Avec qui est-ce que … partirait à l’aventure ? | En couple | Avec des amis | En famille | En solitaire
Quel animal est-ce que … rêve de voir en liberté ? | Une baleine | Un éléphant | Un renard | Un panda
Que photographie … en voyage ? | Les paysages | Les plats | Les gens | Rien, tout est dans la tête
Que fait … au bord d’une piscine ? | Plonger direct | Entrer très lentement | Rester sur le transat | Pousser l’autre dedans
Quelle activité est-ce que … choisirait à la montagne ? | Le ski | La randonnée | La luge | Le chocolat chaud
Combien de temps est-ce que … pourrait voyager sans rentrer ? | Une semaine | Un mois | Un an | Toute la vie
Que ferait … avec un billet pour n’importe où ? | Partir ce soir | Choisir pendant des mois | Aller voir un proche | Le garder pour plus tard
Quel souvenir de vacances est-ce que … préfère ? | Un repas | Un paysage | Une rencontre | Un fou rire
Que préfère … dans un camping ? | Les soirées dehors | Les étoiles | L’ambiance | Le départ`,
  'Rêves et projets': `
Que ferait … en premier après avoir gagné au loto ? | Partir en voyage | Acheter une maison | Tout placer | Gâter ses proches
Quelle maison fait rêver … ? | Une vieille maison en pierre | Une villa moderne | Un appartement en ville | Une cabane au bord de l’eau
Quel métier est-ce que … aurait aimé faire ? | Un métier artistique | Un métier de la nature | Un métier de la santé | Exactement le même
Qu’est-ce que … aimerait apprendre cette année ? | Un instrument | Une langue | Un sport | Une recette de chef
Que ferait … d’une année sans travailler ? | Voyager | Créer quelque chose | Se reposer | S’ennuyer au bout d’un mois
Quel projet est-ce que … aimerait lancer à deux ? | Des travaux à la maison | Un grand voyage | Une petite entreprise | Adopter un animal
Qu’est-ce qui compte le plus pour … dans la vie ? | L’amour | La liberté | La sécurité | L’aventure
Quel talent est-ce que … voudrait avoir du jour au lendemain ? | La musique | Le dessin | La cuisine | Le sport
Quelle voiture ou moto fait rêver … ? | Un modèle ancien | Un modèle sportif | Un modèle électrique | Celui qui démarre tous les matins
Où est-ce que … aimerait vivre plus tard ? | Au bord de la mer | À la montagne | À la campagne | En plein centre-ville
Quelle pièce est-ce que … ajouterait à la maison ? | Une salle de cinéma | Un atelier | Une salle de sport | Une immense cuisine
Comment est-ce que … imagine une retraite idéale ? | En voyage | Dans un jardin | Avec beaucoup de monde | Avec mille projets
Quel serait le plus beau compliment pour … ? | « Tu m’inspires » | « Tu me fais rire » | « Je te fais confiance » | « Tu as réussi »
Quel souvenir est-ce que … aimerait laisser ? | Celui de son humour | Celui de son grand cœur | Celui de son talent | Celui de ses idées
Quelle peur est-ce que … aimerait vaincre ? | Le vide | Parler en public | L’échec | Les petites bêtes
Qu’est-ce que … ferait avec une heure de plus par jour ? | Dormir | Lire ou jouer | Faire du sport | Travailler sur ses projets
Quelle cause touche le plus … ? | La nature | Les animaux | Les enfants | La santé
Quelle décision est-ce que … prend sans hésiter ? | Partir en voyage | Changer de travail | S’offrir un coup de cœur | Aucune, tout se réfléchit
Quel rêve d’enfant est-ce que … a gardé ? | Voler | Vivre avec des animaux | Devenir célèbre | Faire le tour du monde
Qu’est-ce que … installerait dans un grand jardin ? | Un potager | Un coin barbecue | Une piscine | Un hamac
Quel mot résume le mieux l’année à venir pour … ? | Changement | Douceur | Aventure | Réussite
Comment est-ce que … préfère avancer dans un projet ? | Avec un plan précis | Au feeling | Au dernier moment | En équipe
Quelle fête est-ce que … organiserait pour un mariage ? | Une petite cérémonie intime | Une énorme fête | Un mariage au bout du monde | Pas de mariage, une belle soirée
Que ferait … en devenant célèbre ? | En profiter | Se cacher | Défendre une cause | Rester exactement pareil
Quelle habitude est-ce que … aimerait perdre ? | Remettre au lendemain | Grignoter | Regarder son téléphone | S’inquiéter pour rien
Qu’est-ce que … souhaite le plus à votre couple ? | Des voyages | De la sérénité | Des fous rires | Un nouveau toit
Quel livre est-ce que … aimerait écrire ? | Un roman d’aventures | Une histoire d’amour | Un livre de cuisine | Une autobiographie drôle
De quoi est-ce que … tire le plus de fierté ? | De sa famille | De son travail | De son parcours | De ce qui est fait de ses mains
Quel conseil est-ce que … donnerait à un enfant ? | « Amuse-toi » | « Crois en toi » | « Reste curieux » | « Mange tes légumes »
À quoi est-ce que … pense le plus souvent ? | Au passé | Au présent | À l’avenir | Au prochain repas
Quel tour de magie est-ce que … voudrait savoir faire ? | Se téléporter | Guérir les gens | Arrêter le temps | Faire le ménage d’un claquement de doigts
Que placerait … dans une capsule temporelle ? | Une lettre | Des photos | Un objet préféré | Un menu de restaurant`,
  'Et si…': `
Que ferait … en trouvant cent euros par terre ? | Chercher à qui ils sont | Offrir un restaurant | Les mettre de côté | Les dépenser le jour même
Que ferait … en devenant invisible une journée ? | Espionner ses amis | Faire des blagues | Entrer partout gratuitement | Dormir en paix
Que ferait … à la tête du pays pendant une journée ? | Créer un jour férié | Changer une loi | Faire un long discours | Démissionner à midi
Que sauverait … si la maison brûlait ? | Des photos | Son ordinateur | Un objet de famille | Son doudou
Avec qui est-ce que … dînerait si tout était possible ? | Avec une star | Avec une personne disparue | Avec un génie de l’histoire | Avec l’autre, encore et toujours
Que ferait … sans internet pendant une semaine ? | Lire | Sortir | Bricoler | Devenir insupportable
De quoi est-ce que … se passerait le plus facilement ? | De musique | De films | De réseaux sociaux | De dessert
Que ferait … si les animaux parlaient ? | Discuter avec un chat | Interroger un hibou | S’excuser auprès des vaches | Faire semblant de ne rien entendre
Que ferait … dans la peau de l’autre une journée ? | Fouiller son téléphone | Aller à son travail | Faire des grimaces au miroir | Dormir
Que ferait … dans un ascenseur en panne ? | Garder son calme | Appuyer partout | Raconter des blagues | Appeler tout son répertoire
Que ferait … si l’électricité s’arrêtait un soir ? | Allumer des bougies | Sortir voir les étoiles | Se coucher | Pleurer devant le congélateur
Quel conseil d’adulte aurait aidé … dans son enfance ? | « Tout ira bien » | « Travaille un peu plus » | « Profite » | « Fais-toi confiance »
Quel personnage serait … dans un conte ? | Le héros ou l’héroïne | Le dragon | Le magicien | L’aubergiste
Quel serait le rôle de … dans un casse ? | Le cerveau | Le chauffeur | Celui qui fait diversion | Celui qui déclenche l’alarme
Que ferait … en recevant une lettre anonyme ? | Mener l’enquête | La montrer à tout le monde | La jeter | Imaginer le pire
Que ferait … avec un robot domestique ? | Lui confier le ménage | Lui donner un prénom | S’en méfier | Lui apprendre des blagues
Quelle saison est-ce que … garderait toute l’année ? | Le printemps | L’été | L’automne | L’hiver
Que ferait … en croisant son idole ? | Demander une photo | Perdre ses mots | Faire comme si de rien n’était | Lui proposer un verre
Que ferait … si vous deveniez voisins d’une célébrité ? | L’inviter à dîner | L’observer aux jumelles | Ne rien remarquer | Lui emprunter du sel
Que ferait … avec un chien qui parle ? | Le montrer à la télé | Garder le secret | Lui demander son avis | Lui apprendre à cuisiner
Quel animal est-ce que … voudrait être pendant une journée ? | Un aigle | Un dauphin | Un chat d’appartement | Un loup
Que ferait … en revivant sans arrêt la même journée ? | Tout essayer | Dormir enfin | Apprendre le piano | Chercher la sortie
Que ferait … en ratant le dernier métro ? | Rentrer à pied | Prendre un taxi | Finir la soirée dehors | Appeler l’autre au secours
Que ferait … avec un bouton rouge interdit ? | Appuyer | Appuyer deux fois | Lire la notice | S’en éloigner
Que ferait … si l’autre perdait la mémoire ? | Tout lui raconter | Refaire le premier rendez-vous | S’inventer des exploits | Montrer les photos
Que ferait … en gagnant un voyage pour une personne ? | L’offrir à l’autre | Partir | Payer un deuxième billet | Le revendre
Quel jour est-ce que … voudrait revivre ? | Votre rencontre | Un jour de vacances | Un jour d’enfance | Une grande fête
Que ferait … en tombant sur un ours ? | Reculer doucement | Courir | Se cacher derrière l’autre | Lui parler gentiment
Que ferait … si la pluie durait un mois ? | Danser dessous | Hiberner | Partir au soleil | Construire un bateau
Que ferait … avec un château ? | Y donner des fêtes | En faire un hôtel | Y jouer à cache-cache | Faire le ménage, malheureusement
Quelle question est-ce que … poserait à une voyante ? | Sur l’amour | Sur l’argent | Sur le travail | Aucune, par principe
Que ferait … si l’argent n’existait plus ? | Continuer pareil | Faire beaucoup de siestes | Troquer | Vivre de sa passion`,
  'Petites manies': `
Que fait … avant de dormir ? | Regarder son téléphone | Lire | Refaire le monde | S’écrouler d’un coup
Combien de réveils programme … ? | Un seul | Trois ou quatre | Une dizaine | Aucun, l’autre s’en charge
Où finissent les vêtements de … ? | Pliés au carré dans l’armoire | Sur une chaise | Dans un tiroir au hasard | Par terre
Que fait … sous la douche ? | Chanter | Réfléchir à sa vie | Vider le ballon d’eau chaude | Faire vite
Comment répond … aux messages ? | Dans la seconde | Dans la journée | Trois jours plus tard | Par un simple pouce
Que fait … en attendant l’autre ? | Regarder l’heure | Tourner en rond | Jouer sur son téléphone | Impossible, c’est l’autre qui attend
Quel tic trahit le stress de … ? | Se ronger les ongles | Parler trop vite | Tout ranger | Ne plus rien dire
Comment est-ce que … écoute les messages vocaux ? | Tout de suite | En accéléré | Un jour, peut-être | En demandant un résumé
Que vérifie … avant de sortir ? | Ses clés | Ses cheveux | La porte, deux fois | Rien, et ça se voit
Que fait … quand un inconnu appelle ? | Répondre | Laisser sonner | Chercher le numéro | Passer le téléphone à l’autre
Comment est-ce que … fait ses courses ? | Avec une liste | Au hasard des rayons | En ligne | En ayant trop faim
Que fait … des emballages ? | Les trier avec soin | Les écraser | Les laisser sur la table | Les garder, ça peut servir
Combien d’onglets est-ce que … laisse ouverts ? | Deux ou trois | Une dizaine | Plus de cinquante | C’est quoi, un onglet ?
Comment est-ce que … choisit sa tenue le matin ? | En la préparant la veille | Au dernier moment | Après trois essais | Selon ce qui est propre
Comment est-ce que … tient un budget ? | Dans un tableau | De tête | Avec les doigts croisés | Il y a un budget ?
Que fait … quand un objet casse ? | Le réparer | Le remplacer | Le cacher | Demander à l’autre
Comment est-ce que … regarde une série ? | Un épisode par soir | Toute la saison d’un coup | En avançant sans l’autre | En oubliant l’histoire
Comment est-ce que … marche dans la rue ? | À toute allure | En flânant | Les yeux sur son téléphone | En parlant avec les mains
Que fait … en trouvant une faute dans un message ? | La corriger | La signaler gentiment | Ne rien dire, mais souffrir | Ne pas la voir
Que dit … en se cognant l’orteil ? | Un gros mot | Un mot inventé | Rien, dans la douleur | « Qui a mis ça là ? »
Quel mot est-ce que … répète tout le temps ? | « Du coup » | « En fait » | « Attends » | « Voilà »
Que fait … des photos de son téléphone ? | Les trier | Les imprimer | Les oublier | Manquer de place à cause d’elles
Comment est-ce que … prend des décisions ? | Vite | Après une longue réflexion | En demandant à tout le monde | À pile ou face
Que fait … d’une notice d’utilisation ? | La lire en entier | La garder dans un tiroir | La jeter | S’en servir après la catastrophe
De quel côté du lit dort … ? | À gauche | À droite | Au milieu | En diagonale
Que fait … quand le téléphone est presque vide ? | Courir vers une prise | Rester serein | Passer en mode économie | Emprunter celui de l’autre
Que collectionne … sans le vouloir ? | Des sacs | Des câbles | Des tasses | Des listes jamais finies
Comment est-ce que … arrive à un rendez-vous ? | En avance | À l’heure pile | Avec un léger retard | Avec une bonne excuse
Que fait … en voiture au feu rouge ? | Chanter | Regarder les passants | Changer la musique | Râler
Comment est-ce que … emballe un cadeau ? | À la perfection | Avec beaucoup de ruban adhésif | Dans un sac | En le faisant faire au magasin
Que fait … du dernier morceau dans le plat ? | Le proposer | Le partager en deux | Le manger discrètement | Le laisser par politesse
Comment est-ce que … réagit à une mise à jour du téléphone ? | L’installer tout de suite | « Plus tard » | S’en plaindre pendant un mois | Ne pas voir de différence`,
  'Enfance et souvenirs': `
Quel genre d’enfant était … ? | Sage comme une image | Une vraie tornade | Toujours dans la lune | Un moulin à questions
Quelle matière est-ce que … préférait à l’école ? | Le sport | Les maths | Le français ou l’histoire | La récréation
Où est-ce que … s’asseyait en classe ? | Devant | Au milieu | Au fond | Près de la fenêtre
Quel jouet est-ce que … adorait ? | Des briques à assembler | Une peluche | Des petites voitures | Une console
Quel métier faisait rêver … dans son enfance ? | Vétérinaire | Astronaute | Star | Super-héros
Quel dessin animé est-ce que … regardait le plus ? | Un dessin animé d’aventure | Un manga | Un classique avec des chansons | Tout ce qui passait
Quelle bêtise d’enfant est-ce que … a sûrement faite ? | Se couper les cheveux | Dessiner sur les murs | Casser un vase et nier | Manger tout le chocolat
Quel était le jeu préféré de … à la récré ? | Le foot | Les billes ou les cartes | Le loup | Discuter dans un coin
De quoi est-ce que … avait peur la nuit ? | Du noir | Des monstres sous le lit | Des bruits | De rien
Que disaient les bulletins scolaires de … ? | « Excellent travail » | « Peut mieux faire » | « Trop de bavardages » | « Se laisse vivre »
Où est-ce que … passait ses vacances d’été ? | Chez les grands-parents | À la mer | En colonie | À la maison
Quel goût rappelle son enfance à … ? | Un gâteau de famille | Un bonbon | Un plat du dimanche | Le goûter après l’école
Que collectionnait … ? | Des cartes | Des cailloux ou des coquillages | Des autocollants | Rien du tout
Quel déguisement est-ce que … portait ? | Un super-héros | Une princesse ou un prince | Un animal | Un truc fait maison
Quelle place avait … au collège ? | Au premier rang | Au fond, près du radiateur | Au centre de la bande | Souvent dans le couloir
Quelle punition est-ce que … recevait le plus ? | Pas de télé | Des lignes à copier | Une longue leçon de morale | Aucune, ni vu ni connu
Quel a été le premier téléphone de … ? | Un modèle à touches | Un modèle à clapet | Un ancien téléphone des parents | Un smartphone
Quelle star est-ce que … avait en poster ? | Un groupe de musique | Un sportif | Un acteur ou une actrice | Un cheval ou un chaton
Quel souvenir de famille est-ce que … raconte le plus ? | Une bêtise | Un voyage | Un repas de fête | Une chute mémorable
Comment est-ce que … dépensait son argent de poche ? | En bonbons | En jeux | En magazines | En économisant tout
Que faisait … des légumes dans son assiette ? | Les manger avec plaisir | Les trier | Les cacher sous la purée | Les donner au chien
Quelle coiffure est-ce que … regrette ? | Une frange ratée | Trop de gel | Une couleur étrange | Aucune, toutes parfaites
Comment est-ce que … a appris à faire du vélo ? | Du premier coup | Avec beaucoup de chutes | Très tard | Avec une grande peur
Quel cadeau d’enfance a marqué … ? | Un vélo | Une console | Un animal | Un jouet attendu toute l’année
À quoi ressemblait l’adolescence de … ? | À une petite révolte | À une période timide | À une longue fête | À une chambre fermée à clé
Comment est-ce que … a vécu son premier baiser ? | Avec panique | Avec romantisme | Avec un fou rire | C’est un secret
Que faisait … le mercredi ? | Du sport | De la musique ou du dessin | Une journée devant la télé | Des bêtises avec les copains
Quelle phrase est-ce que … entendait le plus à la maison ? | « Range ta chambre » | « À table ! » | « Baisse le son » | « Tu as fait tes devoirs ? »
Quel était le rôle de … dans la bande de copains ? | Le cerveau | Le casse-cou | La voix de la sagesse | Le clown
Quelle odeur ramène … en enfance ? | La cuisine des grands-parents | Les cahiers neufs | La crème solaire | La pluie d’été
Quelle chanson est-ce que … chantait à tue-tête ? | Un générique de dessin animé | Un tube de l’été | Une chanson des parents | Une chanson inventée
Que garderait … de son enfance ? | L’insouciance | Les copains | Les vacances | Les goûters`,
  'Amour et tendresse': `
À quel moment est-ce que … a su que c’était sérieux ? | Dès le premier regard | Après quelques rendez-vous | Après un grand moment à deux | Petit à petit
Quel geste tendre est-ce que … préfère ? | Un câlin | Un baiser | Une main dans la main | Un message en pleine journée
Quel endroit est-ce que … trouve le plus romantique ? | Une plage au coucher du soleil | Un petit restaurant | Un toit sous les étoiles | Votre canapé
Comment est-ce que … dit « je t’aime » ? | Avec des mots | Avec des gestes | Avec des petits plats | Avec des blagues
Quelle surprise ferait fondre … ? | Un week-end secret | Une lettre | Un petit-déjeuner au lit | Des fleurs ou une gourmandise
Qu’est-ce qui manque le plus à … quand l’autre est loin ? | Sa voix | Ses câlins | Son rire | Sa présence dans le lit
Quelle chanson est-ce que … choisirait pour votre histoire ? | Une ballade | Un tube pour danser | Une vieille chanson | Une chanson qui fait rire
Que fait … pour se faire pardonner ? | S’excuser sincèrement | Préparer un bon repas | Faire un gros câlin | Faire les yeux doux
Quel est le meilleur moment à deux pour … ? | Le réveil | Le dîner | Le soir au lit | Les trajets en voiture
Qu’est-ce que … trouve le plus craquant chez l’autre ? | Le regard | Le sourire | La voix | Le parfum
Quelle photo de vous deux est-ce que … préfère ? | Une photo posée | Une photo ratée, mais drôle | Une photo de vacances | La toute première
Que ressentait … avant le premier rendez-vous ? | Du trac | De l’impatience | Du calme | L’envie d’annuler
Qu’est-ce que … voudrait faire plus souvent à deux ? | Sortir | Voyager | Cuisiner | Ne rien faire
Quel mot décrit le mieux … en amour ? | Romantisme | Taquinerie | Protection | Discrétion
Que fait … quand l’autre lui manque ? | Écrire tout de suite | Regarder des photos | Mettre son pull | Attendre sans rien dire
Quelle est la clé d’un couple heureux pour … ? | La confiance | L’humour | La tendresse | La liberté
Quel cadeau est-ce que … garderait toute sa vie ? | Une lettre | Un bijou | Une photo | Un souvenir de voyage
Comment est-ce que … réagit à un compliment ? | En rougissant | En plaisantant | En le retournant | En demandant à l’entendre encore
Que préfère … pour la Saint-Valentin ? | Un dîner aux chandelles | Une soirée simple | Un cadeau surprise | Ne surtout pas la fêter
Quel moment est-ce que … voudrait mettre en bouteille ? | Votre premier baiser | Un matin de vacances | Un fou rire | Un soir d’hiver sous un plaid
Où est-ce que … aime recevoir un baiser ? | Sur la joue | Sur le front | Dans le cou | Sur les lèvres
Quelle danse est-ce que … voudrait faire avec l’autre ? | Un slow | Une salsa | Un rock | Une danse ridicule dans la cuisine
Que remarque … en premier quand l’autre rentre ? | Son humeur | Sa tenue | Son sourire | Ce qu’il y a dans ses sacs
Qu’est-ce qui rassure le plus … ? | Un câlin | Des mots clairs | Une solution | Une présence silencieuse
Quelle soirée ferait rêver … ? | Un bain et de la musique | Un grand restaurant | Un film sous un plaid | Une balade de nuit
Quel secret est-ce que … pourrait garder ? | Un cadeau en préparation | Une petite bêtise | Un achat trop cher | Aucun, tout se dit
Quel rituel est-ce que … aime le plus ? | Le bisou du matin | Le message du midi | Le débrief du soir | La grasse matinée du dimanche
Comment est-ce que … montre sa jalousie ? | En posant des questions | En boudant | En plaisantant | Quelle jalousie ?
Quel mot décrit le mieux votre histoire pour … ? | Évidence | Aventure | Complicité | Surprise
Que ferait … pour fêter dix ans à deux ? | Partir loin | Organiser une énorme fête | Refaire le premier rendez-vous | Dîner en tête à tête
Qui a fait le premier pas, d’après … ? | Soi-même, sans hésiter | L’autre, bien sûr | Les deux en même temps | Un ami a bien aidé
Que veut entendre … après une dure journée ? | « Viens là » | « Raconte-moi » | « Le repas est prêt » | « On part en week-end »`,
  'Culture et loisirs': `
Quel genre de livre attire … en librairie ? | Un roman policier | Une BD | Un livre de cuisine | Un livre de voyage
Quel concert ferait vibrer … ? | Un concert de rock | Un festival en plein air | Un orchestre classique | Un petit concert intime
Quel super-héros ressemble le plus à … ? | Celui qui vole | Celui qui a des gadgets | Celui qui s’énerve | Celui qui fait des blagues
Quel instrument irait le mieux à … ? | La guitare | Le piano | La batterie | Le triangle
Quel jeu télévisé est-ce que … gagnerait ? | Un quiz de culture générale | Un jeu de lettres | Un jeu de mémoire musicale | Un parcours dans la boue
Quel film est-ce que … pourrait revoir cent fois ? | Une comédie culte | Un dessin animé | Une saga de science-fiction | Une histoire d’amour
Quel musée plairait le plus à … ? | Un musée d’art | Un musée des sciences | Un musée de l’automobile | Un musée du chocolat
Que fait … pendant le générique de fin ? | Rester jusqu’au bout | Se lever tout de suite | Chercher le nom des acteurs | Se réveiller
Quel loisir créatif tente le plus … ? | La peinture | La poterie | La photo | Le bricolage
Quel sport est-ce que … pourrait commencer demain ? | La natation | L’escalade | La danse | Les fléchettes
Quel jeu réveille l’esprit de compétition de … ? | Les cartes | Les jeux vidéo | Le bowling | Tous, sans exception
Comment réagit … après une défaite ? | Avec le sourire | En demandant une revanche | En accusant la chance | En boudant
Quel personnage de série serait … ? | Le cerveau | Le comique | Le rebelle | Celui qui mange tout le temps
Que fait … si le film est mauvais ? | Le finir quand même | L’arrêter | S’en moquer jusqu’au bout | S’endormir
Quel genre de podcast ou d’émission est-ce que … écoute ? | Des histoires vraies | De l’humour | De la culture | Rien, plutôt de la musique
Quelle décennie musicale est-ce que … préfère ? | Les années 80 | Les années 90 | Les années 2000 | Celle d’aujourd’hui
Quel atelier est-ce que … aimerait suivre ? | De cuisine | De théâtre | De mécanique | De jardinage
Quel spectacle est-ce que … choisirait pour une sortie ? | Du stand-up | Une pièce de théâtre | Un ballet | Un match
Quelle énigme est-ce que … résout le plus vite ? | Un calcul | Un jeu de mots | Un plan à déchiffrer | Le mystère du frigo vide
Quel rôle est-ce que … prend dans un jeu d’équipe ? | La stratégie | L’ambiance | L’action | L’arbitrage
Quelle activité du dimanche soir est-ce que … préfère ? | Un film | Un jeu | Un bon bain | Préparer la semaine
Quelle œuvre est-ce que … accrocherait au salon ? | Une grande photo | Une peinture abstraite | Une affiche de film | Un dessin fait maison
Quel jeu vidéo plairait le plus à … ? | Un jeu de course | Un jeu d’aventure | Un jeu de réflexion | Un jeu de ferme
Que fait … dans un musée ? | Lire chaque panneau | Traverser en dix minutes | Prendre des photos | Chercher la boutique
Quelle danse est-ce que … pourrait apprendre ? | Le tango | Le hip-hop | La valse | La danse des canards`,
  'Caractère': `
Quelle est la plus grande force de … ? | La patience | La volonté | La gentillesse | L’imagination
Comment réagit … face à une critique ? | En l’écoutant | En se vexant | En plaisantant | En contre-attaquant
Que fait … dans une file d’attente ? | Patienter calmement | Compter les gens | Parler à des inconnus | Changer de file, toujours la mauvaise
Comment réagit … face à un imprévu ? | Avec calme | Avec énergie | Avec panique | Avec une liste
Que fait … pendant une fête ? | Danser | Discuter dans la cuisine | Caresser le chat | Regarder l’heure
Quelle émotion est-ce que … cache le mieux ? | La tristesse | La colère | La peur | Aucune, tout se voit
Que fait … quand un secret lui est confié ? | Le garder pour toujours | Le répéter à une seule personne | L’oublier aussitôt | Se trahir en souriant
Que fait … en cas de désaccord ? | Discuter | Céder vite | Tenir bon | Changer de sujet
Qu’est-ce qui énerve le plus … ? | Les retards | Le bruit | L’injustice | La faim
Qu’est-ce qui fait rire … à coup sûr ? | Une chute | Un jeu de mots | Une imitation | Un animal maladroit
Comment est-ce que … ment ? | Très bien | Très mal | En rougissant | Seulement pour les surprises
Que fait … quand tout va mal ? | En parler | S’isoler | Dormir | Manger du chocolat
Quel conseil est-ce que … devrait suivre plus souvent ? | « Respire » | « Repose-toi » | « Ose » | « Écoute »
Comment est-ce que … aborde une nouvelle rencontre ? | En posant des questions | En racontant sa vie | En restant en retrait | Avec une blague
Quel élément correspond le mieux à … ? | Le feu | L’eau | La terre | L’air
Quelle météo décrit l’humeur habituelle de … ? | Un grand soleil | Des nuages qui passent | Un orage soudain | Une brise légère
Que fait … devant une vitrine de pâtisseries ? | Entrer sans réfléchir | Résister héroïquement | Hésiter dix minutes | Acheter pour deux, manger pour deux
Que fait … quand quelqu’un pleure ? | Ouvrir grand les bras | Chercher une solution | Pleurer aussi | Paniquer un peu
Comment est-ce que … gère le stress ? | Avec du sport | Avec du chocolat | Avec du sommeil | Avec du ménage
Que ressent … avant un grand événement ? | De l’excitation | Du trac | Un grand calme | L’envie de rester au lit
Quelle promesse est-ce que … tient toujours ? | Être là | Garder un secret | Arriver à l’heure | Finir son dessert
Quel compliment revient le plus souvent à propos de … ? | Sur sa gentillesse | Sur son humour | Sur son sérieux | Sur son style
Comment est-ce que … demande de l’aide ? | Sans hésiter | Après trois essais ratés | Avec un sous-entendu | Jamais
Que préfère … dans une discussion ? | Écouter | Raconter | Débattre | Avoir le dernier mot
Quel réflexe a … face à une bonne nouvelle ? | Sauter de joie | Appeler quelqu’un | Pleurer un peu | Chercher le piège`,
}

const lire = (t: string): Question[] => t.trim().split('\n').map((l) => { const [q, ...r] = l.split(' | '); return { q, r } })
const LISTES = Object.entries(TEXTES).map(([nom, t]) => ({ nom, questions: lire(t) }))
/** Toutes les questions, dans l'ordre. Leur rang sert à se souvenir de celles déjà posées. */
export const TOUTES = LISTES.flatMap((t) => t.questions)
export const THEMES: { nom: string; questions: Question[] }[] = [...LISTES, { nom: 'Grand mélange', questions: TOUTES }]
/** Le niveau « Nos questions », écrites par le duo, vient après tous les thèmes : en ajouter un décalerait ses scores. */
export const NOTRES = THEMES.length

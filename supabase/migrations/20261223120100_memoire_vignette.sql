-- Nido Mémoire dans le catalogue du portail. Cachée tant que son site n'est pas en ligne : l'activer ensuite dans
-- Admin › Applis. Adresse à part, comme Nido Banque (voir apps/memoire/README.md).
insert into public.portail_apps (id, nom, atelier, description, adresse, icone, couleur, couleur_claire, miniature, categorie, ordre, actif) values
 ('memoire', 'Nido Mémoire', 'Maison', 'Tes notes et tes liens, chiffrés sur tes appareils. Une base pour chacun, une base commune.',
  'https://nido-memoire.vercel.app', '🧠', '#41508f', '#e8ebf7', '/miniatures/memoire.svg', 'maison', 72, false)
on conflict (id) do nothing;

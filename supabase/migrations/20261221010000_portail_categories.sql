-- Portail : catégories d'applis (Bricolage, Learning…).
-- Le portail regroupe les applis par catégorie et n'affiche une catégorie que si
-- elle contient au moins une appli visible. Sans cette colonne, le portail
-- utilise une catégorie par défaut codée en dur (apps/portail/src/hub/portail.ts),
-- donc cette migration peut être appliquée avant ou après le déploiement.
-- Valeurs connues du portail : bricolage, learning, maison, loisirs, autres.

alter table public.portail_apps add column if not exists categorie text not null default 'autres';

update public.portail_apps set categorie = 'bricolage' where id in ('mecanique', 'menuiserie') and categorie = 'autres';
update public.portail_apps set categorie = 'learning' where id = 'anglais' and categorie = 'autres';

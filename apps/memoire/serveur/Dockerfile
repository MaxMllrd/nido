# L'appli, compilée pour le serveur de la maison : elle garde les notes à sa propre adresse (voir src/lib/supabase.ts).
FROM node:22-alpine AS appli
WORKDIR /appli
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN VITE_MEMOIRE_MAISON=1 npm run build

FROM caddy:2.11.9-alpine
COPY serveur/Caddyfile /etc/caddy/Caddyfile
COPY --from=appli /appli/dist /srv

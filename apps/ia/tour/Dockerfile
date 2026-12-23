# Les images de Nido IA sur la tour. Contexte : apps/ia. Versions fixées : la suivante se choisit, elle n'arrive pas toute seule.
FROM node:22-bookworm-slim AS outils
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates postgresql-client ripgrep && rm -rf /var/lib/apt/lists/*

FROM outils AS opencode
RUN npm install -g opencode-ai@1.19.6 && cp "$(npm root -g)/opencode-ai/bin/opencode.exe" /opencode && chmod 755 /opencode

# Là où l'IA code : Node, git, psql et OpenCode. Aucun secret, et un réseau sans issue.
FROM outils AS cage
COPY --from=opencode /opencode /usr/local/bin/opencode

# Là où l'IA discute : OpenCode et rien d'autre, pas même un terminal.
FROM gcr.io/distroless/cc-debian12:nonroot AS discussion
COPY --from=opencode /opencode /opencode
WORKDIR /tmp
ENV HOME=/tmp/maison
ENTRYPOINT ["/opencode", "serve", "--hostname", "0.0.0.0", "--port", "4096"]

FROM outils AS facteur
WORKDIR /nido
COPY package.json ./
COPY commun commun
COPY tour tour
ENTRYPOINT ["node", "/nido/tour/facteur.js"]

FROM node:22-alpine AS portier
WORKDIR /nido
COPY package.json ./
COPY commun commun
COPY tour tour
ENTRYPOINT ["node", "/nido/tour/portier.js"]

# Le chef commande Docker : c'est le programme de confiance, il n'écoute rien.
FROM node:22-alpine AS chef
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker
WORKDIR /nido
COPY package.json ./
COPY commun commun
COPY tour tour
ENTRYPOINT ["node", "/nido/tour/chef.js"]

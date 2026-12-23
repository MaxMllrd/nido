# Version d'OpenCode fixée : la suivante se choisit, elle n'arrive pas toute seule.
FROM node:22-slim AS opencode
RUN npm install -g opencode-ai@1.19.6
RUN cp "$(npm root -g)/opencode-ai/bin/opencode.exe" /opencode && chmod 755 /opencode

# La cage : OpenCode et rien d'autre. Pas de terminal, pas de curl, pas de gestionnaire de paquets : rien à lancer.
FROM gcr.io/distroless/cc-debian12:nonroot AS cage
COPY --from=opencode /opencode /opencode
WORKDIR /travail
ENV HOME=/tmp/maison
ENTRYPOINT ["/opencode", "serve", "--hostname", "0.0.0.0", "--port", "4096"]

FROM node:22-alpine AS portier
COPY portier.mjs /portier.mjs
ENTRYPOINT ["node", "/portier.mjs"]

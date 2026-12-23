# OpenCode en serveur, pour une seule personne. Version fixée : la suivante se choisit, elle n'arrive pas toute seule.
FROM node:22-slim
RUN npm install -g opencode-ai@1.19.6
COPY portier.mjs /portier.mjs
USER node
WORKDIR /travail
ENV HOME=/tmp/maison
CMD ["node", "/portier.mjs"]

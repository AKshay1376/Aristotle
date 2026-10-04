FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY server ./server
COPY src ./src
COPY vite.server.config.ts ./
RUN npm run server:build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/server-dist ./server-dist
USER node
EXPOSE 8765
CMD ["node", "server-dist/index.js"]

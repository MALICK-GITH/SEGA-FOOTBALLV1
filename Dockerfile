# foot-tv — TanStack Start (SSR) bundle built for Node via Nitro.
# Build: docker build -t foot-tv .
# Run:   docker run -p 3000:3000 foot-tv

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first so this layer caches.
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

# DEPLOY_TARGET pins the Nitro preset (see vite.config.ts and docs/deployment.md).
COPY . .
ENV DEPLOY_TARGET=node-server
RUN npm run build

# ---- runtime ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
COPY --from=build /app/.output ./.output
EXPOSE 3000
USER node
CMD ["node", ".output/server/index.mjs"]

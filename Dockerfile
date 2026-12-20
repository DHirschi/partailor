# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
COPY packages/core/package.json packages/core/
COPY packages/scad-lib/package.json packages/scad-lib/
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
RUN npm ci
COPY . .
# Partailor Online's address (repository variable ONLINE_URL): share links and link previews point there.
ARG ONLINE_URL=""
RUN VITE_SITE_URL="$ONLINE_URL" npm run build

# Production dependencies of the server, exactly as tested: from the lockfile, without install scripts.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/scad-lib/package.json packages/scad-lib/
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
RUN npm ci --omit=dev --workspace=@partailor/server --ignore-scripts && npm cache clean --force

FROM node:22-bookworm-slim
ENV NODE_ENV=production PORT=8080 PARTAILOR_WEB_DIR=/app/web PARTAILOR_SCAD_DIR=/app/scad PARTAILOR_DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/apps/server/package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./dist
COPY --from=build /app/apps/web/dist ./web
COPY --from=build /app/packages/scad-lib/*.scad ./scad/
COPY --from=build /app/packages/scad-lib/templates/*.scad ./scad/templates/
ARG PARTAILOR_COMMIT=""
ARG PARTAILOR_BUILT=""
ENV PARTAILOR_COMMIT=$PARTAILOR_COMMIT PARTAILOR_BUILT=$PARTAILOR_BUILT
EXPOSE 8080
# Docker, ZimaOS and Portainer show whether the app answers.
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
VOLUME ["/data"]
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]

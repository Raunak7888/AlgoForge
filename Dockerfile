# =============================================================================
# AlgoForge - ONE image: Next.js web (public port) + Express API (127.0.0.1:4000)
#
# The browser only talks to Next.js. Next forwards /api/* to the API over
# localhost (rewrite baked in at build time via API_URL). Same origin means
# first-party cookies and no CORS problems.
# =============================================================================
ARG NODE_MAJOR=24
ARG PNPM_VERSION=12.15.0

# ---------- build stage ------------------------------------------------------
FROM node:${NODE_MAJOR}-bookworm-slim AS builder
ARG PNPM_VERSION
ENV CI=true
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app

# Manifests first so dependency installation is cached until they change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json            apps/api/
COPY apps/web/package.json            apps/web/
COPY packages/analysis/package.json   packages/analysis/
COPY packages/contracts/package.json  packages/contracts/
COPY packages/db/package.json         packages/db/
COPY packages/visualizer-core/package.json packages/visualizer-core/
RUN pnpm install --frozen-lockfile

COPY . .

# Build-time values for the web app. Railway passes service variables with the
# same names in as build args.
#   NEXT_PUBLIC_* values are baked into the browser bundle.
ARG NEXT_PUBLIC_SITE_URL=""
ARG NEXT_PUBLIC_ENABLE_MOCK_DATA="0"
ENV API_URL=http://127.0.0.1:4000 \
    NEXT_PUBLIC_API_URL="" \
    NEXT_PUBLIC_STREAM_API_URL="" \
    NEXT_PUBLIC_ENABLE_MOCK_DATA=${NEXT_PUBLIC_ENABLE_MOCK_DATA} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_TELEMETRY_DISABLED=1

# prisma generate + tsup (api) + next build (web). The dummy DATABASE_URL is
# only here so Prisma can read the schema; nothing connects during the build.
RUN sed -i 's/\r$//' docker/start.sh \
 && DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    NODE_OPTIONS="--max-old-space-size=4096" \
    pnpm build

# ---------- runtime stage ----------------------------------------------------
FROM node:${NODE_MAJOR}-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates tini \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    API_URL=http://127.0.0.1:4000

WORKDIR /app
COPY --from=builder --chown=node:node /app /app
RUN chmod +x /app/docker/start.sh

USER node
# Railway injects PORT at runtime; Next.js listens on it.
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/app/docker/start.sh"]

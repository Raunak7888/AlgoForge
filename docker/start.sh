#!/usr/bin/env bash
# AlgoForge container entrypoint.
# Order: validate env -> prisma migrate deploy -> start API (internal) -> start Next.js (public).
# If either process dies, the container exits so Railway restarts it.
set -uo pipefail

log() { echo "[start] $*"; }

# --- 1. Required configuration (the API refuses to boot without these) --------
missing=()
for v in DATABASE_URL REDIS_URL GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET \
         JWT_ACCESS_SECRET JWT_REFRESH_SECRET WEB_APP_URL API_BASE_URL; do
  [ -n "${!v:-}" ] || missing+=("$v")
done
if [ "${#missing[@]}" -gt 0 ]; then
  log "ERROR: missing required environment variables: ${missing[*]}"
  exit 1
fi
if [ -z "${GEMINI_API_KEY:-}" ] || [ -z "${AI_MODEL:-}" ]; then
  log "WARNING: GEMINI_API_KEY and/or AI_MODEL not set - AI features will report unavailable."
fi

API_PORT=4000                       # fixed: the web build rewrites /api/* to 127.0.0.1:4000
WEB_PORT="${PORT:-3000}"            # Railway injects PORT
if [ "$WEB_PORT" = "$API_PORT" ]; then
  log "ERROR: PORT is $WEB_PORT, which is reserved for the internal API. Remove the PORT variable on Railway."
  exit 1
fi
export NODE_ENV=production

# --- 2. Database migrations (use the direct Neon URL when provided) -----------
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  log "Applying database migrations..."
  if ! DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}" \
       /app/packages/db/node_modules/.bin/prisma migrate deploy \
       --schema /app/packages/db/prisma/schema.prisma; then
    log "ERROR: prisma migrate deploy failed."
    exit 1
  fi
else
  log "RUN_MIGRATIONS=false, skipping migrations."
fi

# --- 3. Start both processes --------------------------------------------------
log "Starting API on 127.0.0.1:${API_PORT}"
( cd /app/apps/api && PORT="$API_PORT" exec node dist/server.js ) &
API_PID=$!

log "Starting web on 0.0.0.0:${WEB_PORT}"
( cd /app/apps/web && exec ./node_modules/.bin/next start -p "$WEB_PORT" -H 0.0.0.0 ) &
WEB_PID=$!

stop() {
  log "Signal received, stopping..."
  kill -TERM "$API_PID" "$WEB_PID" 2>/dev/null
  wait
  exit 0
}
trap stop TERM INT

wait -n
code=$?
log "A process exited (code $code). Stopping the container so Railway restarts it."
kill -TERM "$API_PID" "$WEB_PID" 2>/dev/null
wait
exit $(( code == 0 ? 1 : code ))

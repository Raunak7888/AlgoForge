#!/usr/bin/env bash
# deploy.sh - AlgoForge: Vercel (api + web) + Neon + Upstash
# Run from the repo root.
#   ./deploy.sh check     validate tools and .env.deploy
#   ./deploy.sh init      one-time: create/configure Vercel projects, push env, migrate, seed
#   ./deploy.sh env       re-push env vars only
#   ./deploy.sh migrate   prisma migrate deploy (Neon direct URL)
#   ./deploy.sh seed      seed the catalog
#   ./deploy.sh deploy    migrate, then deploy api, then web, then smoke test
#   ./deploy.sh secrets   push GitHub Actions secrets/variables (needs gh CLI)
set -euo pipefail
cd "$(dirname "$0")"

ENV_FILE="${ENV_FILE:-.env.deploy}"
API_PROJECT="${API_PROJECT:-algoforge-api}"
WEB_PROJECT="${WEB_PROJECT:-algoforge-web}"
STATE_DIR=".deploy"; IDS_FILE="$STATE_DIR/ids.env"

die()  { echo "ERROR: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "missing tool: $1 $2"; }

[ -f "$ENV_FILE" ] || die "$ENV_FILE not found"
set -a; source <(tr -d '\r' < "$ENV_FILE"); set +a
[ -f "$IDS_FILE" ] && source <(tr -d '\r' < "$IDS_FILE") || true

REQUIRED=(VERCEL_TOKEN WEB_URL API_ORIGIN DATABASE_URL DIRECT_URL REDIS_URL
          JWT_ACCESS_SECRET JWT_REFRESH_SECRET CRON_SECRET
          GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GEMINI_API_KEY AI_MODEL)
OPTIONAL_API=(AUTH_ISSUER AUTH_AUDIENCE ACCESS_TOKEN_TTL_MINUTES REFRESH_TOKEN_TTL_DAYS
  AI_TIMEOUT_MS AI_MAX_RETRIES AI_ANALYSIS_TIMEOUT_MS AI_ANALYSIS_MAX_OUTPUT_TOKENS
  AI_TEXT_MAX_OUTPUT_TOKENS AI_ASSISTANT_TIMEOUT_MS AI_ASSISTANT_MAX_OUTPUT_TOKENS
  AI_VISUALIZE_TIMEOUT_MS AI_VISUALIZE_MAX_OUTPUT_TOKENS AI_SUMMARY_TIMEOUT_MS
  AI_SUMMARY_MAX_OUTPUT_TOKENS AI_CONTEXT_TOKEN_LIMIT AI_ANALYSIS_PER_MINUTE
  AI_ANALYSIS_PER_DAY AI_ASSISTANT_PER_MINUTE AI_ASSISTANT_PER_DAY
  AI_VISUALIZE_PER_MINUTE AI_VISUALIZE_PER_DAY SESSION_LAST_USED_THROTTLE_MINUTES
  SESSION_REVOKED_RETENTION_DAYS REDIS_CACHE_TTL_SECONDS DEFAULT_RATE_LIMIT_PER_MINUTE
  CATALOG_RATE_LIMIT_PER_MINUTE VISUALIZATION_RATE_LIMIT_PER_MINUTE
  SHARE_RATE_LIMIT_PER_MINUTE PUBLIC_SHARE_RATE_LIMIT_PER_MINUTE DRAFT_RATE_LIMIT_PER_MINUTE)

# ---------- helpers ----------
jget() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);const v=eval(process.argv[1]);process.stdout.write(v==null?"":String(v))}catch(e){}})' "$1"; }

vapi() { # METHOD PATH [JSON]
  local m="$1" p="$2" d="${3:-}" q=""
  if [ -n "${VERCEL_TEAM_ID:-}" ]; then
    [[ "$p" == *"?"* ]] && q="&teamId=$VERCEL_TEAM_ID" || q="?teamId=$VERCEL_TEAM_ID"
  fi
  if [ -n "$d" ]; then
    curl -sS -X "$m" "https://api.vercel.com${p}${q}" -H "Authorization: Bearer $VERCEL_TOKEN" -H "Content-Type: application/json" -d "$d"
  else
    curl -sS -X "$m" "https://api.vercel.com${p}${q}" -H "Authorization: Bearer $VERCEL_TOKEN"
  fi
}

vc() { # PROJECT_ID vercel-args...
  VERCEL_ORG_ID="$ORG_ID" VERCEL_PROJECT_ID="$1" vercel --token "$VERCEL_TOKEN" "${@:2}"
}

resolve_org() {
  if [ -n "${VERCEL_TEAM_ID:-}" ]; then ORG_ID="$VERCEL_TEAM_ID"
  else ORG_ID="$(vapi GET /v2/user | jget 'j.user.id')"; fi
  [ -n "$ORG_ID" ] || die "could not resolve Vercel account (check VERCEL_TOKEN)"
}

# ---------- commands ----------
cmd_check() {
  need node ""; need pnpm ""; need curl ""
  need vercel "(npm i -g vercel)"
  local bad=0 k
  for k in "${REQUIRED[@]}"; do [ -n "${!k:-}" ] || { echo "missing: $k"; bad=1; }; done
  [ "$bad" = 0 ] || die "fill the missing values in $ENV_FILE"
  [[ "$DATABASE_URL" == *-pooler* ]]  || die "DATABASE_URL must be the Neon POOLED url (-pooler)"
  [[ "$DATABASE_URL" == *pgbouncer=true* ]] || die "DATABASE_URL needs pgbouncer=true"
  [[ "$DIRECT_URL" != *-pooler* ]]    || die "DIRECT_URL must be the Neon DIRECT url (no -pooler)"
  [[ "$REDIS_URL" == rediss://* ]]    || die "REDIS_URL must start with rediss:// (TLS)"
  [[ "$WEB_URL" == https://* && "$API_ORIGIN" == https://* ]] || die "WEB_URL / API_ORIGIN must be https"
  resolve_org
  echo "OK. Vercel account: $ORG_ID"
}

ensure_project() { # name rootDir framework(json: null or "nextjs") -> prints id
  local name="$1" root="$2" fw="$3" id
  id="$(vapi GET "/v9/projects/$name" | jget 'j.id')"
  if [ -z "$id" ]; then
    id="$(vapi POST /v10/projects "{\"name\":\"$name\",\"framework\":$fw,\"rootDirectory\":\"$root\"}" | jget 'j.id')"
    [ -n "$id" ] || die "could not create project $name"
  fi
  vapi PATCH "/v9/projects/$id" "{\"rootDirectory\":\"$root\",\"framework\":$fw,\"nodeVersion\":\"24.x\",\"sourceFilesOutsideRootDirectory\":true}" >/dev/null
  echo "$id"
}

set_env() { # id name value
  [ -n "$3" ] || return 0
  vc "$1" env rm "$2" production --yes >/dev/null 2>&1 || true
  printf '%s' "$3" | vc "$1" env add "$2" production >/dev/null
  echo "  set $2"
}

cmd_env() {
  resolve_org
  echo ">> API env"
  local k
  for k in DATABASE_URL REDIS_URL JWT_ACCESS_SECRET JWT_REFRESH_SECRET CRON_SECRET \
           GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GEMINI_API_KEY AI_MODEL; do
    set_env "$API_ID" "$k" "${!k}"
  done
  # same-origin: callback and CORS origin are the WEB url; no COOKIE_DOMAIN
  set_env "$API_ID" API_BASE_URL "$WEB_URL"
  set_env "$API_ID" WEB_APP_URL "$WEB_URL"
  set_env "$API_ID" SESSION_CLEANUP_ENABLED "false"   # cron endpoint replaces the timer
  for k in "${OPTIONAL_API[@]}"; do set_env "$API_ID" "$k" "${!k:-}"; done
  echo ">> WEB env (NEXT_PUBLIC_API_URL / STREAM / MOCK_DATA are intentionally NOT set)"
  set_env "$WEB_ID" API_URL "$API_ORIGIN"
  set_env "$WEB_ID" NEXT_PUBLIC_SITE_URL "$WEB_URL"
}

cmd_migrate() { pnpm install --frozen-lockfile; echo ">> migrate"; DATABASE_URL="$DIRECT_URL" pnpm db:migrate:deploy; }
cmd_seed()    { echo ">> seed"; DATABASE_URL="$DIRECT_URL" pnpm db:seed; }

cmd_init() {
  cmd_check
  mkdir -p "$STATE_DIR"
  API_ID="$(ensure_project "$API_PROJECT" apps/api null)"
  WEB_ID="$(ensure_project "$WEB_PROJECT" apps/web '"nextjs"')"
  printf 'ORG_ID=%s\nAPI_ID=%s\nWEB_ID=%s\n' "$ORG_ID" "$API_ID" "$WEB_ID" > "$IDS_FILE"
  echo "api project: $API_ID"; echo "web project: $WEB_ID"
  echo "api domains:"; vapi GET "/v9/projects/$API_ID/domains" | jget 'j.domains.map(d=>"  https://"+d.name).join("\n")'; echo
  echo "web domains:"; vapi GET "/v9/projects/$WEB_ID/domains" | jget 'j.domains.map(d=>"  https://"+d.name).join("\n")'; echo
  echo "If these differ from API_ORIGIN / WEB_URL in $ENV_FILE, fix them and re-run: ./deploy.sh env"
  cmd_env
  cmd_migrate
  cmd_seed
  echo "Init done. Add the Google redirect URI, then run: ./deploy.sh deploy"
  echo "  Redirect URI: $WEB_URL/api/auth/google/callback"
}

deploy_one() { # id label
  echo ">> deploying $2"
  rm -rf .vercel
  vc "$1" pull --yes --environment=production
  vc "$1" build --prod
  vc "$1" deploy --prebuilt --prod
  rm -rf .vercel
}

cmd_deploy() {
  cmd_check
  [ -n "${API_ID:-}" ] || die "run ./deploy.sh init first"
  cmd_migrate
  deploy_one "$API_ID" api
  echo ">> API readiness"
  curl -fsS --retry 5 --retry-delay 3 "$API_ORIGIN/ready" && echo
  deploy_one "$WEB_ID" web
  echo ">> web smoke"
  curl -fsSI --retry 5 --retry-delay 3 "$WEB_URL/" | head -1
  echo "Deployed: $WEB_URL"
}

cmd_secrets() {
  need gh "(https://cli.github.com)"
  [ -n "${API_ID:-}" ] || die "run ./deploy.sh init first"
  gh secret set VERCEL_TOKEN --body "$VERCEL_TOKEN"
  gh secret set VERCEL_ORG_ID --body "$ORG_ID"
  gh secret set VERCEL_API_PROJECT_ID --body "$API_ID"
  gh secret set VERCEL_WEB_PROJECT_ID --body "$WEB_ID"
  gh secret set DATABASE_DIRECT_URL --body "$DIRECT_URL"
  gh variable set API_URL --body "$API_ORIGIN"
  gh variable set WEB_URL --body "$WEB_URL"
  echo "GitHub secrets and variables set."
}

case "${1:-}" in
  check)   cmd_check ;;
  init)    cmd_init ;;
  env)     resolve_org; cmd_env ;;
  migrate) cmd_migrate ;;
  seed)    cmd_seed ;;
  deploy)  cmd_deploy ;;
  secrets) cmd_secrets ;;
  *) sed -n '2,11p' "$0"; exit 1 ;;
esac

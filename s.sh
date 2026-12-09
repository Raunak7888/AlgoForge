#!/usr/bin/env bash
# apply-deploy.sh - applies every code/config change needed to deploy AlgoForge
# on Vercel (api + web) + Neon + Upstash + GitHub Actions.
# Run from the repo root:  bash apply-deploy.sh [--verify]
set -euo pipefail

# Self-heal CRLF (Windows): heredoc contents must be LF.
if grep -q $'\r' "$0" 2>/dev/null; then
  sed -i 's/\r$//' "$0"
  exec bash "$0" "$@"
fi

[ -f pnpm-workspace.yaml ] && [ -d apps/api ] && [ -d apps/web ] \
  || { echo "Run this from the AlgoForge repo root."; exit 1; }
command -v node >/dev/null || { echo "node is required"; exit 1; }

BK=".deploy-backup"
mkdir -p "$BK"

backup() { # file
  [ -f "$1" ] || return 0
  mkdir -p "$BK/$(dirname "$1")"
  [ -f "$BK/$1" ] || cp "$1" "$BK/$1"
}

write_file() { # path  (content on stdin)
  local p="$1"
  mkdir -p "$(dirname "$p")"
  backup "$p"
  cat > "$p"
  echo "  wrote   $p"
}

echo ">> 1/7 patch existing files"

# ---- packages/db/prisma/schema.prisma: Lambda engine binary ----
backup packages/db/prisma/schema.prisma
node - packages/db/prisma/schema.prisma <<'JS'
const fs = require("fs");
const f = process.argv[2];
let s = fs.readFileSync(f, "utf8");
if (s.includes("binaryTargets")) { console.log("  skip    schema.prisma (already patched)"); process.exit(0); }
const eol = s.includes("\r\n") ? "\r\n" : "\n";
const re = /generator client \{[^}]*\}/;
if (!re.test(s)) { console.error("  ERROR   generator client block not found"); process.exit(1); }
const block = ["generator client {", '  provider      = "prisma-client-js"', '  binaryTargets = ["native", "rhel-openssl-3.0.x"]', "}"].join(eol);
fs.writeFileSync(f, s.replace(re, block));
console.log("  patched schema.prisma");
JS

# ---- apps/api/tsup.config.ts: second entry ----
backup apps/api/tsup.config.ts
node - apps/api/tsup.config.ts <<'JS'
const fs = require("fs");
const f = process.argv[2];
let s = fs.readFileSync(f, "utf8");
if (s.includes("src/vercel.ts")) { console.log("  skip    tsup.config.ts (already patched)"); process.exit(0); }
const from = 'entry: ["src/server.ts"],';
if (!s.includes(from)) { console.error("  ERROR   tsup entry line not found"); process.exit(1); }
fs.writeFileSync(f, s.replace(from, 'entry: ["src/server.ts", "src/vercel.ts"],'));
console.log("  patched tsup.config.ts");
JS

# ---- apps/api/src/app.ts: cron router ----
backup apps/api/src/app.ts
node - apps/api/src/app.ts <<'JS'
const fs = require("fs");
const f = process.argv[2];
let s = fs.readFileSync(f, "utf8");
if (s.includes("cronRouter")) { console.log("  skip    app.ts (already patched)"); process.exit(0); }
const eol = s.includes("\r\n") ? "\r\n" : "\n";
const imp = 'import draftRouter from "./routes/drafts";';
const mount = "app.use(notFoundHandler);";
if (!s.includes(imp) || !s.includes(mount)) { console.error("  ERROR   anchors not found in app.ts"); process.exit(1); }
s = s.replace(imp, imp + eol + 'import cronRouter from "./routes/cron";');
s = s.replace(mount, '// Vercel Cron target (guarded by CRON_SECRET).' + eol + 'app.use("/api/internal/cron", cronRouter);' + eol + eol + mount);
fs.writeFileSync(f, s);
console.log("  patched app.ts");
JS

# ---- apps/api/src/config/redis.ts: recreate dead client ----
backup apps/api/src/config/redis.ts
node - apps/api/src/config/redis.ts <<'JS'
const fs = require("fs");
const f = process.argv[2];
let s = fs.readFileSync(f, "utf8");
if (s.includes('_client.status === "end"')) { console.log("  skip    redis.ts (already patched)"); process.exit(0); }
const eol = s.includes("\r\n") ? "\r\n" : "\n";
const re = /export function getRedisClient\(\): Redis \{(\r?\n)/;
if (!re.test(s)) { console.error("  ERROR   getRedisClient not found"); process.exit(1); }
const guard = [
  "  // After ioredis gives up retrying (status \"end\") the client never recovers: recreate it.",
  '  if (_client && _client.status === "end") {',
  "    _client = null;",
  "    _healthy = false;",
  "  }",
].join(eol);
fs.writeFileSync(f, s.replace(re, (m) => m + guard + eol));
console.log("  patched redis.ts");
JS

# ---- engines: Vercel only accepts a major version ----
for pj in apps/api/package.json apps/web/package.json; do
  backup "$pj"
  node - "$pj" <<'JS'
const fs = require("fs");
const f = process.argv[2];
const raw = fs.readFileSync(f, "utf8");
const eol = raw.includes("\r\n") ? "\r\n" : "\n";
const j = JSON.parse(raw);
if (j.engines && j.engines.node === "24.x") { console.log("  skip    " + f + " (engines ok)"); process.exit(0); }
j.engines = { ...(j.engines || {}), node: "24.x" };
fs.writeFileSync(f, JSON.stringify(j, null, 2).replace(/\n/g, eol) + eol);
console.log("  patched " + f + " (engines.node = 24.x)");
JS
done

# ---- .gitignore ----
backup .gitignore
touch .gitignore
for line in ".vercel" ".deploy" ".deploy-backup" "deploy-dump.txt" ".env.deploy"; do
  if ! grep -qxF "$line" .gitignore 2>/dev/null; then
    [ -n "$(tail -c1 .gitignore 2>/dev/null)" ] && echo >> .gitignore
    echo "$line" >> .gitignore
    echo "  ignore  $line"
  fi
done

echo ">> 2/7 API serverless entry"

write_file apps/api/src/vercel.ts <<'__EOF__'
import { app } from "./app";
import { connectRedis } from "./config/redis";

// Serverless entry: no listen(), no timers. Redis is optional (non-fatal).
connectRedis().catch((err) =>
  console.warn("[Redis] connect failed:", err instanceof Error ? err.message : err),
);

export default app;
__EOF__

write_file apps/api/api/index.js <<'__EOF__'
process.env.NODE_ENV ??= "production";
const mod = require("../dist/vercel.js");
module.exports = mod.default ?? mod;
__EOF__

write_file apps/api/public/robots.txt <<'__EOF__'
User-agent: *
Disallow: /
__EOF__

write_file apps/api/src/routes/cron.ts <<'__EOF__'
import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { cleanupSessions } from "../services/session-cleanup.service";

const router = Router();

// Vercel Cron sends: Authorization: Bearer <CRON_SECRET>
router.get("/session-cleanup", async (req, res, next) => {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok =
    secret.length > 0 &&
    given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) {
    res.status(401).json({ status: "unauthorized" });
    return;
  }
  try {
    res.json({ deleted: await cleanupSessions() });
  } catch (err) {
    next(err);
  }
});

export default router;
__EOF__

echo ">> 3/7 Vercel project config"

write_file apps/api/vercel.json <<'__EOF__'
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": null,
  "installCommand": "cd ../.. && pnpm install --frozen-lockfile",
  "buildCommand": "cd ../.. && pnpm --filter @algoforge/db generate && pnpm --filter api build",
  "outputDirectory": "public",
  "git": { "deploymentEnabled": false },
  "functions": { "api/index.js": { "maxDuration": 60, "includeFiles": "dist/**" } },
  "rewrites": [{ "source": "/(.*)", "destination": "/api" }],
  "crons": [{ "path": "/api/internal/cron/session-cleanup", "schedule": "0 3 * * *" }]
}
__EOF__

write_file apps/web/vercel.json <<'__EOF__'
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "installCommand": "cd ../.. && pnpm install --frozen-lockfile",
  "git": { "deploymentEnabled": false }
}
__EOF__

echo ">> 4/7 GitHub Actions deploy workflow"

write_file .github/workflows/deploy.yml <<'__EOF__'
name: Deploy

on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
  workflow_dispatch:

concurrency:
  group: deploy-production
  cancel-in-progress: false

permissions:
  contents: read

env:
  VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}

jobs:
  migrate:
    if: github.event_name == 'workflow_dispatch' || github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.workflow_run.head_sha || github.sha }}
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm db:migrate:deploy
        env:
          DATABASE_URL: ${{ secrets.DATABASE_DIRECT_URL }}

  deploy-api:
    needs: migrate
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      VERCEL_PROJECT_ID: ${{ secrets.VERCEL_API_PROJECT_ID }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.workflow_run.head_sha || github.sha }}
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: npm i -g vercel@latest
      - run: vercel pull --yes --environment=production --token=${{ secrets.VERCEL_TOKEN }}
      - run: vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
      - run: vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
      - name: API readiness
        run: curl -fsS --retry 6 --retry-delay 5 "${{ vars.API_URL }}/ready"

  deploy-web:
    needs: deploy-api
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      VERCEL_PROJECT_ID: ${{ secrets.VERCEL_WEB_PROJECT_ID }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.workflow_run.head_sha || github.sha }}
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: npm i -g vercel@latest
      - run: vercel pull --yes --environment=production --token=${{ secrets.VERCEL_TOKEN }}
      - run: vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
      - run: vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
      - name: Web smoke
        run: curl -fsSI --retry 6 --retry-delay 5 "${{ vars.WEB_URL }}/" | head -1
__EOF__

echo ">> 5/7 .env.deploy template"

if [ -f .env.deploy ]; then
  echo "  skip    .env.deploy (already exists, not touched)"
else
cat > .env.deploy <<'__EOF__'
# --- Vercel ---
VERCEL_TOKEN=            # vercel.com/account/tokens
VERCEL_TEAM_ID=          # leave empty for a personal (Hobby) account

# --- Public URLs (no trailing slash) ---
WEB_URL=https://algoforge-web.vercel.app
API_ORIGIN=https://algoforge-api.vercel.app

# --- Neon ---
# pooled: host contains -pooler, with the pgbouncer params
DATABASE_URL=postgresql://USER:PASS@ep-xxx-pooler.REGION.aws.neon.tech/DB?sslmode=require&pgbouncer=true&connect_timeout=15&connection_limit=5
# direct: no -pooler, used only for migrate and seed
DIRECT_URL=postgresql://USER:PASS@ep-xxx.REGION.aws.neon.tech/DB?sslmode=require

# --- Upstash ---
REDIS_URL=rediss://default:PASS@xxx.upstash.io:6379

# --- Secrets (generate: openssl rand -hex 32) ---
JWT_ACCESS_SECRET=
JWT_REFRESH_SECRET=
CRON_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GEMINI_API_KEY=
AI_MODEL=

# --- Optional tunables: uncomment to override defaults ---
# AUTH_ISSUER=algoforge-api
# AUTH_AUDIENCE=algoforge-web
# ACCESS_TOKEN_TTL_MINUTES=15
# REFRESH_TOKEN_TTL_DAYS=30
# AI_ANALYSIS_PER_DAY=30
# AI_ASSISTANT_PER_DAY=100
# AI_VISUALIZE_PER_DAY=30
# CATALOG_RATE_LIMIT_PER_MINUTE=120
# REDIS_CACHE_TTL_SECONDS=3600
__EOF__
  echo "  wrote   .env.deploy (fill it in)"
fi

echo ">> 6/7 deploy.sh"

write_file deploy.sh <<'__EOF__'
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
__EOF__
chmod +x deploy.sh 2>/dev/null || true

echo ">> 7/7 verify"
if [ "${1:-}" = "--verify" ]; then
  pnpm install --frozen-lockfile
  pnpm --filter @algoforge/db generate
  pnpm --filter api typecheck
  pnpm --filter api lint
  pnpm --filter api build
  [ -f apps/api/dist/vercel.js ] && echo "  OK      apps/api/dist/vercel.js built" || { echo "  ERROR   dist/vercel.js missing"; exit 1; }
else
  echo "  skipped (run: bash apply-deploy.sh --verify)"
fi

cat <<'__DONE__'

Done. Backups of every modified file are in .deploy-backup/.

Next:
  1. git status && git diff        # review
  2. bash apply-deploy.sh --verify # typecheck + lint + build the API bundle
  3. fill in .env.deploy
  4. npm i -g vercel
  5. ./deploy.sh check && ./deploy.sh init
  6. add Google redirect URI: <WEB_URL>/api/auth/google/callback
  7. ./deploy.sh deploy
  8. ./deploy.sh secrets            # then every push to main deploys via Actions
__DONE__
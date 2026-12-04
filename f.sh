#!/usr/bin/env bash
# collect-r10.sh — R10 Stage 1: inspection only.
# Generates r10-code-dump.txt in the repo root. Does NOT modify source files.
set -Eeuo pipefail

# ---------- 0. Locate and verify repo root ----------
if ROOT="$(git rev-parse --show-toplevel 2>/dev/null)"; then
  :
else
  ROOT="$(pwd)"
fi
cd "$ROOT"

if [[ ! -f pnpm-workspace.yaml || ! -d apps/api || ! -d apps/web || ! -d packages/contracts ]]; then
  echo "ERROR: run this from the AlgoForge repo root (expected pnpm-workspace.yaml, apps/api, apps/web, packages/contracts)." >&2
  exit 1
fi

OUT="$ROOT/r10-code-dump.txt"
MAX_BYTES=200000          # per-file cap
MISSING=()
: > "$OUT"

say()  { printf '%s\n' "$*" >> "$OUT"; }
hdr()  { say ""; say "################################################################"; say "# $*"; say "################################################################"; }

is_secret_path() {
  case "$1" in
    */.env|.env|*/.env.local|*/.env.*.local|*/.env.production|*/.env.development) return 0 ;;
    *) return 1 ;;
  esac
}

# List tracked + untracked-not-ignored files (safe discovery, honors .gitignore).
list_files() {
  if git rev-parse --git-dir >/dev/null 2>&1; then
    git ls-files -co --exclude-standard
  else
    find . -type f \
      -not -path '*/node_modules/*' -not -path '*/.next/*' -not -path '*/dist/*' \
      -not -path '*/coverage/*' -not -path '*/.git/*' | sed 's|^\./||'
  fi
}
ALL_FILES="$(list_files | grep -Ev '(^|/)(node_modules|\.next|dist|coverage|\.turbo)/|pnpm-lock\.yaml$|tsbuildinfo$|\.(png|jpg|jpeg|gif|mp4|ico|woff2?|svg)$|r10-code-dump\.txt$' || true)"

dump_file() {
  local f="$1"
  if is_secret_path "$f"; then say "--- SKIPPED (secret file): $f"; return; fi
  if [[ ! -f "$f" ]]; then MISSING+=("$f"); say "--- MISSING: $f"; return; fi
  local size; size=$(wc -c < "$f" | tr -d ' ')
  say ""; say "===== FILE: $f ($size bytes) ====="
  if (( size > MAX_BYTES )); then
    head -c "$MAX_BYTES" "$f" >> "$OUT"; say ""; say "...[TRUNCATED at $MAX_BYTES bytes]"
  else
    cat "$f" >> "$OUT"
  fi
  say ""; say "===== END FILE: $f ====="
}

# dump files whose path matches an ERE
dump_match() {
  local pattern="$1" found=0 f
  while IFS= read -r f; do
    [[ -z "$f" ]] && continue
    found=1; dump_file "$f"
  done < <(printf '%s\n' "$ALL_FILES" | grep -E "$pattern" || true)
  if (( found == 0 )); then MISSING+=("(pattern) $pattern"); say "--- NO FILES MATCH: $pattern"; fi
}

W="apps/web/src"
A="apps/api/src"

# ---------- Header ----------
hdr "R10 CODE DUMP"
say "Generated: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
say "Root: $ROOT"
say "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo n/a)"
say "HEAD: $(git rev-parse --short HEAD 2>/dev/null || echo n/a)"
say "Node: $(node -v 2>/dev/null || echo n/a)  pnpm: $(pnpm -v 2>/dev/null || echo n/a)"
say "Working tree status:"
git status --short 2>/dev/null >> "$OUT" || say "(not a git repo)"

# ---------- 1. Tree ----------
hdr "1. RELEVANT REPOSITORY TREE"
printf '%s\n' "$ALL_FILES" | sort >> "$OUT"

# ---------- 2. Package scripts / workspace ----------
hdr "2. PACKAGE SCRIPTS AND WORKSPACE"
for f in package.json pnpm-workspace.yaml .nvmrc .github/workflows/ci.yml \
         apps/web/package.json apps/api/package.json packages/contracts/package.json \
         packages/db/package.json packages/visualizer-core/package.json \
         apps/web/next.config.ts apps/web/vitest.config.ts apps/api/vitest.config.ts; do
  dump_file "$f"
done

# ---------- 3. Next.js app: routes, layout, shell, metadata ----------
hdr "3. NEXT.JS APP — ROUTES, LAYOUT, SHELL, SITE CONFIG"
dump_match "^$W/app/algos/"
for f in "$W/app/layout.tsx" "$W/app/page.tsx" "$W/app/globals.css" \
         "$W/app/error.tsx" "$W/app/not-found.tsx" "$W/app/loading.tsx" "$W/app/global-error.tsx" \
         "$W/app/sitemap.ts" "$W/app/robots.ts" \
         "$W/components/site/PageShell.tsx" "$W/lib/site.ts" "$W/lib/productFacts.ts" \
         "$W/lib/types.ts" "$W/lib/utils.ts" "$W/lib/fonts.ts"; do
  dump_file "$f"
done
dump_match "^$W/app/(learn|admin|s|privacy|terms)/"

# ---------- 4. API client, query, hydration ----------
hdr "4. WEB API CLIENT, REACT QUERY, HYDRATION"
dump_match "^$W/lib/api/"
dump_match "^$W/lib/query/"
dump_match "^$W/lib/search/"
dump_match "^$W/hooks/"

# ---------- 5. Visualizer architecture ----------
hdr "5. VISUALIZER — ENGINE, STORE, UI, CANVAS, SHARED VIEW"
dump_match "^$W/components/visualizers/engine/"
dump_match "^$W/components/visualizers/canvas/"
dump_match "^$W/components/visualizers/ui/"
dump_file "$W/components/share/SharedView.tsx"
dump_file "$W/lib/share/target.ts"
dump_file "$W/components/visualizers/core/index.ts"
dump_file "$W/components/visualizers/core/types.ts"
dump_file "$W/components/visualizers/script/index.ts"
dump_file "$W/components/visualizers/script/compile.ts"
dump_file "$W/components/visualizers/script/storage.ts"
dump_file "$W/lib/workspace/VisualizerApi.ts"
dump_file "$W/lib/workspace/store.ts"

# ---------- 6. Forge (R4–R6) ----------
hdr "6. FORGE — SANDBOX, STORE, INPUTS, RERUN"
dump_match "^$W/lib/forge/"
dump_match "^packages/visualizer-core/src/forge/(index|types|limits|script|validate-entries)\.ts$"
dump_match "^packages/contracts/src/forge(-inputs)?(\.test)?\.ts$"
dump_match "^$A/services/forge/"
dump_file "$A/services/forge-generate.service.ts"
dump_file "$A/prompts/forge.prompt.ts"

# ---------- 7. Complexity charts ----------
hdr "7. COMPLEXITY CHARTS"
dump_file "$W/components/DashBoard/Analysis.tsx"
dump_file "$W/components/DashBoard/Markdown.tsx"
dump_file "$W/lib/complexity.ts"
dump_match "^$W/components/visualizers/[a-z]+/complexity\.ts$"
dump_file "$W/lib/markdown/markdown.ts"
say ""; say "--- chart dependency / dynamic import usage:"
grep -RnE "recharts|next/dynamic|dynamic\(" "$W" --include=*.ts --include=*.tsx 2>/dev/null >> "$OUT" || say "(none)"

# ---------- 8. Algorithm API: contracts, routes, services, repo, serializers ----------
hdr "8. ALGORITHM API — CONTRACTS, ROUTES, SERVICES, REPOSITORY, SERIALIZERS"
for f in packages/contracts/src/algorithms.ts packages/contracts/src/categories.ts \
         packages/contracts/src/search.ts packages/contracts/src/common.ts \
         packages/contracts/src/errors.ts packages/contracts/src/registry.ts \
         packages/contracts/src/routes.ts packages/contracts/src/limits.ts \
         packages/contracts/src/openapi.ts packages/contracts/src/index.ts \
         packages/contracts/src/paths.ts packages/contracts/src/algorithm-content.test.ts \
         packages/contracts/src/capabilities.ts; do
  dump_file "$f"
done
for f in "$A/app.ts" "$A/config/env.ts" "$A/config/redis.ts" \
         "$A/routes/algorithm.ts" "$A/routes/category.ts" "$A/routes/search.ts" \
         "$A/routes/health.ts" "$A/routes/openapi.ts" \
         "$A/controllers/algorithm.controller.ts" "$A/controllers/category.controller.ts" \
         "$A/controllers/search.controller.ts" \
         "$A/services/algorithm.service.ts" "$A/services/category.service.ts" \
         "$A/services/search.service.ts" \
         "$A/repositories/algorithm.repository.ts" "$A/repositories/category.repository.ts" \
         "$A/serializers/algorithm.ts" "$A/serializers/algorithm.content.test.ts" \
         "$A/validation/algorithm.ts" "$A/validation/category.ts" "$A/validation/common.ts" \
         "$A/utils/async-handler.ts" "$A/utils/app-error.ts" "$A/utils/pagination.ts" \
         "$A/types/algorithm.types.ts"; do
  dump_file "$f"
done
dump_match "^$A/services/algorithm/"
dump_match "^$A/services/lib/(layered-cache|cache-version|lru\.cache|redis\.cache|share-cache)\.ts$"

# ---------- 9. Rate limiting ----------
hdr "9. RATE LIMITING"
dump_file "$A/middleware/rate-limit.ts"
dump_file "$A/routes/search.ts"
say ""; say "--- rateLimiter / generalRateLimiter usages:"
grep -RnE "generalRateLimiter|rateLimit\(|rate-limit|scope:" "$A" --include=*.ts 2>/dev/null >> "$OUT" || say "(none)"
dump_match "^$A/.*rate-limit.*\.test\.ts$"

# ---------- 10. Prisma / DB ----------
hdr "10. PRISMA SCHEMA, MIGRATIONS, SEED, CATALOG"
for f in packages/db/prisma/schema.prisma packages/db/prisma/seed.ts \
         packages/db/prisma/verify-catalog.ts packages/db/prisma/catalog/index.ts \
         packages/db/prisma/catalog/types.ts packages/db/prisma/catalog/categories.ts \
         packages/db/prisma/catalog/cli.ts packages/db/prisma/catalog/seed-catalog.ts \
         packages/db/prisma/catalog/verify.ts packages/db/prisma/migrations/migration_lock.toml \
         packages/db/src/index.ts; do
  dump_file "$f"
done
say ""; say "--- migration state (directories):"
ls -1 packages/db/prisma/migrations 2>/dev/null >> "$OUT" || say "(none)"
# latest 3 migrations in full
for d in $(ls -1d packages/db/prisma/migrations/*/ 2>/dev/null | sort | tail -3); do
  dump_file "${d}migration.sql"
done
say ""; say "--- catalog entry file list:"
printf '%s\n' "$ALL_FILES" | grep -E '^packages/db/prisma/catalog/' >> "$OUT" || true
dump_file "packages/db/prisma/catalog/binary-search.ts"   # sample entry shape
dump_match "^$A/catalog/.*\.test\.ts$"
dump_match "^$A/(catalog-seed|db-schema|r8-migration)\.smoke\.test\.ts$"

# ---------- 11. Visualizer-core pieces used by library ----------
hdr "11. VISUALIZER-CORE EXPORTS AND CATALOG SCRIPTS"
dump_file packages/visualizer-core/src/index.ts
dump_match "^packages/visualizer-core/src/catalog-scripts/"
dump_file packages/visualizer-core/src/analyze.ts

# ---------- 12. Existence checks for learning paths / progress / R9 / R6 ----------
hdr "12. R10 PREREQUISITE AND EXISTENCE CHECKS"
check() { # label, command
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then say "[FOUND]   $label"; else say "[MISSING] $label"; fi
}
check "Prisma model LearningPath"           grep -q "model LearningPath" packages/db/prisma/schema.prisma
check "Prisma model LearningPathItem"       grep -q "model LearningPathItem" packages/db/prisma/schema.prisma
check "Prisma model UserAlgorithmProgress"  grep -q "model UserAlgorithmProgress" packages/db/prisma/schema.prisma
check "Algorithm.content column (R9)"       grep -qE "content +Json" packages/db/prisma/schema.prisma
check "Algorithm.forgeCode column"          grep -q "forgeCode" packages/db/prisma/schema.prisma
check "Algorithm.inputSpec column"          grep -q "inputSpec" packages/db/prisma/schema.prisma
check "Algorithm.defaultInputs column"      grep -q "defaultInputs" packages/db/prisma/schema.prisma
check "contracts/src/paths.ts"              test -f packages/contracts/src/paths.ts
check "routes/paths.ts"                     test -f "$A/routes/paths.ts"
check "web InputPanel (R6)"                 test -f "$W/components/visualizers/ui/InputPanel.tsx"
check "web forge store (R6)"                test -f "$W/lib/forge/store.ts"
check "web forge sandbox (R4)"              test -f "$W/lib/forge/sandbox.ts"
check "showVisualize prop (R2-T6)"          grep -rqE "showVisualize" "$W/components/visualizers/ui"
check "loadScriptText in store (R2-T1)"     grep -rq "loadScriptText" "$W/components/visualizers/engine"
check "createVisualizer exported"           grep -rq "createVisualizer" "$W/components/visualizers/engine"
check "app/sitemap.ts"                      test -f "$W/app/sitemap.ts"
check "app/robots.ts"                       test -f "$W/app/robots.ts"
check "app/learn"                           test -d "$W/app/learn"
check "app/algos/compare"                   test -d "$W/app/algos/compare"
check "HydrationBoundary used"              grep -rq "HydrationBoundary" "$W"
check "ALGO_CACHE_NAMESPACE defined"        grep -rq "ALGO_CACHE_NAMESPACE" "$A"
check "layeredCache used"                   grep -rq "layeredCache" "$A"
check "API_URL referenced in web"           grep -rqE "API_URL" "$W" apps/web/next.config.ts

say ""; say "--- 'use client' status of key web pages:"
for f in "$W/app/algos/page.tsx" "$W/app/algos/[slug]/page.tsx" "$W/components/site/PageShell.tsx" \
         "$W/components/DashBoard/Analysis.tsx"; do
  if [[ -f "$f" ]]; then
    if head -5 "$f" | grep -qE "^['\"]use client['\"]"; then say "CLIENT  $f"; else say "SERVER  $f"; fi
  else
    say "MISSING $f"
  fi
done

say ""; say "--- usages of API_URL / revalidate / generateMetadata in web:"
grep -RnE "API_URL|revalidate|generateMetadata|generateStaticParams" "$W" apps/web/next.config.ts \
  --include=*.ts --include=*.tsx 2>/dev/null >> "$OUT" || say "(none)"

say ""; say "--- docs directory:"
ls -1 docs 2>/dev/null >> "$OUT" || say "(no docs/ directory)"

# ---------- 13. Existing tests ----------
hdr "13. EXISTING TEST FILES (list)"
printf '%s\n' "$ALL_FILES" | grep -E '\.(test|spec)\.(ts|tsx)$' >> "$OUT" || say "(none)"

# ---------- 14. Missing items + architecture summary ----------
hdr "14. MISSING PATHS REPORTED BY COLLECTOR"
if (( ${#MISSING[@]} )); then printf '%s\n' "${MISSING[@]}" >> "$OUT"; else say "(none)"; fi

hdr "15. ARCHITECTURE SUMMARY (auto-generated facts; review manually)"
say "- Monorepo: pnpm workspaces (apps/api, apps/web, packages/{analysis,contracts,db,visualizer-core})."
say "- Prerequisite checks are in section 12; any [MISSING] item is a blocker or must be created in R10."
say "- Server vs client status of /algos pages: see 'use client' status in section 12."
say "- Cache pattern reference: grep ALGO_CACHE_NAMESPACE / layeredCache in section 12 and the services/algorithm dump."
say "- Rate-limit scopes: see section 9 (search.ts shares scope 'catalog' per blueprint finding F16)."

# ---------- Verify ----------
if [[ ! -s "$OUT" ]]; then echo "ERROR: dump is empty." >&2; exit 1; fi
LINES=$(wc -l < "$OUT" | tr -d ' ')
BYTES=$(wc -c < "$OUT" | tr -d ' ')
echo "OK: $OUT written ($LINES lines, $BYTES bytes)."
echo "Missing paths/patterns: ${#MISSING[@]}"
echo "Source files were not modified. STOP here and review the dump."
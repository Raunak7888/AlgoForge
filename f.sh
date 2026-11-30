#!/usr/bin/env bash
# collect-r5.sh : Stage A. Read-only collector for R5 (ForgeCode generation).
# Run from the repo root (Git Bash OK). Writes r5-code-dump.txt. Never modifies source.
set -Eeuo pipefail

if [[ ! -f package.json || ! -f pnpm-workspace.yaml || ! -d packages/contracts || ! -d apps/api || ! -d apps/web ]]; then
  echo "ERROR: run this from the AlgoForge repo root." >&2
  exit 1
fi

OUT="r5-code-dump.txt"
MISSING_LIST="$(mktemp)"
MAX_BYTES=250000
: > "$OUT"
: > "$MISSING_LIST"

section() { printf '\n\n########## %s ##########\n' "$1" >> "$OUT"; }

dump_file() {
  local f="$1"
  if [[ ! -f "$f" ]]; then
    echo "$f" >> "$MISSING_LIST"
    return 0
  fi
  local size
  size=$(wc -c < "$f" | tr -d ' ')
  {
    printf '\n===== FILE: %s (%s bytes) =====\n' "$f" "$size"
    if (( size > MAX_BYTES )); then
      echo "[TRUNCATED: file larger than ${MAX_BYTES} bytes, first 400 lines shown]"
      head -n 400 "$f"
    else
      cat "$f"
    fi
    printf '\n===== END FILE: %s =====\n' "$f"
  } >> "$OUT"
}

# Dump every file under a directory matching ts/tsx/sql/json/prisma, excluding junk.
dump_dir() {
  local d="$1"
  if [[ ! -d "$d" ]]; then
    echo "$d/ (directory)" >> "$MISSING_LIST"
    return 0
  fi
  while IFS= read -r f; do
    dump_file "$f"
  done < <(find "$d" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.sql' -o -name '*.prisma' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.json' \) \
    -not -path '*/node_modules/*' -not -path '*/.next/*' -not -path '*/dist/*' -not -path '*/coverage/*' \
    -not -name '*.tsbuildinfo' -not -name 'package.json.bak' | sort)
}

run_cmd() {
  { printf '\n$ %s\n' "$*"; "$@" 2>&1 || echo "[command exited non-zero]"; } >> "$OUT"
}

grep_repo() {
  local label="$1"; shift
  {
    printf '\n--- grep: %s ---\n' "$label"
    grep -rnE "$@" apps packages \
      --include='*.ts' --include='*.tsx' --include='*.prisma' --include='*.sql' \
      --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist --exclude-dir=coverage 2>/dev/null || echo "(no matches)"
  } >> "$OUT"
}

########## 0. Git / environment ##########
section "0. GIT STATE AND ENVIRONMENT"
run_cmd git status --short
run_cmd git log --oneline -n 15
run_cmd git branch --show-current
run_cmd node --version
run_cmd pnpm --version

########## 1. Workspace / package configs ##########
section "1. WORKSPACE AND PACKAGE CONFIGS"
for f in package.json pnpm-workspace.yaml .npmrc .nvmrc .pnpmfile.cjs .gitignore docker-compose.yml .github/workflows/ci.yml \
  apps/api/package.json apps/api/tsconfig.json apps/api/tsup.config.ts apps/api/vitest.config.ts apps/api/eslint.config.mjs apps/api/.env.example \
  apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts apps/web/eslint.config.mjs apps/web/next.config.ts \
  packages/contracts/package.json packages/contracts/tsconfig.json \
  packages/db/package.json packages/db/tsconfig.json packages/db/src/index.ts \
  packages/visualizer-core/package.json packages/visualizer-core/tsconfig.json packages/visualizer-core/vitest.config.ts \
  packages/analysis/package.json; do
  dump_file "$f"
done

section "1b. ACORN / DEPENDENCY CHECK"
grep -n '"acorn' package.json apps/api/package.json apps/web/package.json packages/*/package.json 2>/dev/null >> "$OUT" || echo "(acorn not declared in any package.json)" >> "$OUT"
{ echo '--- acorn entries in pnpm-lock.yaml (first 10) ---'; grep -nE '^\s+(/)?acorn@|acorn:' pnpm-lock.yaml 2>/dev/null | head -n 10 || echo "(none)"; } >> "$OUT"

########## 2. Contracts ##########
section "2. CONTRACTS (all non-test sources + visualization tests)"
for f in packages/contracts/src/*.ts; do
  case "$f" in *.test.ts) continue ;; esac
  dump_file "$f"
done
dump_file packages/contracts/src/visualizations.test.ts
dump_file packages/contracts/src/smoke.test.ts

########## 3. Prisma / DB ##########
section "3. PRISMA SCHEMA AND MIGRATIONS"
dump_file packages/db/prisma/schema.prisma
dump_file packages/db/prisma/migrations/migration_lock.toml
dump_dir packages/db/prisma/migrations
dump_file packages/db/prisma/seed.ts
dump_file packages/db/prisma/verify-phase5.ts
run_cmd ls -1 packages/db/prisma/migrations

########## 4. API: existing visualization generation flow ##########
section "4. API: VISUALIZATION GENERATION FLOW"
for f in \
  apps/api/src/prompts/visualize.prompt.ts apps/api/src/prompts/visualize.prompt.test.ts \
  apps/api/src/prompts/analysis.prompt.ts apps/api/src/prompts/assistant.prompt.ts \
  apps/api/src/services/visualization-generate.service.ts apps/api/src/services/visualization-generate.service.test.ts \
  apps/api/src/services/visualization.service.ts apps/api/src/services/script.service.ts apps/api/src/services/script.service.test.ts \
  apps/api/src/repositories/visualization.repository.ts apps/api/src/serializers/visualization.ts \
  apps/api/src/controllers/visualization.controller.ts apps/api/src/routes/visualizations.ts \
  apps/api/src/validation/visualization.ts apps/api/src/validation/common.ts apps/api/src/validation/code-limits.test.ts \
  apps/api/src/test-fixtures/scripts.ts apps/api/scripts/eval-visualize.ts; do
  dump_file "$f"
done

########## 5. API: AI provider, quota, usage, cache ##########
section "5. API: AI PROVIDER, QUOTA, USAGE, CACHE"
for f in \
  apps/api/src/services/ai.service.ts apps/api/src/services/ai-usage.service.ts apps/api/src/repositories/ai-usage.repository.ts \
  apps/api/src/services/quota.service.ts \
  apps/api/src/services/providers/ai-provider.ts apps/api/src/services/providers/gemini.provider.ts \
  apps/api/src/services/providers/gemini-messages.ts apps/api/src/services/providers/provider-factory.ts \
  apps/api/src/services/providers/provider-factory.test.ts \
  apps/api/src/services/lib/ai-output.ts apps/api/src/services/lib/ai-output.test.ts \
  apps/api/src/services/lib/layered-cache.ts apps/api/src/services/lib/cache-version.ts \
  apps/api/src/services/lib/lru.cache.ts apps/api/src/services/lib/redis.cache.ts \
  apps/api/src/utils/ai-cache-keys.ts apps/api/src/utils/app-error.ts apps/api/src/utils/async-handler.ts \
  apps/api/src/utils/capabilities.ts apps/api/src/services/capabilities.service.ts \
  apps/api/src/config/env.ts apps/api/src/middleware/rate-limit.ts apps/api/src/middleware/error-handler.ts \
  apps/api/src/app.ts apps/api/src/routes/openapi.ts apps/api/src/ai/context-builder.ts; do
  dump_file "$f"
done

########## 6. API: share / public serialization ##########
section "6. API: SHARE AND PUBLIC SERIALIZATION"
for f in \
  apps/api/src/services/share.service.ts apps/api/src/services/public-share.service.ts apps/api/src/services/lib/share-cache.ts \
  apps/api/src/repositories/share.repository.ts apps/api/src/serializers/share.ts \
  apps/api/src/controllers/share.controller.ts apps/api/src/routes/share.ts apps/api/src/routes/shares.ts \
  apps/api/src/validation/share.ts \
  apps/api/src/services/algorithm/viz.service.ts apps/api/src/serializers/algorithm.ts; do
  dump_file "$f"
done

########## 7. visualizer-core: R3 reference + R4 forge runtime ##########
section "7. VISUALIZER-CORE: R3 REFERENCE AND R4 FORGE"
dump_file packages/visualizer-core/package.json
dump_file packages/visualizer-core/src/index.ts
dump_dir packages/visualizer-core/src/forge
for f in \
  packages/visualizer-core/src/script/reference.ts packages/visualizer-core/src/script/reference.test.ts \
  packages/visualizer-core/src/script/compile.ts packages/visualizer-core/src/script/schema.ts \
  packages/visualizer-core/src/script/normalize.ts packages/visualizer-core/src/script/parse.ts \
  packages/visualizer-core/src/analyze.ts \
  packages/visualizer-core/src/core/argExamples.ts packages/visualizer-core/src/core/index.ts \
  packages/visualizer-core/src/core/types.ts packages/visualizer-core/src/core/registry.ts; do
  dump_file "$f"
done

########## 8. Web: client workflow ##########
section "8. WEB: CLIENT WORKFLOW"
for f in \
  apps/web/src/lib/workspace/VisualizerApi.ts apps/web/src/lib/workspace/VisualizerApi.test.ts \
  apps/web/src/lib/workspace/store.ts apps/web/src/lib/workspace/rejected.ts apps/web/src/lib/workspace/failure.ts \
  apps/web/src/lib/workspace/code-limits.ts \
  apps/web/src/lib/api/endpoints.ts apps/web/src/lib/api/client.ts apps/web/src/lib/api/errors.ts apps/web/src/lib/api/index.ts \
  apps/web/src/lib/auth/featureState.ts apps/web/src/lib/query/hooks.ts apps/web/src/lib/query/keys.ts \
  apps/web/src/lib/share/target.ts \
  apps/web/src/components/visualizers/engine/store.ts apps/web/src/components/visualizers/engine/types.ts \
  apps/web/src/components/visualizers/engine/instance.ts apps/web/src/components/visualizers/engine/index.ts \
  apps/web/src/components/visualizers/ui/SavedWork.tsx apps/web/src/components/visualizers/ui/ScriptDrawer.tsx \
  apps/web/src/components/visualizers/ui/VisualizerPanel.tsx apps/web/src/components/visualizers/ui/TransportBar.tsx \
  apps/web/src/components/share/SharedView.tsx apps/web/src/components/DashBoard/Toolbar.tsx; do
  dump_file "$f"
done
dump_dir apps/web/src/lib/forge

########## 9. Cross-reference greps ##########
section "9. CROSS-REFERENCE GREPS"
grep_repo "loadScriptText"                    'loadScriptText'
grep_repo "hashNormalizedCode / normalize"    'hashNormalizedCode|normalizeCode|normalizeForHash'
grep_repo "generateTextWithUsage"             'generateTextWithUsage'
grep_repo "quotaService.reserve / release"    'quotaService\.(reserve|release|commit|refund)'
grep_repo "recordUsage / aiUsage record"      'aiUsageService\.|recordUsage'
grep_repo "'visualize' pool / feature key"    '"visualize"'
grep_repo "operationReference"                'operationReference'
grep_repo "runForge / scriptFromEntries"      'runForge|scriptFromEntries|entriesToScript'
grep_repo "generateVisualization endpoint"    'generateVisualization|visualizationsGenerate'
grep_repo "forgeCode / inputSpec (existing)"  'forgeCode|inputSpec|forge_code|input_spec'
grep_repo "FORGE_LIMITS / LIMITS.forge"       'FORGE_LIMITS|LIMITS\.forge'
grep_repo "AI_INVALID_OUTPUT / error codes"   'AI_INVALID_OUTPUT|AI_PROVIDER_UNAVAILABLE'
grep_repo "mode simulated / fidelity"         'simulated|fidelity'

########## 10. Package scripts ##########
section "10. PACKAGE SCRIPTS"
for p in package.json apps/api/package.json apps/web/package.json packages/contracts/package.json packages/db/package.json packages/visualizer-core/package.json; do
  if [[ -f "$p" ]]; then
    { printf '\n--- scripts in %s ---\n' "$p"; node -e "const p=require('./$p');console.log(JSON.stringify(p.scripts||{},null,2))" 2>&1; } >> "$OUT"
  fi
done

########## 11. Missing files ##########
section "11. FILES / DIRECTORIES NOT FOUND"
if [[ -s "$MISSING_LIST" ]]; then
  sort -u "$MISSING_LIST" >> "$OUT"
else
  echo "(none)" >> "$OUT"
fi

rm -f "$MISSING_LIST"
LINES=$(wc -l < "$OUT" | tr -d ' ')
BYTES=$(wc -c < "$OUT" | tr -d ' ')
echo "Done: $OUT ($LINES lines, $BYTES bytes). Source files were not modified."
echo "Check section 11 of the dump for missing files, then send me $OUT."
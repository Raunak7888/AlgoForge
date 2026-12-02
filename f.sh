#!/usr/bin/env bash
# collect-r9.sh — R9 inspection only. Writes r9-code-dump.txt.
set -Eeuo pipefail

OUT="r9-code-dump.txt"
MISSING=()

if [[ ! -f package.json || ! -f pnpm-workspace.yaml || ! -d packages/db ]]; then
  echo "ERROR: run this from the AlgoForge repo root." >&2
  exit 1
fi

: > "$OUT"

section() { printf '\n\n########## %s ##########\n' "$1" >> "$OUT"; }

dump_file() {
  local f="$1"
  if [[ -f "$f" ]]; then
    printf '\n===== FILE: %s =====\n' "$f" >> "$OUT"
    cat "$f" >> "$OUT"
    printf '\n===== END: %s =====\n' "$f" >> "$OUT"
  else
    MISSING+=("$f")
    printf '\n===== MISSING: %s =====\n' "$f" >> "$OUT"
  fi
}

dump_glob() {
  # dump_glob <dir> <name-pattern>
  local dir="$1" pat="$2"
  if [[ ! -d "$dir" ]]; then
    MISSING+=("$dir/ (dir)")
    printf '\n===== MISSING DIR: %s =====\n' "$dir" >> "$OUT"
    return
  fi
  local found=0
  while IFS= read -r -d '' f; do
    found=1
    dump_file "$f"
  done < <(find "$dir" -type f -name "$pat" \
    -not -path '*/node_modules/*' -not -path '*/dist/*' \
    -not -path '*/.next/*' -not -path '*/coverage/*' -print0 | sort -z)
  if [[ $found -eq 0 ]]; then
    MISSING+=("$dir/$pat (no matches)")
    printf '\n===== NO MATCHES: %s/%s =====\n' "$dir" "$pat" >> "$OUT"
  fi
}

dump_env_names() {
  # names only, never values
  local f="$1"
  if [[ -f "$f" ]]; then
    printf '\n===== ENV NAMES ONLY: %s =====\n' "$f" >> "$OUT"
    sed -E 's/^([A-Za-z_][A-Za-z0-9_]*)=.*/\1=<redacted>/' "$f" >> "$OUT"
  fi
}

# ---------- Header ----------
{
  echo "R9 CODE DUMP"
  echo "Generated: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo n/a)"
  echo "Commit: $(git rev-parse --short HEAD 2>/dev/null || echo n/a)"
  echo "Node: $(node -v 2>/dev/null || echo n/a)  pnpm: $(pnpm -v 2>/dev/null || echo n/a)"
} >> "$OUT"

section "GIT STATUS (working tree)"
git status --short >> "$OUT" 2>&1 || echo "git status failed" >> "$OUT"

# ---------- Structure ----------
section "REPOSITORY STRUCTURE (R9-relevant)"
find . \
  \( -name node_modules -o -name dist -o -name .next -o -name coverage -o -name .git \) -prune -o \
  -type f \( \
    -path './packages/db/*' -o -path './packages/contracts/src/*' -o \
    -path './packages/visualizer-core/src/*' -o \
    -path './apps/api/src/*' -o -path './apps/api/scripts/*' -o \
    -path './.github/*' \
  \) -print | sort >> "$OUT"

# ---------- Root / tooling ----------
section "ROOT AND TOOLING"
for f in package.json pnpm-workspace.yaml .npmrc .nvmrc .pnpmfile.cjs docker-compose.yml \
         .github/workflows/ci.yml \
         apps/api/package.json apps/api/tsconfig.json apps/api/vitest.config.ts \
         apps/api/eslint.config.mjs apps/api/tsup.config.ts \
         packages/db/package.json packages/db/tsconfig.json \
         packages/contracts/package.json packages/contracts/tsconfig.json \
         packages/visualizer-core/package.json packages/visualizer-core/tsconfig.json \
         packages/visualizer-core/vitest.config.ts; do
  dump_file "$f"
done
dump_env_names apps/api/.env.example
dump_env_names apps/web/.env.example

# ---------- Database ----------
section "DATABASE AND PRISMA"
for f in packages/db/prisma/schema.prisma packages/db/prisma/seed.ts \
         packages/db/prisma/make-admin.ts packages/db/prisma/run-backfill.ts \
         packages/db/prisma/verify-phase5.ts packages/db/src/index.ts \
         packages/db/prisma/migrations/migration_lock.toml; do
  dump_file "$f"
done
section "MIGRATIONS"
echo "Migration directories:" >> "$OUT"
ls -1 packages/db/prisma/migrations 2>/dev/null >> "$OUT" || MISSING+=("migrations dir")
dump_glob packages/db/prisma/migrations "migration.sql"
dump_glob packages/db/prisma/backfills "*.sql"

# ---------- Contracts ----------
section "CONTRACTS"
for f in algorithms limits admin routes registry categories common errors drafts forge \
         forge-inputs visualizations capabilities index openapi; do
  dump_file "packages/contracts/src/$f.ts"
done
dump_glob packages/contracts/src "*.test.ts"

# ---------- API ----------
section "API: ALGORITHM LAYERS"
for f in \
  apps/api/src/repositories/algorithm.repository.ts \
  apps/api/src/repositories/category.repository.ts \
  apps/api/src/repositories/draft.repository.ts \
  apps/api/src/repositories/audit-log.repository.ts \
  apps/api/src/serializers/algorithm.ts \
  apps/api/src/serializers/admin.ts \
  apps/api/src/types/algorithm.types.ts \
  apps/api/src/validation/algorithm.ts \
  apps/api/src/validation/category.ts \
  apps/api/src/validation/draft.ts \
  apps/api/src/validation/common.ts \
  apps/api/src/controllers/algorithm.controller.ts \
  apps/api/src/controllers/admin.controller.ts \
  apps/api/src/controllers/category.controller.ts \
  apps/api/src/controllers/draft.controller.ts \
  apps/api/src/routes/algorithm.ts \
  apps/api/src/routes/admin.ts \
  apps/api/src/routes/category.ts \
  apps/api/src/routes/drafts.ts \
  apps/api/src/routes/openapi.ts \
  apps/api/src/app.ts \
  apps/api/src/services/algorithm.service.ts \
  apps/api/src/services/category.service.ts \
  apps/api/src/services/draft.service.ts \
  apps/api/src/services/audit.service.ts \
  apps/api/src/services/admin.service.ts; do
  dump_file "$f"
done
dump_glob apps/api/src/services/algorithm "*.ts"

section "API: SCRIPT, FORGE, AI"
for f in \
  apps/api/src/services/script.service.ts \
  apps/api/src/services/script.service.test.ts \
  apps/api/src/services/forge/static-check.ts \
  apps/api/src/services/forge/evaluate.ts \
  apps/api/src/services/forge-generate.service.ts \
  apps/api/src/services/visualization-generate.service.ts \
  apps/api/src/services/ai.service.ts \
  apps/api/src/services/ai-usage.service.ts \
  apps/api/src/services/quota.service.ts \
  apps/api/src/services/providers/ai-provider.ts \
  apps/api/src/services/providers/gemini.provider.ts \
  apps/api/src/services/providers/gemini-messages.ts \
  apps/api/src/services/providers/provider-factory.ts \
  apps/api/src/services/lib/ai-output.ts \
  apps/api/src/services/lib/cache-version.ts \
  apps/api/src/services/lib/layered-cache.ts \
  apps/api/src/prompts/visualize.prompt.ts \
  apps/api/src/prompts/forge.prompt.ts \
  apps/api/src/utils/app-error.ts \
  apps/api/src/utils/ai-cache-keys.ts \
  apps/api/src/utils/capabilities.ts \
  apps/api/src/middleware/auth.ts \
  apps/api/src/middleware/csrf.ts \
  apps/api/src/middleware/rate-limit.ts \
  apps/api/src/middleware/error-handler.ts \
  apps/api/src/test-fixtures/scripts.ts \
  apps/api/src/catalog-seed.smoke.test.ts \
  apps/api/src/db-schema.smoke.test.ts \
  apps/api/scripts/eval-forge.ts \
  apps/api/scripts/eval-visualize.ts; do
  dump_file "$f"
done

section "API: EXISTING TESTS (algorithm, admin, draft)"
dump_glob apps/api/src/services/algorithm "*.test.ts"
for f in apps/api/src/services/forge/static-check.test.ts \
         apps/api/src/services/forge-generate.service.test.ts \
         apps/api/src/services/providers/provider-factory.test.ts \
         apps/api/src/prompts/forge.prompt.test.ts \
         apps/api/src/prompts/visualize.prompt.test.ts; do
  dump_file "$f"
done

# ---------- Visualizer core ----------
section "VISUALIZER CORE: CATALOG"
dump_glob packages/visualizer-core/src/catalog-scripts "*.ts"

section "VISUALIZER CORE: COMPILER AND VALIDATION"
for f in analyze analyze.test index; do
  dump_file "packages/visualizer-core/src/$f.ts"
done
dump_glob packages/visualizer-core/src/script "*.ts"
dump_glob packages/visualizer-core/src/forge "*.ts"
for f in index registry types validate ids argExamples opMeta.generated; do
  dump_file "packages/visualizer-core/src/core/$f.ts"
done
dump_glob packages/visualizer-core/src/core/adapters "*.ts"

# ---------- Existing catalog entries ----------
section "EXISTING CATALOG ENTRIES (seed grep)"
if [[ -f packages/db/prisma/seed.ts ]]; then
  grep -nE "slug|id:|name:|category|tags|complexity|difficulty|sortOrder|upsert" \
    packages/db/prisma/seed.ts >> "$OUT" || true
fi

section "CATALOG SCRIPT KEYS"
if [[ -f packages/visualizer-core/src/catalog-scripts/index.ts ]]; then
  grep -nE "^\s*['\"]?[a-z0-9-]+['\"]?\s*:" \
    packages/visualizer-core/src/catalog-scripts/index.ts >> "$OUT" || true
fi

# ---------- Package scripts ----------
section "PACKAGE SCRIPTS"
for p in package.json apps/api/package.json apps/web/package.json \
         packages/db/package.json packages/contracts/package.json \
         packages/visualizer-core/package.json; do
  if [[ -f "$p" ]]; then
    printf '\n--- %s ---\n' "$p" >> "$OUT"
    node -e "const j=require('./$p');console.log(JSON.stringify({scripts:j.scripts,deps:Object.keys(j.dependencies||{}),devDeps:Object.keys(j.devDependencies||{})},null,2))" >> "$OUT" 2>&1 || true
  fi
done

# ---------- Checks for R9 dependencies ----------
section "R9 DEPENDENCY CHECKS"
check() { # check <label> <pattern> <paths...>
  local label="$1" pat="$2"; shift 2
  if grep -rqE "$pat" "$@" 2>/dev/null; then echo "FOUND:   $label" >> "$OUT"
  else echo "NOT FOUND: $label" >> "$OUT"; fi
}
check "rejectedOps in analyze"            "rejectedOps"            packages/visualizer-core/src
check "assertCleanScript"                 "assertCleanScript"      apps/api/src
check "Forge static check"                "staticCheck|static-check" apps/api/src
check "validateForgeInputs"               "validateForgeInputs"    packages/contracts/src
check "R5-T6 server dry run (quickjs)"    "quickjs"                apps/api packages
check "AlgorithmContentSchema (exists?)"  "AlgorithmContentSchema" packages apps
check "Algorithm.content column"          "content\s+Json"         packages/db/prisma/schema.prisma
check "draft endpoint (algorithms/draft)" "algorithms/draft"       packages/contracts/src apps/api/src
check "AUDIT_ACTIONS"                     "AUDIT_ACTIONS"          packages apps/api/src
check "catalog dir"                       "prisma/catalog"         packages/db

section "CI WORKFLOW CHECK"
if [[ -d .github/workflows ]]; then ls -1 .github/workflows >> "$OUT"; else echo "no workflows dir" >> "$OUT"; fi

# ---------- Missing ----------
section "MISSING FILES AND UNRESOLVED DEPENDENCIES"
if [[ ${#MISSING[@]} -eq 0 ]]; then
  echo "(none)" >> "$OUT"
else
  printf '%s\n' "${MISSING[@]}" >> "$OUT"
fi

# ---------- Architecture summary ----------
section "ARCHITECTURE SUMMARY"
cat >> "$OUT" <<'EOF'
pnpm monorepo. apps/api (Express, layered: routes -> controllers -> services
-> repositories -> Prisma). apps/web (Next.js). packages/contracts (shared Zod
schemas, LIMITS, route registry). packages/db (Prisma schema, seed, scripts).
packages/visualizer-core (DSL compiler, adapters, forge recorder, catalog
scripts). Review the sections above for exact seams. This summary is static;
confirm it against the dumped files.
EOF

# ---------- Verify ----------
section "END OF DUMP"
for hdr in "DATABASE AND PRISMA" "CONTRACTS" "API: ALGORITHM LAYERS" \
           "VISUALIZER CORE: COMPILER AND VALIDATION" "PACKAGE SCRIPTS" \
           "MISSING FILES AND UNRESOLVED DEPENDENCIES" "ARCHITECTURE SUMMARY"; do
  if ! grep -q "########## $hdr ##########" "$OUT"; then
    echo "ERROR: section missing: $hdr" >&2; exit 1
  fi
done
if [[ ! -s "$OUT" ]]; then echo "ERROR: dump is empty" >&2; exit 1; fi

echo "Dump written: $(pwd)/$OUT"
echo "Size: $(wc -c < "$OUT") bytes, $(wc -l < "$OUT") lines"
echo "Missing items: ${#MISSING[@]}"
echo "STOP. Review the dump before phase9.sh."
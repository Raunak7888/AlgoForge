#!/usr/bin/env bash
# dump.sh — collects everything needed to write seed.sh (new algorithm catalog, visualization-only seed)
# Run from the monorepo root:  bash dump.sh
# Then upload / paste the generated  dump.txt  back to me.
set -u

ROOT="$(pwd)"
OUT="$ROOT/dump.txt"

if [ ! -d "$ROOT/apps/api" ] || [ ! -d "$ROOT/packages/db" ]; then
  echo "Run this from the AlgoForge monorepo root (apps/api and packages/db must exist)." >&2
  exit 1
fi

: > "$OUT"

MAX_BYTES=60000   # per-file cap so one huge file cannot flood the dump

add_file() {
  local f="$1"
  if [ -f "$f" ]; then
    local size
    size=$(wc -c < "$f" | tr -d ' ')
    {
      echo
      echo "=================================================================="
      echo "FILE: $f  ($size bytes)"
      echo "=================================================================="
      if [ "$size" -gt "$MAX_BYTES" ]; then
        head -c "$MAX_BYTES" "$f"
        echo
        echo "... [TRUNCATED at $MAX_BYTES bytes] ..."
      else
        cat "$f"
      fi
    } >> "$OUT"
  else
    echo "  (missing) $f"
  fi
}

add_glob_dir() {
  # add every file in a dir (non-recursive), skipping test files unless asked
  local dir="$1"; local include_tests="${2:-no}"
  [ -d "$dir" ] || { echo "  (missing dir) $dir"; return; }
  for f in "$dir"/*; do
    [ -f "$f" ] || continue
    if [ "$include_tests" = "no" ] && [[ "$f" == *.test.* ]]; then continue; fi
    add_file "$f"
  done
}

section() {
  {
    echo
    echo "##################################################################"
    echo "# $1"
    echo "##################################################################"
  } >> "$OUT"
}

echo "Collecting files into $OUT ..."

# ------------------------------------------------------------------
section "0. WORKSPACE / PACKAGE MANIFESTS"
for f in package.json pnpm-workspace.yaml \
         packages/db/package.json packages/contracts/package.json \
         packages/visualizer-core/package.json apps/api/package.json apps/web/package.json; do
  add_file "$f"
done

# ------------------------------------------------------------------
section "1. DB: PRISMA SCHEMA + SEED ENTRYPOINTS"
add_file packages/db/prisma/schema.prisma
add_file packages/db/prisma/seed.ts
add_file packages/db/prisma/make-admin.ts
add_file packages/db/prisma/verify-catalog.ts
add_file packages/db/prisma/verify-phase5.ts
add_file packages/db/prisma/run-backfill.ts
add_file packages/db/src/index.ts

# ------------------------------------------------------------------
section "2. DB: EXISTING CATALOG (the OLD seed — to be replaced)"
add_glob_dir packages/db/prisma/catalog yes

# ------------------------------------------------------------------
section "3. DB: MIGRATIONS THAT SHAPE ALGORITHM / VISUALIZATION / FORGE TABLES"
for d in 20261116000000_phase1_foundation 20261127000000_r1_drop_forge \
         20261129000000_r5_visualization_forge 20261130000000_r7_visualization_analysis_link \
         20261202111400_r9_algorithm_content 20261208000000_forge_cache; do
  add_file "packages/db/prisma/migrations/$d/migration.sql"
done

# ------------------------------------------------------------------
section "4. CONTRACTS (zod schemas shared by api + web)"
for f in algorithms visualizations forge forge-inputs stored-results categories common limits registry routes; do
  add_file "packages/contracts/src/$f.ts"
done
add_file packages/contracts/src/index.ts

# ------------------------------------------------------------------
section "5. VISUALIZER-CORE (script schema, forge, catalog scripts, registry)"
add_glob_dir packages/visualizer-core/src/script yes
add_glob_dir packages/visualizer-core/src/catalog-scripts yes
add_glob_dir packages/visualizer-core/src/forge no
add_file packages/visualizer-core/src/core/registry.ts
add_file packages/visualizer-core/src/core/types.ts
add_file packages/visualizer-core/src/core/validate.ts
add_file packages/visualizer-core/src/core/opMeta.generated.ts
add_file packages/visualizer-core/src/core/argExamples.ts
add_file packages/visualizer-core/src/core/ids.ts
add_file packages/visualizer-core/src/analyze.ts
add_file packages/visualizer-core/src/index.ts
for k in array linear linkedlist tree graph hash; do
  add_file "packages/visualizer-core/src/$k/types.ts"
done
for f in packages/visualizer-core/src/core/adapters/*.ts; do
  [[ "$f" == *.test.* ]] || add_file "$f"
done

# ------------------------------------------------------------------
section "6. API: algorithm + visualization + forge path (read-from-DB flow)"
for f in \
  apps/api/src/app.ts \
  apps/api/src/server.ts \
  apps/api/src/controllers/algorithm.controller.ts \
  apps/api/src/controllers/visualization.controller.ts \
  apps/api/src/controllers/category.controller.ts \
  apps/api/src/controllers/search.controller.ts \
  apps/api/src/routes/algorithm.ts \
  apps/api/src/routes/visualizations.ts \
  apps/api/src/routes/category.ts \
  apps/api/src/routes/search.ts \
  apps/api/src/repositories/algorithm.repository.ts \
  apps/api/src/repositories/category.repository.ts \
  apps/api/src/repositories/visualization.repository.ts \
  apps/api/src/repositories/forge-cache.repository.ts \
  apps/api/src/serializers/algorithm.ts \
  apps/api/src/serializers/visualization.ts \
  apps/api/src/services/algorithm.service.ts \
  apps/api/src/services/category.service.ts \
  apps/api/src/services/search.service.ts \
  apps/api/src/services/visualization.service.ts \
  apps/api/src/services/visualization-generate.service.ts \
  apps/api/src/services/forge-generate.service.ts \
  apps/api/src/services/script.service.ts \
  apps/api/src/services/capabilities.service.ts \
  apps/api/src/utils/capabilities.ts \
  apps/api/src/types/algorithm.types.ts \
  apps/api/src/validation/algorithm.ts \
  apps/api/src/validation/visualization.ts \
  apps/api/src/config/env.ts \
  apps/api/src/catalog/seed-catalog.test.ts \
  apps/api/src/catalog/verify.test.ts \
  apps/api/src/catalog-seed.smoke.test.ts \
  apps/api/scripts/eval-forge.ts \
  apps/api/scripts/eval-visualize.ts; do
  add_file "$f"
done
add_glob_dir apps/api/src/services/algorithm no

# ------------------------------------------------------------------
section "7. WEB: /algos pages + catalog UI + player"
for f in \
  apps/web/src/app/algos/page.tsx \
  "apps/web/src/app/algos/[slug]/page.tsx" \
  "apps/web/src/app/algos/[slug]/not-found.tsx" \
  apps/web/src/app/algos/structure.test.ts \
  apps/web/src/app/sitemap.ts \
  apps/web/src/components/algos/AlgorithmCatalog.tsx \
  apps/web/src/components/algos/AlgorithmContent.tsx \
  apps/web/src/components/algos/AlgorithmActions.tsx \
  apps/web/src/components/algos/EmbeddedPlayer.tsx \
  apps/web/src/components/algos/LazyEmbeddedPlayer.tsx \
  apps/web/src/lib/algos/complexity.ts \
  apps/web/src/lib/server/api.ts \
  apps/web/src/lib/api/endpoints.ts \
  apps/web/src/lib/api/client.ts \
  apps/web/src/lib/query/hooks.ts \
  apps/web/src/lib/query/keys.ts \
  apps/web/src/lib/search/items.ts \
  apps/web/src/lib/types.ts; do
  add_file "$f"
done

# ------------------------------------------------------------------
section "8. WEB: Visualize button flow (where forge gets triggered)"
for f in \
  apps/web/src/lib/workspace/VisualizerApi.ts \
  apps/web/src/lib/workspace/store.ts \
  apps/web/src/lib/workspace/visualization-save.ts \
  apps/web/src/lib/workspace/analysis-prefill.ts \
  apps/web/src/lib/forge/load.ts \
  apps/web/src/lib/forge/rerun.ts \
  apps/web/src/lib/forge/store.ts \
  apps/web/src/lib/forge/library.ts \
  apps/web/src/lib/forge/fields.ts \
  apps/web/src/components/visualizers/ui/TransportBar.tsx \
  apps/web/src/components/visualizers/ui/VisualizerPanel.tsx \
  apps/web/src/components/visualizers/ui/ForgeBadge.tsx \
  apps/web/src/components/visualizers/ui/InputPanel.tsx \
  apps/web/src/components/DashBoard/WorkspaceEditor.tsx \
  apps/web/src/components/DashBoard/DashBoard.tsx \
  apps/web/src/components/DashBoard/Toolbar.tsx \
  apps/web/src/app/visualizer/page.tsx \
  apps/web/src/app/dashboard/page.tsx \
  "apps/web/src/app/dashboard/[id]/page.tsx"; do
  add_file "$f"
done

# ------------------------------------------------------------------
section "9. REPO TREE (for reference)"
{
  echo
  echo "--- git status / branch ---"
  git status --short 2>/dev/null | head -50
  git rev-parse --abbrev-ref HEAD 2>/dev/null
  echo
  echo "--- seed-related scripts in package.json files ---"
  grep -n '"seed\|"db:\|"prisma\|"catalog\|"verify' package.json packages/db/package.json apps/api/package.json 2>/dev/null
} >> "$OUT"

echo
echo "Done."
echo "  File : $OUT"
echo "  Size : $(wc -c < "$OUT" | tr -d ' ') bytes, $(grep -c '^FILE: ' "$OUT") files"
echo
echo "Send me dump.txt. I'll reply with seed.sh."
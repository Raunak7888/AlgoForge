#!/usr/bin/env bash
set -Eeuo pipefail

# collect-r6.sh — read-only collector for AlgoForge R6. Writes r6-code-dump.txt.
# Run from the repository root (Git Bash compatible). Never modifies source.

if [[ ! -f pnpm-workspace.yaml || ! -d apps/web || ! -d apps/api || ! -d packages/contracts ]]; then
  echo "ERROR: run from the AlgoForge repository root (pnpm-workspace.yaml, apps/web, apps/api, packages/contracts expected)." >&2
  exit 1
fi

OUT="r6-code-dump.txt"
SEEN="$(mktemp)"
MISSING="$(mktemp)"
trap 'rm -f "$SEEN" "$MISSING"' EXIT
: > "$OUT"

EXCLUDES=( -not -path '*/node_modules/*' -not -path '*/.next/*' -not -path '*/dist/*' \
           -not -path '*/coverage/*' -not -path '*/.turbo/*' -not -path '*/generated/*' \
           -not -name '*.tsbuildinfo' -not -name '*.bak' -not -name '*.png' -not -name '*.mp4' \
           -not -name '*.svg' -not -name 'pnpm-lock.yaml' -not -name 'opMeta.generated.ts' )

section() { printf '\n\n########## %s ##########\n' "$1" >> "$OUT"; }

add_file() {
  local f="$1"
  f="${f#./}"
  if grep -Fxq "$f" "$SEEN" 2>/dev/null; then return 0; fi
  if [[ -f "$f" ]]; then
    echo "$f" >> "$SEEN"
    {
      printf '\n===== FILE: %s =====\n' "$f"
      cat "$f"
      printf '\n===== END: %s =====\n' "$f"
    } >> "$OUT"
  else
    echo "$f" >> "$MISSING"
  fi
}

add_dir() {  # all text source files under a directory
  local d="$1"
  if [[ ! -d "$d" ]]; then echo "$d/ (directory)" >> "$MISSING"; return 0; fi
  while IFS= read -r f; do add_file "$f"; done < <(
    find "$d" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.json' -o -name '*.css' -o -name '*.sql' -o -name '*.prisma' \) \
      "${EXCLUDES[@]}" | LC_ALL=C sort
  )
}

WEB=apps/web/src
VIZ=$WEB/components/visualizers
API=apps/api/src
CON=packages/contracts/src
CORE=packages/visualizer-core/src

{
  echo "R6 CODE DUMP"
  echo "Generated: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "Root: $(pwd)"
  echo "Git HEAD: $(git rev-parse --short HEAD 2>/dev/null || echo n/a)"
  echo "Git status (short):"
  git status --short 2>/dev/null || echo "n/a"
} >> "$OUT"

section "00 PACKAGE / BUILD CONFIG"
for f in package.json pnpm-workspace.yaml .npmrc .nvmrc .pnpmfile.cjs \
         apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts apps/web/eslint.config.mjs \
         apps/web/next.config.ts apps/web/components.json \
         apps/api/package.json apps/api/tsconfig.json apps/api/vitest.config.ts apps/api/eslint.config.mjs \
         packages/contracts/package.json packages/contracts/tsconfig.json \
         packages/visualizer-core/package.json packages/visualizer-core/tsconfig.json packages/visualizer-core/vitest.config.ts \
         packages/db/package.json .github/workflows/ci.yml; do add_file "$f"; done

section "01 R2: VISUALIZER ENGINE STORE + UI (loadScriptText, ScriptDrawer, SavedWork, Panel, Transport)"
add_dir "$VIZ/engine"
for f in ScriptDrawer SavedWork VisualizerPanel TransportBar PlayerChrome LazyScriptEditor ScriptEditor \
         ExamplesMenu MessageDock scriptFile inlineCode describe hotkeys useTransportHotkeys index; do
  for ext in tsx ts; do add_file "$VIZ/ui/$f.$ext"; done
done
for f in $VIZ/ui/*.test.ts $VIZ/ui/*.test.tsx; do [[ -f "$f" ]] && add_file "$f"; done
add_file "$VIZ/ui/icons.tsx"
add_file "$VIZ/ui/theme.ts"
add_dir "$VIZ/script"
add_file "$VIZ/canvas/VisualizerCanvas.tsx"
add_file "$VIZ/canvas/runtime.ts"
add_file "$VIZ/core/index.ts"
add_file "$VIZ/core/types.ts"
add_file "$VIZ/core/registry.ts"

section "02 R4: FORGE RUNTIME (visualizer-core) + SANDBOX HOST (web)"
add_dir "$CORE/forge"
add_file "$CORE/index.ts"
add_file "$CORE/analyze.ts"
add_file "$CORE/script/compile.ts"
add_file "$CORE/script/schema.ts"
add_file "$CORE/script/parse.ts"
add_file "$CORE/script/normalize.ts"
add_dir "$WEB/lib/forge"

section "03 WORKSPACE STATE / useVisualize / API CLIENT"
add_dir "$WEB/lib/workspace"
add_dir "$WEB/lib/api"
add_dir "$WEB/lib/query"
add_dir "$WEB/lib/assistant"
add_dir "$WEB/lib/auth"
add_dir "$WEB/lib/share"
for f in featureFlags featureStatus utils types async reducedMotion productFacts site; do add_file "$WEB/lib/$f.ts"; done

section "04 R5: CONTRACTS (forge, inputs, visualizations, limits, errors, routes, registry, capabilities, shares)"
for f in forge forge-inputs forge-inputs.test visualizations visualizations.test limits errors routes registry \
         capabilities shares common index openapi stored-results; do add_file "$CON/$f.ts"; done

section "05 R5: API (generate-forge pipeline, prompts, services, routes, persistence, serializers, quota)"
for f in prompts/forge.prompt.ts prompts/forge.prompt.test.ts prompts/visualize.prompt.ts \
         services/forge-generate.service.ts services/forge-generate.service.test.ts \
         services/forge/static-check.ts services/forge/static-check.test.ts services/forge/evaluate.ts \
         services/visualization-generate.service.ts services/visualization-generate.service.test.ts \
         services/visualization.service.ts services/visualization.service.forge.test.ts \
         services/quota.service.ts services/ai.service.ts services/ai-usage.service.ts \
         services/script.service.ts services/public-share.service.ts services/public-share.forge.test.ts \
         services/share.service.ts services/lib/ai-output.ts services/lib/layered-cache.ts \
         utils/ai-cache-keys.ts utils/capabilities.ts \
         controllers/visualization.controller.ts controllers/share.controller.ts \
         routes/visualizations.ts routes/visualizations.forge.test.ts routes/share.ts routes/shares.ts routes/openapi.ts \
         validation/visualization.ts validation/share.ts \
         repositories/visualization.repository.ts repositories/visualization.repository.forge.test.ts \
         repositories/share.repository.ts \
         serializers/visualization.ts serializers/visualization.forge.test.ts serializers/share.ts \
         middleware/rate-limit.ts app.ts; do add_file "$API/$f"; done

section "06 PERSISTENCE: PRISMA"
add_file packages/db/prisma/schema.prisma
add_dir packages/db/prisma/migrations/20261129000000_r5_visualization_forge

section "07 PUBLIC SHARE + LIBRARY EMBED + PAGES"
add_dir "$WEB/components/share"
add_file "$WEB/app/s/[shareId]/page.tsx"
add_file "$WEB/app/s/[shareId]/layout.tsx"
add_file "$WEB/app/algos/page.tsx"
add_file "$WEB/app/algos/[slug]/page.tsx"
add_file "$WEB/app/visualizer/page.tsx"
add_file "$WEB/app/dashboard/page.tsx"

section "08 DASHBOARD / ANALYSIS INTEGRATION POINTS"
for f in DashBoard FeaturePanel Toolbar TitleBar WorkspaceEditor ShareModal AiChatDrawer; do add_file "$WEB/components/DashBoard/$f.tsx"; done

section "09 UI PRIMITIVES (for InputPanel conventions)"
add_dir "$WEB/components/ui"
add_file "$WEB/components/CodeEditor/CodeEditor.tsx"
add_file "$WEB/app/globals.css"
add_file apps/web/tailwind.config.ts

section "10 EXISTING TESTS (web smoke, store tests)"
add_file "$WEB/smoke.test.ts"
add_file "$VIZ/engine/store.test.ts"

section "11 DISCOVERY GREPS (symbols R6 depends on)"
grep_sym() {
  printf '\n--- grep: %s ---\n' "$1" >> "$OUT"
  grep -rnE "$1" apps packages --include='*.ts' --include='*.tsx' --include='*.json' --include='*.prisma' \
    --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist --exclude-dir=coverage 2>/dev/null \
    | grep -v 'opMeta.generated' | head -n 120 >> "$OUT" || true
}
for s in 'loadScriptText' 'scriptText' 'runForge' 'scriptFromEntries' 'validateForgeInputs' 'useForge' \
         'generateForge|generate-forge|generateForgeRequest|GenerateForge' 'forgeCode|inputSpec' \
         'savedVisualization' 'showVisualize' 'registerRunner|parkPlayback' 'from "zustand|from .zustand' \
         'ForgeInputSpec|ForgeInputField|ForgeLimit|ForgeError' 'previous\??:' 'rateLimit: ?"ai"|reserve\(.*visualize' \
         'createVisualizer\(' 'useVisualize'; do grep_sym "$s"; done

printf '\n--- dependency check: zustand / acorn / @base-ui / radix / lucide ---\n' >> "$OUT"
grep -nE '"(zustand|acorn|@base-ui[^"]*|@radix-ui/[^"]*|lucide-react|@testing-library/[^"]*|jsdom|vitest|@tanstack/react-query)"' \
  apps/web/package.json apps/api/package.json packages/*/package.json >> "$OUT" 2>/dev/null || true

section "12 REPOSITORY TREE (src only, no generated/vendor)"
find apps packages -type f "${EXCLUDES[@]}" \( -path '*/src/*' -o -path '*/prisma/*' \) | LC_ALL=C sort >> "$OUT"

section "13 MISSING FILES (expected but not found)"
if [[ -s "$MISSING" ]]; then LC_ALL=C sort -u "$MISSING" >> "$OUT"; else echo "(none)" >> "$OUT"; fi

echo "Collected $(wc -l < "$SEEN" | tr -d ' ') files, $(sort -u "$MISSING" | wc -l | tr -d ' ') missing."
echo "Output: $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes)"
echo "Missing list is in section 13 of the dump."
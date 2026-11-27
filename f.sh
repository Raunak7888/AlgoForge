#!/usr/bin/env bash
# collect-r2.sh - collects R2 (Finish Visualizer UX) relevant sources into r2-code-dump.txt
# Read-only with respect to application source. Usage: ./collect-r2.sh [--force]
set -uo pipefail

FORCE=0
[[ "${1:-}" == "--force" ]] && FORCE=1

# ---------- resolve repository root ----------
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [[ -z "$ROOT" ]]; then
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi
cd "$ROOT" || { echo "[ERROR] Cannot cd to $ROOT"; exit 1; }

echo "[CHECK] Repository root: $ROOT"
if [[ ! -f package.json || ! -d apps/web/src || ! -d apps/api/src || ! -d packages/visualizer-core ]]; then
  echo "[ERROR] This does not look like the AlgoForge repo root (expected package.json, apps/web/src, apps/api/src, packages/visualizer-core)."
  exit 1
fi

OUT="r2-code-dump.txt"
if [[ -e "$OUT" ]]; then
  echo "[WARN] $OUT already exists."
  if [[ $FORCE -eq 1 ]]; then
    echo "[WARN] --force given; it will be overwritten."
  elif [[ -t 0 ]]; then
    read -r -p "Overwrite $OUT? [y/N] " ans
    [[ "$ans" =~ ^[Yy]$ ]] || { echo "[INFO] Aborted. Existing dump kept."; exit 0; }
  else
    echo "[ERROR] Non-interactive shell; rerun with --force to overwrite."
    exit 1
  fi
fi

TMP_LIST="$(mktemp)"
TMP_OUT="$(mktemp)"
trap 'rm -f "$TMP_LIST" "$TMP_OUT" "$TMP_LIST.uniq"' EXIT

MISSING=()
SKIPPED=()

# ---------- filters ----------
keep() {
  local f="${1#./}"
  case "$f" in
    node_modules/*|*/node_modules/*|.git/*|*/.git/*|.next/*|*/.next/*|dist/*|*/dist/*|build/*|*/build/*|coverage/*|*/coverage/*|.turbo/*|*/.turbo/*|.cache/*|*/.cache/*) return 1 ;;
    *pnpm-lock.yaml|*sourcecode.txt|*.bak|*.tsbuildinfo|*.png|*.jpg|*.jpeg|*.svg|*.mp4|*.ico|*.woff|*.woff2) return 1 ;;
    *opMeta.generated.ts|*/LandingPage/*) return 1 ;;
  esac
  case "$f" in
    .env|*/.env|*/.env.*) [[ "$f" == *.example ]] || return 1 ;;
  esac
  return 0
}

add_files() {
  local p
  for p in "$@"; do
    if [[ -f "$p" ]]; then
      keep "$p" && echo "$p" >> "$TMP_LIST"
    else
      MISSING+=("$p")
    fi
  done
}

add_dir() {
  local d="$1"
  if [[ ! -d "$d" ]]; then MISSING+=("$d/"); return; fi
  while IFS= read -r f; do
    keep "$f" && echo "${f#./}" >> "$TMP_LIST"
  done < <(find "$d" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.cjs' -o -name '*.json' -o -name '*.css' -o -name '*.md' -o -name '*.prisma' -o -name '*.sql' -o -name '*.yml' -o -name '*.yaml' \) 2>/dev/null | sort)
}

add_find_name() {
  # add_find_name <dir> <iname-pattern>
  local d="$1" pat="$2"
  [[ -d "$d" ]] || return 0
  while IFS= read -r f; do
    keep "$f" && echo "${f#./}" >> "$TMP_LIST"
  done < <(find "$d" -type f -iname "$pat" 2>/dev/null | sort)
}

W="apps/web/src"
V="$W/components/visualizers"
A="apps/api/src"
C="packages/contracts/src"
VC="packages/visualizer-core/src"

echo "[INFO] Building file list..."

# ---------- root / tooling ----------
add_files package.json pnpm-workspace.yaml .npmrc .nvmrc .gitignore .github/workflows/ci.yml docker-compose.yml

# ---------- web app config ----------
add_files apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts apps/web/eslint.config.mjs \
  apps/web/next.config.ts apps/web/.env.example "$W/smoke.test.ts"

# ---------- visualizer: engine, UI, script, canvas (web) ----------
add_dir "$V/engine"
add_dir "$V/ui"
add_dir "$V/script"
add_files "$V/canvas/VisualizerCanvas.tsx" "$V/canvas/index.ts" "$V/canvas/runtime.ts" "$V/core/index.ts" "$V/core/registry.ts" "$V/core/types.ts"

# ---------- web: pages, share, dashboard ----------
add_files "$W/components/share/SharedView.tsx" \
  "$W/app/s/[shareId]/page.tsx" "$W/app/s/[shareId]/layout.tsx" \
  "$W/app/algos/[slug]/page.tsx" "$W/app/algos/page.tsx" \
  "$W/app/visualizer/page.tsx" "$W/app/dashboard/page.tsx" "$W/app/dashboard/[id]/page.tsx" \
  "$W/app/layout.tsx" \
  "$W/components/DashBoard/DashBoard.tsx" "$W/components/DashBoard/FeaturePanel.tsx" \
  "$W/components/DashBoard/TitleBar.tsx" "$W/components/DashBoard/Toolbar.tsx" \
  "$W/components/DashBoard/ShareModal.tsx" "$W/components/DashBoard/AiChatDrawer.tsx" \
  "$W/components/DashBoard/AnalysisFeature.tsx" "$W/components/DashBoard/DashboardGate.tsx" \
  "$W/components/DashBoard/WorkspaceEditor.tsx" \
  "$W/components/auth/FeatureGate.tsx" "$W/components/auth/SignInPrompt.tsx" \
  "$W/components/ui/tooltip.tsx" "$W/components/ui/button.tsx" "$W/components/ui/dialog.tsx" "$W/components/ui/input.tsx"

# ---------- web: lib ----------
add_dir "$W/lib/workspace"
add_dir "$W/lib/assistant"
add_dir "$W/lib/auth"
add_dir "$W/lib/share"
add_dir "$W/lib/api"
add_dir "$W/lib/query"
add_files "$W/lib/featureFlags.ts" "$W/lib/featureStatus.ts" "$W/lib/navEvents.ts" "$W/lib/types.ts" "$W/lib/utils.ts" "$W/lib/async.ts"
add_dir "$W/hooks"

# ---------- visualizer-core package ----------
add_files packages/visualizer-core/package.json packages/visualizer-core/tsconfig.json packages/visualizer-core/vitest.config.ts \
  "$VC/index.ts" "$VC/analyze.ts" "$VC/catalog-scripts/index.ts" "$VC/smoke.test.ts" "$VC/core/index.ts"
add_dir "$VC/script"

# ---------- contracts ----------
add_files packages/contracts/package.json packages/contracts/tsconfig.json \
  "$C/capabilities.ts" "$C/visualizations.ts" "$C/limits.ts" "$C/shares.ts" "$C/registry.ts" "$C/routes.ts" \
  "$C/errors.ts" "$C/common.ts" "$C/index.ts" "$C/openapi.ts" "$C/smoke.test.ts"

# ---------- db (schema only, for Visualization model) ----------
add_files packages/db/package.json packages/db/prisma/schema.prisma

# ---------- api ----------
add_files apps/api/package.json apps/api/tsconfig.json apps/api/vitest.config.ts apps/api/eslint.config.mjs apps/api/tsup.config.ts apps/api/.env.example \
  "$A/config/env.ts" "$A/app.ts" "$A/db-schema.smoke.test.ts" \
  "$A/utils/capabilities.ts" "$A/utils/app-error.ts" \
  "$A/services/capabilities.service.ts" "$A/controllers/meta.controller.ts" "$A/routes/meta.ts" \
  "$A/routes/visualizations.ts" "$A/controllers/visualization.controller.ts" \
  "$A/services/visualization.service.ts" "$A/services/visualization-generate.service.ts" "$A/services/script.service.ts" \
  "$A/repositories/visualization.repository.ts" "$A/serializers/visualization.ts" \
  "$A/validation/visualization.ts" "$A/validation/code-limits.test.ts" "$A/validation/common.ts" \
  "$A/services/providers/provider-factory.ts" "$A/services/providers/provider-factory.test.ts" "$A/services/ai.service.ts" \
  "$A/prompts/visualize.prompt.ts" "$A/middleware/rate-limit.ts" \
  "$A/routes/share.ts" "$A/routes/shares.ts" "$A/controllers/share.controller.ts" \
  "$A/services/share.service.ts" "$A/services/public-share.service.ts" \
  "$A/validation/share.ts" "$A/serializers/share.ts" "$A/repositories/share.repository.ts"

# any capability-related tests / files anywhere in source trees
for d in "$A" "$W" "$C" "$VC"; do add_find_name "$d" '*capabilit*'; done

# ---------- discovery: every file referencing R2-relevant symbols ----------
PATTERN='compileScript|loadScript|saveScript|useVisualize|createVisualizer|visualizer\.getState|savedVisualization|CATALOG_SCRIPTS|catalog-scripts|aiConfigured|FeatureKey|useFeatureState|[Cc]apabilities|ScriptDrawer|SavedWork|PlayerChrome|TransportBar|LazyScriptEditor|VisualizerPanel|VisualizerCanvas|parkPlayback|registerRunner|LIMITS\.script|TransportOptions'
echo "[INFO] Discovering files that reference R2 symbols..."
while IFS= read -r f; do
  keep "$f" && echo "${f#./}" >> "$TMP_LIST"
done < <(grep -rlE "$PATTERN" "$W" "$A" "$C" "$VC" --include='*.ts' --include='*.tsx' 2>/dev/null | sort)

# ---------- dedupe ----------
awk '!seen[$0]++' "$TMP_LIST" > "$TMP_LIST.uniq"
TOTAL=$(wc -l < "$TMP_LIST.uniq" | tr -d ' ')
echo "[INFO] $TOTAL files selected."

MAX_BYTES=300000

# ---------- write dump ----------
{
  echo "################################################################"
  echo "# AlgoForge R2 code dump"
  echo "# Generated: $(date '+%Y-%m-%d %H:%M:%S')"
  echo "# Root: $ROOT"
  echo "################################################################"
  echo
  echo "## ENVIRONMENT"
  echo "branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo n/a)"
  echo "commit: $(git rev-parse --short HEAD 2>/dev/null || echo n/a)"
  echo "node:   $(node -v 2>/dev/null || echo n/a)"
  echo "pnpm:   $(pnpm -v 2>/dev/null || echo n/a)"
  echo
  echo "## GIT STATUS (--short)"
  git status --short 2>/dev/null || echo "n/a"
  echo
  echo "## CALL-SITE SCAN (compileScript / loadScript / saveScript / .load( )"
  grep -rnE 'compileScript|loadScript|saveScript|\.load\(' "$W" "$A" "$C" packages/visualizer-core/src --include='*.ts' --include='*.tsx' 2>/dev/null \
    | grep -vE 'node_modules|/dist/|\.next/' | tr -d '\r' || echo "(none)"
  echo
  echo "## FILE INDEX ($TOTAL files)"
  nl -w3 -s'. ' "$TMP_LIST.uniq"
  echo
  while IFS= read -r f; do
    [[ -f "$f" ]] || continue
    bytes=$(wc -c < "$f" | tr -d ' ')
    if (( bytes > MAX_BYTES )); then
      echo "================================================================"
      echo "FILE: $f"
      echo "SKIPPED: file too large ($bytes bytes > $MAX_BYTES)"
      echo "=== END FILE: $f ==="
      echo
      continue
    fi
    lines=$(wc -l < "$f" | tr -d ' ')
    echo "================================================================"
    echo "FILE: $f"
    echo "LINES: $lines   BYTES: $bytes"
    echo "----------------------------------------------------------------"
    tr -d '\r' < "$f"
    echo
    echo "=== END FILE: $f ==="
    echo
  done < "$TMP_LIST.uniq"

  echo "################################################################"
  echo "## MISSING (requested but not found)"
  if (( ${#MISSING[@]} == 0 )); then echo "(none)"; else printf '%s\n' "${MISSING[@]}"; fi
  echo "################################################################"
} > "$TMP_OUT"

mv -f "$TMP_OUT" "$OUT"

echo "[SUCCESS] Wrote $OUT ($(wc -c < "$OUT" | tr -d ' ') bytes, $TOTAL files)"
if (( ${#MISSING[@]} > 0 )); then
  echo "[WARN] ${#MISSING[@]} requested path(s) not found (listed at the end of the dump):"
  printf '  - %s\n' "${MISSING[@]}"
fi
echo "[INFO] Upload $OUT in your next message."
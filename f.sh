#!/usr/bin/env bash
# collect-r4.sh — read-only source collector for AlgoForge R4 (ForgeCode Runtime)
# Run from the AlgoForge repository root in Git Bash:  bash collect-r4.sh
# Writes only: r4-code-dump.txt  (never modifies application source files)

set -Eeuo pipefail

OUT="r4-code-dump.txt"
MAX_FILE_BYTES=250000        # per-file cap; larger files are truncated (head) with a notice
TMP_MISSING="$(mktemp)"
TMP_INCLUDED="$(mktemp)"
TMP_SKIPPED="$(mktemp)"
trap 'rm -f "$TMP_MISSING" "$TMP_INCLUDED" "$TMP_SKIPPED"' EXIT

err() { echo "ERROR: $*" >&2; exit 1; }
info() { echo "[collect-r4] $*"; }

# ---------------------------------------------------------------------------
# 1. Verify repository root
# ---------------------------------------------------------------------------
[[ -f package.json ]]                      || err "package.json not found. Run from the AlgoForge repo root."
[[ -f pnpm-workspace.yaml ]]               || err "pnpm-workspace.yaml not found. Wrong directory?"
[[ -d packages/visualizer-core/src ]]      || err "packages/visualizer-core/src not found. Wrong directory?"
[[ -d apps/web/src ]]                      || err "apps/web/src not found. Wrong directory?"
[[ -d packages/contracts/src ]]            || err "packages/contracts/src not found. Wrong directory?"
info "Repository root verified: $(pwd)"

# ---------------------------------------------------------------------------
# 2. Exclusion rules (secrets, build output, vcs, deps, binaries)
# ---------------------------------------------------------------------------
is_excluded() {
  local p="$1"
  case "$p" in
    *"/.git/"*|.git/*|*"/node_modules/"*|node_modules/*|*"/.next/"*|.next/*) return 0 ;;
    *"/dist/"*|dist/*|*"/build/"*|build/*|*"/coverage/"*|coverage/*|*"/out/"*) return 0 ;;
    *"/.turbo/"*|*"/.cache/"*|*"/playwright-report/"*|*"/test-results/"*) return 0 ;;
  esac
  local base; base="$(basename "$p")"
  case "$base" in
    .env|.env.*|*.env|*.pem|*.key|*.p12|*.pfx|*.crt|id_rsa*|*credentials*|*secret*|*.secrets*) return 0 ;;
    *.png|*.jpg|*.jpeg|*.gif|*.webp|*.ico|*.mp4|*.mov|*.woff|*.woff2|*.ttf|*.otf|*.zip|*.tgz|*.gz) return 0 ;;
    pnpm-lock.yaml|package-lock.json|yarn.lock|*.tsbuildinfo|r4-code-dump.txt) return 0 ;;
  esac
  return 1
}

# ---------------------------------------------------------------------------
# 3. Output helpers
# ---------------------------------------------------------------------------
: > "$OUT"

emit() { printf '%s\n' "$*" >> "$OUT"; }

section() {
  emit ""
  emit "################################################################################"
  emit "## $*"
  emit "################################################################################"
}

add_file() {
  local f="$1"
  if [[ ! -f "$f" ]]; then
    echo "$f" >> "$TMP_MISSING"
    return 0
  fi
  if is_excluded "$f"; then
    echo "$f (excluded by safety rules)" >> "$TMP_SKIPPED"
    return 0
  fi
  # avoid duplicates
  if grep -Fxq "$f" "$TMP_INCLUDED" 2>/dev/null; then
    return 0
  fi
  local size; size=$(wc -c < "$f" | tr -d ' ')
  emit ""
  emit "================================================================================"
  emit "FILE: $f  (${size} bytes)"
  emit "================================================================================"
  if (( size > MAX_FILE_BYTES )); then
    head -c "$MAX_FILE_BYTES" "$f" >> "$OUT"
    emit ""
    emit "[... TRUNCATED: file is ${size} bytes, kept first ${MAX_FILE_BYTES} ...]"
  else
    cat "$f" >> "$OUT"
    # ensure trailing newline
    [[ -n "$(tail -c1 "$f")" ]] && emit ""
  fi
  echo "$f" >> "$TMP_INCLUDED"
}

# add every matching file under a directory (recursive), skipping excluded paths
add_tree() {
  local dir="$1"; shift
  if [[ ! -d "$dir" ]]; then
    echo "$dir/ (directory)" >> "$TMP_MISSING"
    return 0
  fi
  local f
  while IFS= read -r -d '' f; do
    add_file "${f#./}"
  done < <(find "$dir" \
      \( -name node_modules -o -name .next -o -name dist -o -name coverage -o -name .git -o -name build \) -prune -o \
      -type f \( "$@" \) -print0 | sort -z)
}

list_dir() {
  local dir="$1"
  emit ""
  emit "--- listing: $dir ---"
  if [[ -d "$dir" ]]; then
    find "$dir" \
      \( -name node_modules -o -name .next -o -name dist -o -name coverage -o -name .git -o -name build \) -prune -o \
      -print | sort >> "$OUT"
  else
    emit "(directory does not exist)"
    echo "$dir/ (directory)" >> "$TMP_MISSING"
  fi
}

TS_PATTERNS=( -name '*.ts' -o -name '*.tsx' -o -name '*.mts' -o -name '*.cts' )

# ---------------------------------------------------------------------------
# 4. Header + Git state
# ---------------------------------------------------------------------------
section "HEADER"
emit "AlgoForge R4 collection dump"
emit "Generated: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
emit "Root: $(pwd)"
emit "Node: $(node --version 2>/dev/null || echo 'node not found')"
emit "pnpm: $(pnpm --version 2>/dev/null || echo 'pnpm not found')"

section "GIT STATE (read-only)"
if command -v git >/dev/null 2>&1 && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  emit "branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
  emit "head:   $(git rev-parse --short HEAD 2>/dev/null || echo '?')"
  emit ""
  emit "--- git status --short ---"
  git status --short >> "$OUT" 2>&1 || true
  emit ""
  emit "--- last 15 commits ---"
  git log --oneline -n 15 >> "$OUT" 2>&1 || true
  emit ""
  emit "--- unmerged paths (conflicts) ---"
  git diff --name-only --diff-filter=U >> "$OUT" 2>&1 || true
else
  emit "(git unavailable or not a git repository)"
fi

# ---------------------------------------------------------------------------
# 5. Directory listings
# ---------------------------------------------------------------------------
section "DIRECTORY LISTINGS"
list_dir "packages/visualizer-core"
list_dir "packages/visualizer-core/src/forge"
list_dir "packages/contracts/src"
list_dir "apps/web/src/lib"
list_dir "apps/web/src/lib/forge"
list_dir "apps/web/src/lib/visualizer"
list_dir "apps/web/src/components/visualizers"
list_dir "apps/web/src/app"
list_dir ".github"

# ---------------------------------------------------------------------------
# 6. Root + workspace manifests and config
# ---------------------------------------------------------------------------
section "ROOT MANIFESTS AND CONFIG"
for f in package.json pnpm-workspace.yaml .npmrc .nvmrc .pnpmfile.cjs .gitignore \
         .github/workflows/ci.yml tsconfig.json tsconfig.base.json eslint.config.mjs; do
  add_file "$f"
done

section "PACKAGE MANIFESTS / TSCONFIG / VITEST / ESLINT"
for f in \
  packages/visualizer-core/package.json packages/visualizer-core/tsconfig.json packages/visualizer-core/vitest.config.ts \
  packages/contracts/package.json packages/contracts/tsconfig.json \
  packages/analysis/package.json packages/db/package.json \
  apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts \
  apps/web/eslint.config.mjs apps/web/next.config.ts apps/web/next-env.d.ts \
  apps/web/postcss.config.mjs apps/web/tailwind.config.ts \
  apps/api/package.json apps/api/tsconfig.json apps/api/vitest.config.ts apps/api/eslint.config.mjs \
  apps/api/src/middleware/security-headers.ts apps/api/src/app.ts ; do
  add_file "$f"
done

# ---------------------------------------------------------------------------
# 7. visualizer-core (entire src: registry, op meta, script, adapters, catalog)
# ---------------------------------------------------------------------------
section "packages/visualizer-core/src (full source)"
add_tree "packages/visualizer-core/src" "${TS_PATTERNS[@]}"

# ---------------------------------------------------------------------------
# 8. Shared limits and contracts
# ---------------------------------------------------------------------------
section "packages/contracts (limits, visualizations, index)"
for f in packages/contracts/src/limits.ts packages/contracts/src/index.ts \
         packages/contracts/src/visualizations.ts packages/contracts/src/visualizations.test.ts \
         packages/contracts/src/common.ts packages/contracts/src/smoke.test.ts; do
  add_file "$f"
done

# ---------------------------------------------------------------------------
# 9. Web app: visualizer engine/store/script/core + R2 UI + integration points
# ---------------------------------------------------------------------------
section "apps/web visualizer engine / script / core"
add_tree "apps/web/src/components/visualizers/engine"  "${TS_PATTERNS[@]}"
add_tree "apps/web/src/components/visualizers/script"  "${TS_PATTERNS[@]}"
add_tree "apps/web/src/components/visualizers/core"    "${TS_PATTERNS[@]}"

section "apps/web visualizer UI (R2 integration points)"
add_tree "apps/web/src/components/visualizers/ui" "${TS_PATTERNS[@]}"

section "apps/web integration: workspace, assistant, share, layout, existing lib/forge"
for f in \
  apps/web/src/lib/workspace/VisualizerApi.ts apps/web/src/lib/workspace/VisualizerApi.test.ts \
  apps/web/src/lib/workspace/store.ts \
  apps/web/src/lib/assistant/context.ts apps/web/src/lib/assistant/context-core.ts \
  apps/web/src/components/share/SharedView.tsx \
  apps/web/src/app/layout.tsx "apps/web/src/app/algos/[slug]/page.tsx" \
  apps/web/src/smoke.test.ts apps/web/src/lib/utils.ts apps/web/src/lib/types.ts ; do
  add_file "$f"
done
add_tree "apps/web/src/lib/forge"       "${TS_PATTERNS[@]}"
add_tree "apps/web/src/lib/visualizer"  "${TS_PATTERNS[@]}"

# ---------------------------------------------------------------------------
# 10. Targeted symbol searches (read-only grep, capped)
# ---------------------------------------------------------------------------
grep_section() {
  local title="$1" pattern="$2"
  emit ""
  emit "--- grep: $title  [pattern: $pattern] ---"
  grep -RIn --include='*.ts' --include='*.tsx' --include='*.mjs' --include='*.json' \
       --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist --exclude-dir=coverage --exclude-dir=.git \
       -E "$pattern" packages apps 2>/dev/null | head -n 150 >> "$OUT" || true
}

section "SYMBOL SEARCHES (R3 verification and integration points)"
grep_section "R3 exports"                 'ARG_EXAMPLES|export (function|const) (opsOf|findDsType|closest)|OP_ARGS'
grep_section "loadScriptText / scriptText" 'loadScriptText|scriptText'
grep_section "compileScript / analyzeScript" 'export (function|const) (compileScript|analyzeScript)|rejectedOps'
grep_section "LIMITS definitions"         'LIMITS\b|beatsPerStep|maxChars'
grep_section "visualizer-core imports in web" '@algoforge/visualizer-core'
grep_section "existing forge references"   'forge|Forge'
grep_section "iframe / srcdoc / sandbox / Worker patterns" 'srcdoc|<iframe|sandbox=|new Worker|Blob\('
grep_section "CSP / security headers"      'Content-Security-Policy|frame-ancestors|connect-src|worker-src'
grep_section "package exports / subpaths"  '"exports"|"main"|"types"|catalog-scripts'

# ---------------------------------------------------------------------------
# 11. Package scripts summary (names only, no env values)
# ---------------------------------------------------------------------------
section "PACKAGE SCRIPTS SUMMARY"
for pj in package.json apps/web/package.json apps/api/package.json packages/visualizer-core/package.json packages/contracts/package.json; do
  if [[ -f "$pj" ]]; then
    emit ""
    emit "--- $pj: scripts ---"
    node -e "const p=require('./$pj');console.log(JSON.stringify({name:p.name,scripts:p.scripts||{},exports:p.exports||null,main:p.main||null},null,2))" >> "$OUT" 2>&1 || emit "(could not parse $pj)"
  fi
done

# ---------------------------------------------------------------------------
# 12. Missing / skipped report and R3 quick check
# ---------------------------------------------------------------------------
section "COLLECTION REPORT"
emit "--- files expected but MISSING ---"
if [[ -s "$TMP_MISSING" ]]; then sort -u "$TMP_MISSING" >> "$OUT"; else emit "(none)"; fi
emit ""
emit "--- files skipped by safety rules ---"
if [[ -s "$TMP_SKIPPED" ]]; then sort -u "$TMP_SKIPPED" >> "$OUT"; else emit "(none)"; fi

r3_check() {
  local label="$1" pattern="$2"
  if grep -RIlE --include='*.ts' --include='*.tsx' --exclude-dir=node_modules -e "$pattern" packages apps >/dev/null 2>&1; then
    emit "  [found]   $label"
  else
    emit "  [MISSING] $label"
  fi
}
emit ""
emit "--- R3/R2 quick presence check ---"
r3_check "ARG_EXAMPLES export"        'ARG_EXAMPLES'
r3_check "opsOf"                      'opsOf'
r3_check "findDsType"                 'findDsType'
r3_check "OP_ARGS"                    'OP_ARGS'
r3_check "analyzeScript"              'analyzeScript'
r3_check "rejectedOps"                'rejectedOps'
r3_check "loadScriptText (R2)"        'loadScriptText'
r3_check "closest() helper"           'function closest|const closest'

# ---------------------------------------------------------------------------
# 13. Final summary
# ---------------------------------------------------------------------------
INC=$(wc -l < "$TMP_INCLUDED" | tr -d ' ')
MIS=$( [[ -s "$TMP_MISSING" ]] && sort -u "$TMP_MISSING" | wc -l | tr -d ' ' || echo 0 )
SKP=$( [[ -s "$TMP_SKIPPED" ]] && sort -u "$TMP_SKIPPED" | wc -l | tr -d ' ' || echo 0 )
SZ=$(wc -c < "$OUT" | tr -d ' ')

echo ""
echo "=============================================="
echo " R4 collection summary"
echo "=============================================="
echo " Output file     : $OUT"
echo " Output size     : ${SZ} bytes"
echo " Files included  : ${INC}"
echo " Files missing   : ${MIS}  (expected for forge/ dirs, they do not exist yet)"
echo " Files skipped   : ${SKP}  (safety exclusions)"
echo "----------------------------------------------"
if [[ -s "$TMP_MISSING" ]]; then
  echo " Missing entries:"
  sort -u "$TMP_MISSING" | sed 's/^/   - /'
fi
echo "----------------------------------------------"
echo " Review $OUT for anything sensitive before sharing."
echo " No application source files were modified."
echo "=============================================="
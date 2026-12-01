#!/usr/bin/env bash
# collect-r7.sh - read-only collector for AlgoForge R7.
# Writes r7-code-dump.txt. Does not modify any source file.
set -Eeuo pipefail
trap 'echo "collect-r7.sh failed at line $LINENO" >&2' ERR

OUT="r7-code-dump.txt"
TMP="$(mktemp -d)"
SEEN="$TMP/seen.txt"
MISSING="$TMP/missing.txt"
SKIPPED="$TMP/skipped.txt"
: > "$SEEN"; : > "$MISSING"; : > "$SKIPPED"
trap 'rm -rf "$TMP"' EXIT

# ---- 1. Verify repo root ----
for p in package.json pnpm-workspace.yaml apps/web apps/api packages/contracts packages/db packages/analysis packages/visualizer-core; do
  if [ ! -e "$p" ]; then
    echo "ERROR: '$p' not found. Run this from the AlgoForge repo root." >&2
    exit 1
  fi
done

: > "$OUT"

sep() {
  {
    echo
    echo "################################################################"
    echo "## $1"
    echo "################################################################"
  } >> "$OUT"
}

is_secret() {
  case "$(basename "$1")" in
    .env|.env.*|*.pem|*.key|*.p12|*.pfx|id_rsa*|*.secret|*.secrets|credentials*) return 0 ;;
  esac
  return 1
}

add_file() {
  local f="${1#./}"
  if grep -Fxq -- "$f" "$SEEN"; then return 0; fi
  if [ ! -f "$f" ]; then
    echo "$f" >> "$MISSING"; return 0
  fi
  if is_secret "$f"; then
    echo "$f (secret-pattern)" >> "$SKIPPED"; return 0
  fi
  if ! grep -qI . "$f" 2>/dev/null && [ -s "$f" ]; then
    echo "$f (binary)" >> "$SKIPPED"; return 0
  fi
  echo "$f" >> "$SEEN"
  {
    echo
    echo "===== FILE: $f ($(wc -l < "$f") lines) ====="
    cat "$f"
    echo
    echo "===== END FILE: $f ====="
  } >> "$OUT"
}

# All source-like files, excluding junk and secrets.
list_sources() {
  find apps packages -type f \
    \( -name '*.ts' -o -name '*.tsx' -o -name '*.prisma' -o -name '*.sql' -o -name '*.json' -o -name '*.mjs' \) \
    -not -path '*/node_modules/*' -not -path '*/.next/*' -not -path '*/dist/*' \
    -not -path '*/.turbo/*' -not -name '*.tsbuildinfo' -not -name 'package.json.bak' \
    -not -name '.env*' -print0
}

# ---- 2. Environment (read-only) ----
sep "ENVIRONMENT"
{
  echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "node: $(node -v 2>&1 || echo missing)"
  echo "pnpm: $(pnpm -v 2>&1 || echo missing)"
  echo "git branch: $(git rev-parse --abbrev-ref HEAD 2>&1 || echo n/a)"
  echo "--- git status --short (dirty work shows here) ---"
  git status --short 2>&1 || true
  echo "--- last 15 commits ---"
  git log --oneline -15 2>&1 || true
} >> "$OUT"

# ---- 3. Root and manifests ----
sep "ROOT AND PACKAGE MANIFESTS"
for f in package.json pnpm-workspace.yaml .nvmrc .npmrc .pnpmfile.cjs docker-compose.yml \
         .github/workflows/ci.yml \
         apps/web/package.json apps/web/tsconfig.json apps/web/vitest.config.ts \
         apps/web/next.config.ts apps/web/eslint.config.mjs apps/web/components.json \
         apps/api/package.json apps/api/tsconfig.json apps/api/vitest.config.ts \
         apps/api/tsup.config.ts apps/api/eslint.config.mjs \
         packages/analysis/package.json packages/contracts/package.json \
         packages/db/package.json packages/visualizer-core/package.json \
         packages/visualizer-core/vitest.config.ts; do
  add_file "$f"
done

# ---- 4. Library checks (read-only) ----
sep "INSTALLED LIBRARY CHECKS"
{
  for pkg in @monaco-editor/react monaco-editor zustand immer; do
    d="apps/web/node_modules/$pkg"
    if [ -d "$d" ]; then
      echo "$pkg: installed, version $(grep -m1 '"version"' "$d/package.json" | tr -d ' ,')"
    else
      echo "$pkg: NOT found in apps/web/node_modules"
    fi
  done
  if [ -d apps/web/node_modules/@monaco-editor/react/dist ]; then
    echo "DiffEditor mentions in @monaco-editor/react types:"
    grep -rho "DiffEditor[A-Za-z]*" apps/web/node_modules/@monaco-editor/react/dist/*.d.ts 2>/dev/null | sort | uniq -c || true
  fi
} >> "$OUT"

# ---- 5. Database ----
sep "PRISMA SCHEMA, MIGRATIONS, SEED"
add_file packages/db/prisma/schema.prisma
add_file packages/db/prisma/seed.ts
add_file packages/db/prisma/verify-phase5.ts
add_file packages/db/src/index.ts
{
  echo
  echo "--- migrations directory ---"
  ls -1 packages/db/prisma/migrations 2>&1 || true
} >> "$OUT"
for f in packages/db/prisma/migrations/20261104144224_phase5_data_model/migration.sql \
         packages/db/prisma/migrations/20261116000000_phase1_foundation/migration.sql \
         packages/db/prisma/migrations/20261127000000_r1_drop_forge/migration.sql \
         packages/db/prisma/migrations/20261129000000_r5_visualization_forge/migration.sql \
         packages/db/prisma/migration_lock.toml; do
  add_file "$f"
done

# ---- 6. Contracts and analysis package ----
sep "CONTRACTS AND ANALYSIS PACKAGE"
for f in packages/contracts/src/{analysis,visualizations,forge,forge-inputs,stored-results,shares,limits,registry,routes,errors,explain,capabilities,common,index,openapi,users}.ts \
         packages/contracts/src/{visualizations,forge-inputs,forge-repair,analysis-schemas.smoke}.test.ts \
         packages/analysis/src/index.ts packages/analysis/src/schema.ts; do
  add_file "$f"
done

# ---- 7. API: prompts, services, repos, serializers, routes ----
sep "API: ANALYSIS, VISUALIZATION, SHARE, PROMPTS"
for f in apps/api/src/prompts/{analysis.prompt,assistant.prompt,forge.prompt,visualize.prompt}.ts \
         apps/api/src/services/{analysis.service,ai.service,visualization.service,visualization-generate.service,forge-generate.service,public-share.service,share.service,script.service,quota.service,capabilities.service,explanation-session.service}.ts \
         apps/api/src/services/lib/{ai-output,cache-version,layered-cache,share-cache}.ts \
         apps/api/src/services/providers/{ai-provider,gemini.provider,provider-factory,provider-factory.test}.ts \
         apps/api/src/repositories/{analysis,visualization,share,ai-usage}.repository.ts \
         apps/api/src/serializers/{analysis,visualization,share,dates}.ts \
         apps/api/src/controllers/{analysis,visualization,share}.controller.ts \
         apps/api/src/routes/{analysis,visualizations,share,shares}.ts \
         apps/api/src/validation/{analysis,visualization,share,common,code-limits.test}.ts \
         apps/api/src/utils/ai-cache-keys.ts apps/api/src/utils/capabilities.ts \
         apps/api/src/test-fixtures/scripts.ts \
         apps/api/src/app.ts apps/api/src/config/env.ts \
         apps/api/scripts/eval-forge.ts apps/api/scripts/eval-visualize.ts; do
  add_file "$f"
done

# ---- 8. Web: dashboard, editor, visualizer UI, workspace ----
sep "WEB: DASHBOARD, EDITOR, WORKSPACE, VISUALIZER UI"
D=apps/web/src/components/DashBoard
for f in $D/{Analysis,AnalysisFeature,analysis-history,AnalysisHistoryFeature,DashBoard,DashboardGate,Toolbar,TitleBar,AiChatDrawer,WorkspaceEditor,FeaturePanel,Markdown,ShareModal,Setting,SampleAnalysis,SampleHistory,Resize,CodeSizeBadge}.tsx \
         apps/web/src/components/share/SharedView.tsx \
         apps/web/src/components/CodeEditor/{CodeEditor.tsx,constants.ts,types.ts,index.ts,lib/monacoTheme.ts,lib/formatters.ts,lib/pythonProvider.ts,EditorToolbar.tsx,EditorStatusBar.tsx} \
         apps/web/src/app/dashboard/page.tsx "apps/web/src/app/dashboard/[id]/page.tsx" \
         "apps/web/src/app/s/[shareId]/page.tsx" "apps/web/src/app/s/[shareId]/layout.tsx" \
         apps/web/src/app/visualizer/page.tsx apps/web/src/app/layout.tsx; do
  add_file "$f"
done
V=apps/web/src/components/visualizers/ui
for f in $V/{SavedWork,VisualizerPanel,TransportBar,PlayerChrome,ScriptDrawer,ScriptEditor,LazyScriptEditor,InputPanel,ForgeBadge,ExamplesMenu,index}.ts* \
         $V/{SavedWork,ScriptDrawer,ScriptDrawer.forge,TransportBar,TransportBar.fidelity,InputPanel,ExamplesMenu}.test.ts; do
  add_file "$f"
done
W=apps/web/src/lib
for f in $W/workspace/*.ts $W/forge/*.ts $W/assistant/*.ts $W/api/*.ts $W/query/*.ts* \
         $W/navEvents.ts $W/analysisStatus.ts $W/types.ts $W/share/target.ts \
         $W/auth/featureState.ts $W/auth/useFeatureState.ts $W/featureFlags.ts $W/featureStatus.ts \
         $W/productFacts.ts $W/complexity.ts $W/utils.ts; do
  add_file "$f"
done
for f in apps/web/src/components/visualizers/engine/{store,instance,controller,types}.ts \
         apps/web/src/components/visualizers/script/{compile,storage,index}.ts \
         apps/web/src/hooks/*.ts; do
  add_file "$f"
done

# ---- 9. Discovery by symbol (call sites and importers) ----
sep "DISCOVERED FILES (symbol search across apps/ and packages/)"
SYMS='NAV_EVENT|useVisualize|runAnalysis|startRun|openAnalysis|useWorkspaceDraft|insertIntoEditor|AIChatDrawer|AiChatDrawer|ResultsScreen|isExplainerOpen|DiffEditor|analysisId|ANALYSIS_PROMPT_VERSION|BreakdownSchema|parseStoredAnalysisResult|SavedWork|savedVisualization|useForge|from "zustand|from '"'"'zustand|window\.confirm'
list_sources | xargs -0 grep -lE -- "$SYMS" 2>/dev/null | sort -u > "$TMP/discovered.txt" || true
while IFS= read -r f; do
  [ -n "$f" ] && add_file "$f"
done < "$TMP/discovered.txt"

# Related tests by path.
list_sources | tr '\0' '\n' | grep -E '\.test\.tsx?$' | grep -Ei 'analy|visualiz|workspace|forge|share|assistant|explain|saved|history|prompt|serializ' | sort -u > "$TMP/tests.txt" || true
while IFS= read -r f; do
  [ -n "$f" ] && add_file "$f"
done < "$TMP/tests.txt"

# ---- 10. Symbol index with line numbers ----
sep "SYMBOL INDEX (file:line for each key symbol)"
for s in NAV_EVENT useVisualize runAnalysis startRun openAnalysis useWorkspaceDraft insertIntoEditor \
         AIChatDrawer AiChatDrawer ResultsScreen isExplainerOpen DiffEditor analysisId \
         ANALYSIS_PROMPT_VERSION parseStoredAnalysisResult "window.confirm"; do
  {
    echo
    echo "--- $s ---"
    list_sources | xargs -0 grep -nF -- "$s" 2>/dev/null | grep -v '^r7-code-dump' || echo "(no matches)"
  } >> "$OUT"
done

# ---- 11. Tree of relevant folders ----
sep "FILE TREE OF RELEVANT FOLDERS"
for d in apps/web/src/components/DashBoard apps/web/src/lib apps/api/src/services apps/api/src/prompts packages/contracts/src packages/analysis/src; do
  {
    echo "--- $d ---"
    find "$d" -type f -not -path '*/node_modules/*' | sort
  } >> "$OUT"
done

# ---- 12. Missing and skipped ----
sep "MISSING FILES AND UNRESOLVED ITEMS"
{
  echo "Files I looked for that do not exist:"
  if [ -s "$MISSING" ]; then sort -u "$MISSING"; else echo "(none)"; fi
  echo
  echo "Files skipped on purpose (secret pattern or binary):"
  if [ -s "$SKIPPED" ]; then sort -u "$SKIPPED"; else echo "(none)"; fi
} >> "$OUT"

sep "SUMMARY"
{
  echo "files included: $(wc -l < "$SEEN")"
  echo "files missing:  $(sort -u "$MISSING" | wc -l)"
  echo "dump size:      $(wc -c < "$OUT") bytes"
} >> "$OUT"

echo "Done. Wrote $OUT"
echo "included: $(wc -l < "$SEEN") files | missing: $(sort -u "$MISSING" | wc -l) | size: $(wc -c < "$OUT") bytes"
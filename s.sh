#!/usr/bin/env bash
OUT=dump.txt
: > "$OUT"

W=apps/web/src
V=$W/components/visualizers

section () { printf '\n\n===== %s =====\n' "$1" >> "$OUT"; }

dump () {
  if [ -f "$1" ]; then
    section "FILE: $1 ($(wc -l < "$1") lines)"
    head -n "${2:-400}" "$1" >> "$OUT"
  else
    section "MISSING: $1"
  fi
}

# 1. Who uses the drawer and the editor
section "GREP: drawer and editor usage"
grep -rn "ScriptDrawer\|LazyScriptEditor\|ScriptEditor" $W \
  --include=*.ts --include=*.tsx >> "$OUT"

# 2. Who uses the default script
section "GREP: default script and catalog scripts"
grep -rn "catalog-scripts\|CATALOG_SCRIPTS\|defaultScript\|DEFAULT_SCRIPT\|initialScript\|STARTER\|starter" \
  apps packages --include=*.ts --include=*.tsx \
  --exclude-dir=node_modules >> "$OUT"

# 3. Who uses autorun and mount effects
section "GREP: autorun and mount"
grep -rn "autoRun\|autorun\|runOnMount\|autoPlay\|autoplay" $V $W/lib/workspace \
  --include=*.ts --include=*.tsx >> "$OUT"

# 4. Who uses scriptFile and script storage
section "GREP: scriptFile and storage"
grep -rn "scriptFile\|script/storage\|loadScript\|saveScript" $W \
  --include=*.ts --include=*.tsx >> "$OUT"

# 5. Core files
dump $V/ui/VisualizerPanel.tsx 600
dump $V/ui/index.ts 100
dump $V/ui/ScriptDrawer.tsx 300
dump $V/ui/PlayerChrome.tsx 250
dump $V/ui/InputPanel.tsx 250
dump $V/ui/ExamplesMenu.tsx 200
dump $V/ui/hotkeys.ts 100
dump $V/ui/useTransportHotkeys.ts 100
dump $V/ui/scriptFile.ts 150
dump $V/script/index.ts 80
dump $V/script/storage.ts 150

# 6. State
dump $W/lib/workspace/store.ts 600
dump $W/lib/workspace/VisualizerApi.ts 300
dump $W/lib/forge/store.ts 300

# 7. Entry points
dump $W/app/visualizer/page.tsx 150
dump $W/components/DashBoard/WorkspaceEditor.tsx 300
dump $W/components/algos/EmbeddedPlayer.tsx 250

# 8. Catalog scripts
dump packages/visualizer-core/src/catalog-scripts/index.ts 120

echo "Done. $(wc -c < "$OUT") bytes in $OUT"
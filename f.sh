#!/usr/bin/env bash
# =============================================================================
# phase2.sh - AlgoForge R2: Finish Visualizer UX (Git Bash compatible)
#
#   ./phase2.sh                 apply R2, then run validation
#   ./phase2.sh --no-validate   apply only
#   ./phase2.sh --rollback [d]  restore the files changed by a previous run
#                               (default: the newest .phase2-backup/r2-* folder)
#
# Design: every edit is defined once inside apply_all(). It runs twice: first as a
# DRY RUN (checks every expected source pattern, touches nothing), then for real.
# If anything fails while applying, the files changed so far are restored.
# =============================================================================
set -Eeuo pipefail

MODE="apply"
DO_VALIDATE=1
ROLLBACK_DIR=""

usage() {
  sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-validate) DO_VALIDATE=0 ;;
    --rollback)
      MODE="rollback"
      next="${2:-}"
      if [[ -n "$next" && "${next:0:2}" != "--" ]]; then ROLLBACK_DIR="$next"; shift; fi
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[ERROR] Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

# ----------------------------------------------------------------------------- logging
info()  { echo "[INFO] $*"; }
warn()  { echo "[WARN] $*"; }
APPLYING=0
BACKUP_DIR=""
MANIFEST=""
WORK=""

rollback_dir() {
  local dir="$1" manifest="$1/manifest.txt" kind path
  [[ -f "$manifest" ]] || { echo "[ERROR] No manifest in $dir" >&2; return 1; }
  while IFS=' ' read -r kind path; do
    [[ -n "${kind:-}" ]] || continue
    case "$kind" in
      M) cp -p "$dir/files/$path" "$path" && echo "[ROLLBACK] restored $path" ;;
      C) rm -f -- "$path" && echo "[ROLLBACK] removed $path" ;;
    esac
  done < "$manifest"
}

die() {
  echo "[ERROR] $*" >&2
  if [[ "$APPLYING" -eq 1 ]]; then
    APPLYING=0
    echo "[ERROR] Restoring the files changed by this run..." >&2
    rollback_dir "$BACKUP_DIR" || echo "[ERROR] Automatic rollback failed. Originals are in $BACKUP_DIR/files" >&2
  fi
  exit 1
}

on_err() {
  local rc=$? line="$1" cmd="$2"
  trap - ERR
  echo "[ERROR] Unexpected failure (exit $rc) at line $line: $cmd" >&2
  if [[ "$APPLYING" -eq 1 ]]; then
    APPLYING=0
    echo "[ERROR] Restoring the files changed by this run..." >&2
    rollback_dir "$BACKUP_DIR" || echo "[ERROR] Automatic rollback failed. Originals are in $BACKUP_DIR/files" >&2
  fi
  exit "$rc"
}
trap 'on_err $LINENO "$BASH_COMMAND"' ERR
cleanup() { if [[ -n "$WORK" && -d "$WORK" ]]; then rm -rf "$WORK"; fi; }
trap cleanup EXIT

# ----------------------------------------------------------------------------- repository root
echo "[CHECK] Validating repository"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || die "Not inside a Git repository. Run this from the AlgoForge repo."
cd "$ROOT"
for p in package.json pnpm-workspace.yaml apps/web/src apps/api/src packages/contracts/src packages/visualizer-core/src; do
  [[ -e "$p" ]] || die "Wrong directory? '$p' is missing in $ROOT"
done
grep -q '"name": "algoforge"' package.json || die "package.json is not the AlgoForge root manifest."

if [[ "$MODE" == "rollback" ]]; then
  if [[ -z "$ROLLBACK_DIR" ]]; then
    ROLLBACK_DIR="$(ls -1d .phase2-backup/r2-* 2>/dev/null | sort | tail -n 1 || true)"
  fi
  [[ -n "$ROLLBACK_DIR" && -d "$ROLLBACK_DIR" ]] || die "No backup folder found to roll back."
  info "Rolling back from $ROLLBACK_DIR"
  rollback_dir "$ROLLBACK_DIR" || die "Rollback failed."
  echo "[SUCCESS] Rollback finished."
  exit 0
fi

echo "[INFO] Starting R2 implementation"

# ----------------------------------------------------------------------------- tools
for t in git node pnpm grep cp mkdir date sort tail sed rm dirname; do
  command -v "$t" >/dev/null 2>&1 || die "Required tool not found on PATH: $t"
done
info "node $(node -v) | pnpm $(pnpm -v 2>/dev/null || echo '?') | git $(git --version | awk '{print $3}')"
info "branch: $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?')"
[[ -d node_modules ]] || warn "node_modules not found: run 'pnpm install' before validation."

info "git status --short:"
if [[ -n "$(git status --short)" ]]; then git status --short | sed 's/^/        /'; else echo "        (clean)"; fi

TARGETS=(
  "apps/web/src/components/visualizers/engine/store.ts"
  "apps/web/src/components/visualizers/engine/instance.ts"
  "apps/web/src/components/visualizers/ui/ScriptDrawer.tsx"
  "apps/web/src/components/visualizers/ui/SavedWork.tsx"
  "apps/web/src/components/visualizers/ui/VisualizerPanel.tsx"
  "apps/web/src/components/visualizers/ui/TransportBar.tsx"
  "apps/web/src/components/visualizers/ui/PlayerChrome.tsx"
  "apps/web/src/components/share/SharedView.tsx"
  "apps/web/src/app/algos/[slug]/page.tsx"
  "apps/web/src/lib/workspace/VisualizerApi.ts"
  "apps/web/src/lib/workspace/store.ts"
  "apps/web/src/lib/assistant/context.ts"
  "apps/web/src/lib/auth/featureState.ts"
  "packages/contracts/src/capabilities.ts"
  "apps/api/src/utils/capabilities.ts"
  "packages/visualizer-core/src/catalog-scripts/index.ts"
  "packages/visualizer-core/package.json"
)
for f in "${TARGETS[@]}"; do [[ -f "$f" ]] || die "Expected file is missing: $f"; done
if [[ -n "$(git status --porcelain -- "${TARGETS[@]}")" ]]; then
  warn "Some R2 target files already have uncommitted changes (kept in backups, pattern checks still apply):"
  git status --short -- "${TARGETS[@]}" | sed 's/^/        /'
fi

grep -q '"./catalog-scripts"' packages/visualizer-core/package.json || die "visualizer-core no longer exports ./catalog-scripts"
grep -q 'export const CATALOG_SCRIPTS' packages/visualizer-core/src/catalog-scripts/index.ts || die "CATALOG_SCRIPTS export not found"
grep -q 'export const STARTER_CODE' apps/web/src/lib/workspace/store.ts || die "STARTER_CODE export not found in the workspace store"
grep -q 'aiConfigured' apps/api/src/utils/capabilities.ts || die "aiConfigured not found in apps/api/src/utils/capabilities.ts"

# ----------------------------------------------------------------------------- work dir + edit helper
mkdir -p .phase2-backup
WORK=".phase2-backup/.work-$$"
mkdir -p "$WORK"
SPEC="$WORK/spec.txt"

cat > "$WORK/edit.mjs" <<'NODE_EOF'
import fs from "node:fs";

const [mode, file, specFile] = process.argv.slice(2);
const fail = (msg) => { console.error("[ERROR] " + msg); process.exit(1); };

const raw = fs.readFileSync(file, "utf8");
const crlf = raw.includes("\r\n");
let text = raw.replace(/\r\n/g, "\n");
const spec = fs.readFileSync(specFile, "utf8").replace(/\r\n/g, "\n");

const blocks = [];
const re = /@@OLD\n([\s\S]*?)\n@@NEW\n([\s\S]*?)\n@@END(?:\n|$)/g;
let m;
while ((m = re.exec(spec)) !== null) blocks.push({ old: m[1], neu: m[2] });
if (blocks.length === 0) fail("edit spec has no blocks for " + file);

const count = (hay, needle) => {
  let n = 0, i = 0;
  while ((i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
};

let pending = 0;
blocks.forEach((b, idx) => {
  const label = file + " block " + (idx + 1);
  const applied = b.old.includes(b.neu)
    ? (!text.includes(b.old) && text.includes(b.neu))
    : text.includes(b.neu);
  if (applied) return;
  const n = count(text, b.old);
  if (n === 0) fail(label + ": expected source pattern not found (the file differs from the analyzed code). First line: " + b.old.split("\n")[0].trim());
  if (n > 1) fail(label + ": pattern is ambiguous (" + n + " matches).");
  const at = text.indexOf(b.old);
  text = text.slice(0, at) + b.neu + text.slice(at + b.old.length);
  pending++;
});

if (mode === "check") process.exit(pending > 0 ? 10 : 0);
if (mode === "apply") {
  if (pending > 0) {
    const tmp = file + ".r2tmp";
    fs.writeFileSync(tmp, crlf ? text.replace(/\n/g, "\r\n") : text);
    fs.renameSync(tmp, file);
  }
  process.exit(0);
}
fail("unknown mode " + mode);
NODE_EOF

# ----------------------------------------------------------------------------- bookkeeping + file helpers
CREATED=(); MODIFIED=(); SKIPPED=(); BACKED_UP=()
CMD_RUN=(); CMD_PASS=(); CMD_FAIL=()
DRY=0

backup_file() {
  local f="$1" dest="$BACKUP_DIR/files/$1"
  [[ -f "$f" ]] || return 0
  if [[ ! -e "$dest" ]]; then
    mkdir -p "$(dirname "$dest")"
    cp -p "$f" "$dest"
    echo "M $f" >> "$MANIFEST"
    BACKED_UP+=("$f")
  fi
}

task() { if [[ $DRY -eq 0 ]]; then echo "[TASK] $*"; fi; }

# edit_file <path>   (stdin: @@OLD / @@NEW / @@END blocks)
edit_file() {
  local f="$1" rc=0
  cat > "$SPEC"
  [[ -f "$f" ]] || die "Expected file is missing: $f"
  node "$WORK/edit.mjs" check "$f" "$SPEC" || rc=$?
  case "$rc" in
    0) if [[ $DRY -eq 0 ]]; then SKIPPED+=("$f"); info "already applied: $f"; fi; return 0 ;;
    10) ;;
    *) die "Cannot apply R2 edits to $f (its source differs from the analyzed code)." ;;
  esac
  if [[ $DRY -eq 1 ]]; then return 0; fi
  backup_file "$f"
  node "$WORK/edit.mjs" apply "$f" "$SPEC" || die "Failed while editing $f"
  MODIFIED+=("$f")
  info "modified: $f"
}

# replace_file <path> <marker> <anchor>...   (stdin: the new complete file)
replace_file() {
  local f="$1" marker="$2" a
  shift 2
  cat > "$WORK/new.txt"
  [[ -f "$f" ]] || die "Expected file is missing: $f"
  if grep -qF -- "$marker" "$f"; then
    if [[ $DRY -eq 0 ]]; then SKIPPED+=("$f"); info "already applied: $f"; fi
    return 0
  fi
  for a in "$@"; do
    grep -qF -- "$a" "$f" || die "$f no longer matches the analyzed code (missing: $a)"
  done
  if [[ $DRY -eq 1 ]]; then return 0; fi
  backup_file "$f"
  cp "$WORK/new.txt" "$f"
  MODIFIED+=("$f")
  info "rewritten: $f"
}

# create_file <path> <marker>   (stdin: the file)
create_file() {
  local f="$1" marker="$2"
  cat > "$WORK/new.txt"
  if [[ -e "$f" ]]; then
    if grep -qF -- "$marker" "$f"; then
      if [[ $DRY -eq 0 ]]; then SKIPPED+=("$f"); info "already applied: $f"; fi
      return 0
    fi
    die "Conflict: $f already exists and was not created by this script. Resolve it manually."
  fi
  if [[ $DRY -eq 1 ]]; then return 0; fi
  mkdir -p "$(dirname "$f")"
  cp "$WORK/new.txt" "$f"
  echo "C $f" >> "$MANIFEST"
  CREATED+=("$f")
  info "created: $f"
}

# =============================================================================
# apply_all: every R2 change, in dependency order
# =============================================================================
apply_all() {

  # ---------------------------------------------------------------- R2-T1
  task "Applying R2-T1 (scriptText + loadScriptText in the visualizer store)"
  edit_file "apps/web/src/components/visualizers/engine/store.ts" <<'R2_EOF'
@@OLD
import type { Compiled, Frame } from "../script/compile";
@@NEW
import { compileScript, type Compiled, type Frame } from "../script/compile";
import { saveScript } from "../script/storage";
@@END
@@OLD
    compiled: Compiled | null;
    transport: TransportState;
@@NEW
    compiled: Compiled | null;
    /** The script text behind `compiled`: the single source of truth for the current script. */
    scriptText: string;
    transport: TransportState;
@@END
@@OLD
    load(compiled: Compiled | null): void;
@@NEW
    load(compiled: Compiled | null): void;
    /**
     * Compile `text`, load it, remember it as the current script and persist it. Every caller that holds
     * script text (open, examples, import, Visualize, Run) goes through here, so the editor, the canvas
     * and the browser copy always agree.
     */
    loadScriptText(text: string): Compiled;
@@END
@@OLD
    onError?: (instance: string, error: unknown) => void;
}
@@NEW
    onError?: (instance: string, error: unknown) => void;
    /** Write the script text to this browser's storage in loadScriptText (default true). Private stores, such as a shared link, turn it off. */
    persist?: boolean;
}
@@END
@@OLD
    const runners = new Map<string, GroupRunner>();
@@NEW
    const runners = new Map<string, GroupRunner>();
    const persist = options.persist ?? true;
@@END
@@OLD
            compiled: null,
            transport: initialTransport,
@@NEW
            compiled: null,
            scriptText: "",
            transport: initialTransport,
@@END
@@OLD
            play: go({ type: "play" }),
@@NEW
            loadScriptText(text) {
                const compiled = compileScript(text);
                get().load(compiled);
                set({ scriptText: text });
                if (persist && text.trim() !== "") saveScript(text); // never persist an empty script
                return compiled;
            },
            play: go({ type: "play" }),
@@END
R2_EOF

  # The global store restores the last script after a reload (Acceptance 3).
  edit_file "apps/web/src/components/visualizers/engine/instance.ts" <<'R2_EOF'
@@OLD
import { createVisualizer, type VisualizerStore } from "./store";
@@NEW
import { loadScript } from "../script/storage";
import { createVisualizer, type VisualizerStore } from "./store";
@@END
@@OLD
export const visualizer = createVisualizer();
@@NEW
export const visualizer = createVisualizer();

// Restore the script of the last session so a reload keeps it (browser only: the server has no storage).
if (typeof window !== "undefined") {
    const saved = loadScript();
    if (saved !== null && saved.trim() !== "") visualizer.getState().loadScriptText(saved);
}
@@END
R2_EOF

  # ---------------------------------------------------------------- R2-T2
  task "Applying R2-T2 (route every script load through loadScriptText)"
  edit_file "apps/web/src/app/algos/[slug]/page.tsx" <<'R2_EOF'
@@OLD
import { visualizer } from "@/components/visualizers/engine/instance";
import { compileScript } from "@/components/visualizers/script/compile";
import { saveScript } from "@/components/visualizers/script/storage";
@@NEW
import { visualizer } from "@/components/visualizers/engine/instance";
@@END
@@OLD
        saveScript(a.script);
        useWorkspace.getState().setSavedVisualization(null);
        rememberAlgorithm(a.slug, a.script);
        visualizer.getState().load(compileScript(a.script));
@@NEW
        useWorkspace.getState().setSavedVisualization(null);
        rememberAlgorithm(a.slug, a.script);
        // One call updates the store (canvas and editor text) and the browser copy.
        visualizer.getState().loadScriptText(a.script);
@@END
R2_EOF

  edit_file "apps/web/src/components/share/SharedView.tsx" <<'R2_EOF'
@@OLD
import { useEffect, useMemo, useState } from "react";
@@NEW
import { useEffect, useState } from "react";
import { useStore } from "zustand";
@@END
@@OLD
import { createVisualizer } from "@/components/visualizers/engine";
import { compileScript } from "@/components/visualizers/script/compile";
import { saveScript } from "@/components/visualizers/script/storage";
@@NEW
import { createVisualizer } from "@/components/visualizers/engine";
import { visualizer } from "@/components/visualizers/engine/instance";
@@END
@@OLD
    // A private store: it never touches the viewer's own visualizer or saved script.
    const [store] = useState(() => createVisualizer());
    const compiled = useMemo(() => compileScript(data.script), [data.script]);
    useEffect(() => {
        store.getState().load(compiled);
    }, [store, compiled]);
@@NEW
    // A private store (persist: false): it never touches the viewer's own visualizer or saved script.
    const [store] = useState(() => createVisualizer({ persist: false }));
    const compiled = useStore(store, (s) => s.compiled);
    useEffect(() => {
        store.getState().loadScriptText(data.script);
    }, [store, data.script]);
@@END
@@OLD
        saveScript(data.script); // becomes the viewer's local script; they can save it to their own account
@@NEW
        // The viewer's explicit choice: only now does the script reach their own (global) store and browser copy.
        visualizer.getState().loadScriptText(data.script);
@@END
@@OLD
{!compiled.ok && <p role="alert"
@@NEW
{compiled && !compiled.ok && <p role="alert"
@@END
@@OLD
<PlayerChrome store={store} />
@@NEW
<PlayerChrome store={store} showVisualize={false} />
@@END
R2_EOF

  edit_file "apps/web/src/lib/workspace/VisualizerApi.ts" <<'R2_EOF'
@@OLD
import { compileScript, saveScript } from "../../components/visualizers/script";
@@NEW
import { compileScript } from "../../components/visualizers/script";
@@END
@@OLD
            store.getState().load(compiled);
            saveScript(text);
@@NEW
            // The script was validated above, so an invalid answer never replaces what is on the canvas.
            store.getState().loadScriptText(text);
@@END
R2_EOF

  # ---------------------------------------------------------------- R2-T3
  task "Applying R2-T3 (ScriptDrawer synchronised with the store, no own autosave)"
  replace_file "apps/web/src/components/visualizers/ui/ScriptDrawer.tsx" "R2-MANAGED" \
    "export function ScriptDrawer" "saveScript(text)" "export interface ScriptApi" <<'R2_EOF'
"use client";
/* R2-MANAGED: ScriptDrawer. The visualizer store owns the script text (scriptText); this component only keeps local editing state. */
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ComponentType, type ReactNode } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { cn } from "@/lib/utils";
import type { Diagnostic } from "../core/types";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import { compileScript } from "../script/compile";
import { applyFix } from "../script/fixes";
import { countBySeverity } from "../script/markers";
import { btn, btnPrimary } from "../shared/styles";
import { ExamplesMenu } from "./ExamplesMenu";
import type { EditorHandle, ScriptEditorProps } from "./ScriptEditor";
import { checkImportedScript, downloadTextFile, exportFileName, isJsonText, MAX_IMPORT_BYTES } from "./scriptFile";

export interface ScriptApi {
    /** The text in the editor right now (can be ahead of the store while the person types). */
    text: string;
    /** The script the store holds: what the canvas shows and what was last run or loaded. */
    scriptText: string;
    /** Load a script through the store (the single source of truth). The editor follows. */
    load: (text: string) => void;
}

interface Props {
    /** Extra controls rendered in the header, for example saved work. */
    extras?: (api: ScriptApi) => ReactNode;
    /** Pass LazyScriptEditor in the app. Tests pass a plain textarea. */
    editor: ComponentType<ScriptEditorProps>;
    store?: StoreApi<VisualizerStore>;
    dark?: boolean;
    defaultOpen?: boolean;
    /** Used for the name of exported files (the saved visualization's title). */
    title?: string | null;
}

const LINT_MS = 300;
const dot: Record<Diagnostic["severity"], string> = { error: "bg-destructive", warning: "bg-amber-500", info: "bg-sky-500" };

/**
 * Script drawer: a JSON editor with problems, quick fixes, examples, import / export and Run.
 * Typing only lints (the canvas does not rebuild); Run (button or Ctrl/Cmd+Enter) loads the text through
 * store.loadScriptText. Whenever the store's script changes from outside (open, example, import, Visualize)
 * the editor text follows it.
 */
export function ScriptDrawer({ editor: Editor, store = visualizer, dark = true, defaultOpen = false, extras, title }: Props) {
    const scriptText = useStore(store, (s) => s.scriptText);
    const [open, setOpen] = useState(defaultOpen);
    const [text, setText] = useState(scriptText);
    const [syncedWith, setSyncedWith] = useState(scriptText);
    const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
    const [ran, setRan] = useState<{ script: string; ok: boolean; steps: number } | null>(null);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const textRef = useRef(text);
    useEffect(() => {
        textRef.current = text;
    }, [text]);
    const handle = useRef<EditorHandle | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const onReady = useCallback((h: EditorHandle) => {
        handle.current = h;
    }, []);

    // The store changed from outside (or after our own Run): take its text. Only a change of the store's
    // script triggers this, so unrelated renders never overwrite what the person is typing.
    if (syncedWith !== scriptText) {
        setSyncedWith(scriptText);
        setText(scriptText);
    }

    /** Load text through the store. An empty editor never replaces (or erases) the current script. */
    const apply = useCallback(
        (t: string) => {
            if (t.trim() === "") {
                setDiagnostics(compileScript(t).diagnostics);
                return;
            }
            const c = store.getState().loadScriptText(t);
            setText(t);
            setDiagnostics(c.diagnostics);
            setRan({ script: t, ok: c.ok, steps: c.frames.length });
        },
        [store],
    );
    const run = useCallback(() => apply(textRef.current), [apply]);

    // Live validation only lints; it never rebuilds the canvas.
    useEffect(() => {
        const id = setTimeout(() => setDiagnostics(text.trim() === "" ? [] : compileScript(text).diagnostics), LINT_MS);
        return () => clearTimeout(id);
    }, [text]);

    // Ctrl/Cmd+Enter outside the editor (inside it, the editor's own command handles it).
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
            if ((e.target as HTMLElement | null)?.closest?.(".monaco-editor")) return;
            e.preventDefault();
            run();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, run]);

    const fix = (d: Diagnostic) => {
        const next = applyFix(textRef.current, d);
        if (next !== null) setText(next);
    };

    const exportScript = () => {
        // Export what the canvas shows: pending edits are run first so the file is never a stale copy.
        if (text.trim() !== "" && text !== store.getState().scriptText) apply(text);
        const current = store.getState().scriptText;
        if (current.trim() === "") {
            setNotice({ ok: false, text: "There is no script to export yet." });
            return;
        }
        if (!isJsonText(current)) {
            setNotice({ ok: false, text: "The script is not valid JSON yet, so it cannot be exported. Fix the problems and press Run." });
            return;
        }
        const name = exportFileName(title);
        downloadTextFile(name, current);
        setNotice({ ok: true, text: `Exported ${name}.` });
    };

    const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const input = e.currentTarget;
        const file = input.files?.[0];
        input.value = ""; // the same file can be chosen again
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) {
            setNotice({ ok: false, text: `${file.name} is too large to be a script.` });
            return;
        }
        let raw: string;
        try {
            raw = await file.text();
        } catch {
            setNotice({ ok: false, text: `${file.name} could not be read.` });
            return;
        }
        const check = checkImportedScript(raw);
        if (!check.ok) {
            setNotice({ ok: false, text: check.error }); // the current script stays untouched
            return;
        }
        apply(check.text);
        setNotice({ ok: true, text: `Imported ${file.name}.` });
    };

    const api: ScriptApi = { text, scriptText, load: apply };
    const shownRan = ran !== null && ran.script === scriptText ? ran : null;
    const pendingEdit = text.trim() !== "" && text !== scriptText;
    const { errors, warnings } = countBySeverity(diagnostics);

    return (
        <section aria-label="Script" className="flex flex-col gap-3 rounded-2xl border border-primary-foreground/10 bg-card/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={cn(btn, "font-semibold")} aria-expanded={open} aria-controls="script-body" onClick={() => setOpen((o) => !o)}>
                    Script {open ? "\u25be" : "\u25b8"}
                </button>
                <button type="button" className={btnPrimary} onClick={run} aria-keyshortcuts="Control+Enter Meta+Enter" title="Run (Ctrl/Cmd+Enter)">
                    Run
                </button>
                <ExamplesMenu api={api} />
                <button type="button" className={btn} onClick={() => fileRef.current?.click()} title="Load a script from a .json file">
                    Import
                </button>
                <input ref={fileRef} type="file" accept=".json" className="hidden" aria-label="Import script file" onChange={(e) => void importFile(e)} />
                <button type="button" className={btn} onClick={exportScript} disabled={text.trim() === "" && scriptText.trim() === ""} title="Download the script as a .algoforge.json file">
                    Export
                </button>
                {extras?.(api)}
                {pendingEdit && (
                    <span data-script-dirty className="text-xs text-muted-foreground">
                        Edited, press Run
                    </span>
                )}
                <span
                    role="status"
                    aria-live="polite"
                    data-script-status
                    className={cn("ml-auto text-xs", errors > 0 || (shownRan && !shownRan.ok) ? "text-destructive" : "text-muted-foreground")}
                >
                    {errors > 0 ? `${errors} error${errors === 1 ? "" : "s"}` : shownRan?.ok ? `Ready \u00b7 ${shownRan.steps} step${shownRan.steps === 1 ? "" : "s"}` : ""}
                    {warnings > 0 ? `${errors > 0 ? " \u00b7 " : ""}${warnings} warning${warnings === 1 ? "" : "s"}` : ""}
                </span>
            </div>

            {notice && (
                <p role={notice.ok ? "status" : "alert"} className={cn("text-xs", notice.ok ? "text-muted-foreground" : "text-destructive")}>
                    {notice.text}
                </p>
            )}

            {open && (
                <div id="script-body" className="flex flex-col gap-3">
                    <div className="h-72 overflow-hidden rounded-xl border border-primary-foreground/10">
                        <Editor value={text} onChange={setText} onRun={run} diagnostics={diagnostics} dark={dark} onReady={onReady} />
                    </div>

                    <div aria-label="Problems" className="flex flex-col gap-1">
                        <h3 className="text-xs font-semibold">Problems {diagnostics.length > 0 ? `(${diagnostics.length})` : ""}</h3>
                        {diagnostics.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No problems.</p>
                        ) : (
                            <ul className="flex max-h-40 flex-col overflow-y-auto">
                                {diagnostics.map((d, i) => (
                                    <li key={i} data-problem={d.severity} className="flex items-start gap-2 border-b border-primary-foreground/10 py-1.5 text-xs last:border-0">
                                        <span aria-label={d.severity} className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", dot[d.severity])} />
                                        <button type="button" className="min-w-0 flex-1 text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-foreground/20" onClick={() => handle.current?.reveal(d.line, d.column)}>
                                            <span className="font-mono text-muted-foreground">
                                                {d.line}:{d.column}
                                            </span>{" "}
                                            {d.message}
                                        </button>
                                        {d.fix && (
                                            <button type="button" className={cn(btn, "h-6 shrink-0 px-2 text-xs")} onClick={() => fix(d)}>
                                                {d.fix.label}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
R2_EOF

  # ---------------------------------------------------------------- R2-T4
  task "Applying R2-T4 (mount ScriptDrawer in VisualizerPanel)"
  replace_file "apps/web/src/components/visualizers/ui/VisualizerPanel.tsx" "R2-MANAGED" \
    "export function VisualizerPanel" "parkPlayback" "PlayerChrome" <<'R2_EOF'
"use client";
/* R2-MANAGED: VisualizerPanel = script drawer (collapsible) above the canvas, player controls at the bottom. */
import { useEffect } from "react";
import type { StoreApi } from "zustand/vanilla";
import { useWorkspace } from "@/lib/workspace/store";
import { VisualizerCanvas } from "../canvas";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import { LazyScriptEditor } from "./LazyScriptEditor";
import { PlayerChrome } from "./PlayerChrome";
import { SavedWork } from "./SavedWork";
import { ScriptDrawer } from "./ScriptDrawer";

interface Props {
    store?: StoreApi<VisualizerStore>;
}

const CANVAS_CLASS =
    "relative min-h-[260px] w-full flex-1 touch-none select-none overflow-hidden rounded-2xl border border-neutral-500/25 bg-neutral-500/5 outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/40";

/** Rest on the last finished step when the panel leaves the screen. */
export function parkPlayback(store: StoreApi<VisualizerStore>): void {
    const s = store.getState();
    const t = s.transport;
    if (t.running !== null) s.seek(t.cursor);
}

export function VisualizerPanel({ store = visualizer }: Props) {
    const savedTitle = useWorkspace((s) => s.savedVisualization?.title ?? null);

    useEffect(() => () => parkPlayback(store), [store]);

    return (
        <div data-visualizer-panel className="flex h-full min-h-0 w-full flex-col gap-1.5 overflow-hidden p-1.5">
            {/* The drawer grows only while its editor is open (h-72 lives inside it) and scrolls instead of squeezing the canvas away. */}
            <div data-script-drawer className="max-h-[45vh] shrink-0 overflow-y-auto">
                <ScriptDrawer editor={LazyScriptEditor} store={store} dark title={savedTitle} extras={(api) => <SavedWork api={api} />} />
            </div>
            <div className="relative flex min-h-0 flex-1 flex-col">
                <VisualizerCanvas store={store} className={CANVAS_CLASS} />
            </div>
            <div className="shrink-0">
                <PlayerChrome store={store} />
            </div>
        </div>
    );
}
R2_EOF

  # ---------------------------------------------------------------- R2-T5
  task "Applying R2-T5 (SavedWork: code/language, rename, unsaved changes, save as new)"
  edit_file "apps/web/src/lib/workspace/store.ts" <<'R2_EOF'
@@OLD
export interface WorkspaceStore {
@@NEW
/** The saved visualization the editor is bound to. `script` is the text last saved or opened: the baseline for "unsaved changes". */
export interface SavedVisualizationRef {
  id: string;
  title: string;
  script?: string;
}

export interface WorkspaceStore {
@@END
@@OLD
  savedVisualization: { id: string; title: string } | null;
@@NEW
  savedVisualization: SavedVisualizationRef | null;
@@END
@@OLD
  setSavedVisualization: (v: { id: string; title: string } | null) => void;
@@NEW
  setSavedVisualization: (v: SavedVisualizationRef | null) => void;
@@END
@@OLD
  savedVisualization: null as { id: string; title: string } | null,
@@NEW
  savedVisualization: null as SavedVisualizationRef | null,
@@END
R2_EOF

  replace_file "apps/web/src/components/visualizers/ui/SavedWork.tsx" "R2-MANAGED" \
    "export function SavedWork({ api }: { api: ScriptApi })" "endpoints.createVisualization" <<'R2_EOF'
"use client";
/* R2-MANAGED: SavedWork. Save / update (with code and language), rename, open, delete, "save as new", unsaved-changes indicator. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LIMITS, type AnalysisLanguage, type Visualization } from "@algoforge/contracts";
import { endpoints } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { useAuth, useFeatureState } from "@/lib/auth";
import { dropParams, NAV_EVENT, readDashboardParams } from "@/lib/navEvents";
import { queryKeys } from "@/lib/query/keys";
import { useVisualizations } from "@/lib/query/hooks";
import { STARTER_CODE, useWorkspace } from "@/lib/workspace/store";
import { btn, inputCls } from "../shared/styles";
import type { ScriptApi } from "./ScriptDrawer";

/** A message that is already written for people (not an API error). */
class NoteError extends Error {}

/** The editor's source code and language, or null when there is nothing worth storing (empty or over the API limit). */
function readSource(): { code: string; language: AnalysisLanguage } | null {
    const { language, codes } = useWorkspace.getState();
    const code = codes[language] ?? "";
    if (code.trim() === "" || code.length > LIMITS.code.maxChars) return null;
    return { code, language };
}

/**
 * Put the source code a visualization was saved with back in the editor. Typed work is never replaced
 * silently: the person is asked first unless the editor still holds the starter code or nothing.
 */
function restoreSource(v: Visualization): void {
    if (v.code === null || v.language === null) return;
    const lang = v.language;
    const current = useWorkspace.getState().codes[lang] ?? "";
    if (current !== v.code) {
        const untouched = current.trim() === "" || current === STARTER_CODE[lang];
        if (!untouched && !window.confirm(`Replace the ${lang} code in the editor with the source saved with "${v.title}"?`)) return;
    }
    useWorkspace.getState().setLanguage(lang);
    if (current !== v.code) useWorkspace.getState().setCode(v.code);
}

/** Save, open, rename and delete visualizations. Signed-in only; guests keep the browser copy and get a sign-in nudge. */
export function SavedWork({ api }: { api: ScriptApi }) {
    const { openLoginModal } = useAuth();
    const state = useFeatureState("savedWork", { uiReady: true });
    const ready = state === "ready";
    const qc = useQueryClient();
    const apiRef = useRef(api);
    useEffect(() => {
        apiRef.current = api;
    });

    const [open, setOpen] = useState(false);
    const current = useWorkspace((s) => s.savedVisualization);
    const setCurrent = useWorkspace((s) => s.setSavedVisualization);
    const [title, setTitle] = useState(() => useWorkspace.getState().savedVisualization?.title ?? "");
    const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
    const [opening, setOpening] = useState<string | null>(null);
    const busy = useRef(false);
    const list = useVisualizations({ enabled: ready && open });
    const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

    const trimmed = title.trim();
    const unsaved = current !== null && current.script !== undefined && api.scriptText !== current.script;

    const fail = useCallback((error: unknown) => {
        setNote({ ok: false, text: error instanceof NoteError ? error.message : errorMessage(error) });
    }, []);

    const openById = useCallback(
        async (id: string) => {
            if (busy.current) return;
            busy.current = true;
            setOpening(id);
            try {
                const v = await endpoints.visualization(id);
                apiRef.current.load(v.script); // through the store: the editor and the canvas follow
                restoreSource(v);
                setCurrent({ id: v.id, title: v.title, script: v.script });
                setTitle(v.title);
                setNote({ ok: true, text: `Opened "${v.title}".` });
            } catch (error) {
                fail(error);
            } finally {
                busy.current = false;
                setOpening(null);
            }
        },
        [setCurrent, fail],
    );

    // ?viz=<id> (from search results or a link) opens that saved visualization once.
    useEffect(() => {
        if (!ready) return;
        const check = () => {
            const { viz } = readDashboardParams();
            if (!viz) return;
            dropParams(["viz"]);
            void openById(viz);
        };
        check();
        window.addEventListener(NAV_EVENT, check);
        window.addEventListener("popstate", check);
        return () => {
            window.removeEventListener(NAV_EVENT, check);
            window.removeEventListener("popstate", check);
        };
    }, [ready, openById]);

    const save = useMutation({
        mutationFn: async (asNew: boolean) => {
            const name = title.trim() || "Untitled visualization";
            if (name.length > LIMITS.title.maxChars) throw new NoteError(`The title can have at most ${LIMITS.title.maxChars} characters.`);
            const script = apiRef.current.text;
            if (script.trim() === "") throw new NoteError("Write or load a script first.");
            const source = readSource();
            const body = { title: name, script, ...(source ?? {}) };
            if (current && !asNew) return endpoints.updateVisualization(current.id, body);
            return endpoints.createVisualization(body);
        },
        onSuccess: (v) => {
            setCurrent({ id: v.id, title: v.title, script: v.script });
            setTitle(v.title);
            setNote({ ok: true, text: "Saved." });
            // Saving makes the saved text the current script, so the store, the canvas and the baseline agree.
            if (apiRef.current.scriptText !== v.script) apiRef.current.load(v.script);
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail,
    });

    const rename = useMutation({
        mutationFn: async (name: string) => {
            if (!current) throw new NoteError("Open or save a visualization first.");
            if (name === "") throw new NoteError("Enter a title.");
            if (name.length > LIMITS.title.maxChars) throw new NoteError(`The title can have at most ${LIMITS.title.maxChars} characters.`);
            return endpoints.updateVisualization(current.id, { title: name }); // title only: the script is not saved by a rename
        },
        onSuccess: (v) => {
            const prev = useWorkspace.getState().savedVisualization;
            if (prev && prev.id === v.id) setCurrent({ ...prev, title: v.title });
            setTitle(v.title);
            setNote({ ok: true, text: "Renamed." });
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail, // the saved state is only touched on success
    });

    const remove = useMutation({
        mutationFn: (id: string) => endpoints.deleteVisualization(id),
        onSuccess: (_data, id) => {
            if (useWorkspace.getState().savedVisualization?.id === id) setCurrent(null);
            setNote({ ok: true, text: "Deleted." });
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail,
    });

    if (state === "needs-account") {
        return (
            <button
                type="button"
                className={btn}
                onClick={() => openLoginModal({ message: "Sign in to save your visualizations to your account. Without an account your script stays in this browser." })}
            >
                Sign in to save
            </button>
        );
    }
    if (!ready) return null;

    const canRename = current !== null && trimmed !== "" && trimmed !== current.title && trimmed.length <= LIMITS.title.maxChars && !rename.isPending;

    return (
        <>
            <label className="sr-only" htmlFor="viz-title">
                Title
            </label>
            <input id="viz-title" className={`${inputCls} h-8 w-44 py-0`} placeholder="Title" value={title} maxLength={LIMITS.title.maxChars} onChange={(e) => setTitle(e.target.value)} />
            {current && (
                <button type="button" className={btn} disabled={!canRename} onClick={() => rename.mutate(trimmed)} title="Rename the saved visualization">
                    {rename.isPending ? "Renaming..." : "Rename"}
                </button>
            )}
            <button type="button" className={btn} disabled={save.isPending} onClick={() => save.mutate(false)}>
                {save.isPending ? "Saving..." : current ? "Save" : "Save to account"}
            </button>
            {current && (
                <button type="button" className={btn} disabled={save.isPending} onClick={() => save.mutate(true)}>
                    Save as new
                </button>
            )}
            <button type="button" className={btn} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                My work {open ? "\u25be" : "\u25b8"}
            </button>
            {unsaved && (
                <span role="status" data-unsaved className="text-xs text-amber-500">
                    {"\u25cf"} Unsaved changes
                </span>
            )}
            {note && (
                <span role="status" className={`text-xs ${note.ok ? "text-muted-foreground" : "text-destructive"}`}>
                    {note.text}
                </span>
            )}
            {open && (
                <div className="basis-full rounded-xl border border-primary-foreground/10 p-2">
                    {list.isPending ? (
                        <p className="p-2 text-xs text-muted-foreground">Loading...</p>
                    ) : rows.length === 0 ? (
                        <p className="p-2 text-xs text-muted-foreground">Nothing saved yet.</p>
                    ) : (
                        <ul className="flex max-h-48 flex-col overflow-y-auto">
                            {rows.map((r) => (
                                <li key={r.id} className="flex items-center gap-2 border-b border-primary-foreground/10 py-1.5 text-xs last:border-0">
                                    <span className="min-w-0 flex-1 truncate">
                                        {r.title} <span className="text-muted-foreground">{"\u00b7"} {r.stepCount} steps</span>
                                    </span>
                                    <button type="button" className={`${btn} h-6 px-2 text-xs`} disabled={opening !== null} onClick={() => void openById(r.id)}>
                                        {opening === r.id ? "Opening..." : "Open"}
                                    </button>
                                    <button
                                        type="button"
                                        className={`${btn} h-6 px-2 text-xs`}
                                        disabled={remove.isPending}
                                        onClick={() => {
                                            if (window.confirm(`Delete "${r.title}"? This cannot be undone.`)) remove.mutate(r.id);
                                        }}
                                    >
                                        Delete
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {list.hasNextPage && (
                        <button type="button" className={`${btn} mt-2 h-6 px-2 text-xs`} onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                            Load more
                        </button>
                    )}
                </div>
            )}
        </>
    );
}
R2_EOF

  # ---------------------------------------------------------------- R2-T6
  task "Applying R2-T6 (showVisualize prop through PlayerChrome, TransportBar, SharedView)"
  edit_file "apps/web/src/components/visualizers/ui/PlayerChrome.tsx" <<'R2_EOF'
@@OLD
export function PlayerChrome({ store = visualizer }: { store?: StoreApi<VisualizerStore> }) {
@@NEW
export function PlayerChrome({ store = visualizer, showVisualize = true }: { store?: StoreApi<VisualizerStore>; showVisualize?: boolean }) {
@@END
@@OLD
                    onHelp: toggleHelp,
@@NEW
                    onHelp: toggleHelp,
                    showVisualize,
@@END
R2_EOF

  # ---------------------------------------------------------------- R2-T7
  task "Applying R2-T7 (visualize capability: contract, API, feature state, TransportBar)"
  edit_file "packages/contracts/src/capabilities.ts" <<'R2_EOF'
@@OLD
  savedWork: z.boolean(),
@@NEW
  savedWork: z.boolean(),
  /** Code -> visualization with AI. Follows the AI configuration, like analysis and the assistant. */
  visualize: z.boolean(),
@@END
R2_EOF

  edit_file "apps/api/src/utils/capabilities.ts" <<'R2_EOF'
@@OLD
    savedWork: true,
@@NEW
    savedWork: true,
    visualize: input.aiConfigured,
@@END
R2_EOF

  edit_file "apps/web/src/lib/auth/featureState.ts" <<'R2_EOF'
@@OLD
export type FeatureKey = "analysis" | "assistant" | "sharing" | "savedWork";
@@NEW
export type FeatureKey = "analysis" | "assistant" | "sharing" | "savedWork" | "visualize";
@@END
R2_EOF

  # TransportBar carries both T6 (showVisualize) and T7 (capability gate).
  edit_file "apps/web/src/components/visualizers/ui/TransportBar.tsx" <<'R2_EOF'
@@OLD
const MAX_ALL_TICKS = 200;
@@NEW
const MAX_ALL_TICKS = 200;
const VISUALIZE_UNAVAILABLE = "Visualize needs the AI service, which is not configured on this server. You can still write or paste a script in the Script panel and press Run.";
@@END
@@OLD
import { useVisualize } from "../../../lib/workspace/VisualizerApi";
@@NEW
import { useFeatureState } from "@/lib/auth";
import { useVisualize } from "../../../lib/workspace/VisualizerApi";
@@END
@@OLD
    help: boolean;
    onHelp: () => void;
};
@@NEW
    help: boolean;
    onHelp: () => void;
    /** Show the Visualize (AI) button. Default true; public shared views pass false. */
    showVisualize?: boolean;
};
@@END
@@OLD
    const { visualize, loading, error } = useVisualize(store);
@@NEW
    const { visualize, loading, error } = useVisualize(store);
    // No AI on the server: the button is disabled with a reason and never starts a request that would answer 503.
    // Guests stay enabled (the click opens the sign-in prompt).
    const visualizeState = useFeatureState("visualize", { uiReady: true });
    const visualizeUnavailable = visualizeState === "unavailable" || visualizeState === "preview";
    const visualizeBlocked = visualizeUnavailable || visualizeState === "loading";
    const showVisualize = options.showVisualize ?? true;
@@END
@@OLD
                <button
                    type="button"
                    className={cn(btnPrimary, "h-7 whitespace-nowrap px-2.5 text-xs")}
                    onClick={visualize}
                    disabled={loading}
                    aria-busy={loading}
                    aria-label="Visualize algorithm"
                    title="Convert the code in the editor into an animation"
                >
@@NEW
                {showVisualize && (
                <button
                    type="button"
                    className={cn(btnPrimary, "h-7 whitespace-nowrap px-2.5 text-xs", visualizeBlocked && "cursor-not-allowed opacity-50")}
                    onClick={visualizeBlocked ? undefined : visualize}
                    disabled={loading}
                    aria-disabled={visualizeBlocked || undefined}
                    aria-describedby={visualizeUnavailable ? "visualize-unavailable" : undefined}
                    aria-busy={loading}
                    aria-label="Visualize algorithm"
                    title={visualizeUnavailable ? VISUALIZE_UNAVAILABLE : visualizeBlocked ? "Checking what this server can do" : "Convert the code in the editor into an animation"}
                >
@@END
@@OLD
                </button>
            </div>

            {error && (
@@NEW
                </button>
                )}
                {showVisualize && visualizeUnavailable && (
                    <span id="visualize-unavailable" className="sr-only">
                        {VISUALIZE_UNAVAILABLE}
                    </span>
                )}
            </div>

            {error && (
@@END
R2_EOF

  # ---------------------------------------------------------------- R2-T8
  task "Applying R2-T8 (ExamplesMenu)"
  create_file "apps/web/src/components/visualizers/ui/ExamplesMenu.tsx" "R2-MANAGED" <<'R2_EOF'
"use client";
/* R2-MANAGED: catalog examples in the script drawer header. */
import { useId } from "react";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { inputCls } from "../shared/styles";
import type { ScriptApi } from "./ScriptDrawer";

/** Human-readable titles for the catalog keys. A key without an entry falls back to its prettified slug. */
export const EXAMPLE_TITLES: Readonly<Record<string, string>> = {
    "bubble-sort": "Bubble sort",
    "linear-search": "Linear search",
    "binary-search": "Binary search",
    "merge-sort": "Merge sort",
    "breadth-first-search": "Breadth-first search",
    "depth-first-search": "Depth-first search",
};

export function exampleTitle(key: string): string {
    return EXAMPLE_TITLES[key] ?? key.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Picking an example calls api.load(text): the script goes through the store, and the editor and canvas follow. */
export function ExamplesMenu({ api }: { api: Pick<ScriptApi, "load"> }) {
    const id = useId();
    const keys = Object.keys(CATALOG_SCRIPTS);
    return (
        <>
            <label className="sr-only" htmlFor={id}>
                Load an example
            </label>
            <select
                id={id}
                value=""
                className={`${inputCls} h-8 w-40 py-0`}
                onChange={(e) => {
                    const text = CATALOG_SCRIPTS[e.target.value];
                    if (text) api.load(text);
                }}
            >
                <option value="">Examples</option>
                {keys.map((key) => (
                    <option key={key} value={key}>
                        {exampleTitle(key)}
                    </option>
                ))}
            </select>
        </>
    );
}
R2_EOF

  # ---------------------------------------------------------------- R2-T9
  task "Applying R2-T9 (script import / export helpers)"
  create_file "apps/web/src/components/visualizers/ui/scriptFile.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: pure helpers for importing and exporting script files (used by ScriptDrawer). */
import { LIMITS } from "@algoforge/contracts";
import { compileScript } from "../script/compile";

/** UTF-8 uses at most 4 bytes per character, so a bigger file can never fit LIMITS.script.maxChars. */
export const MAX_IMPORT_BYTES = LIMITS.script.maxChars * 4;

/** "<title>.algoforge.json" with a name that is safe on every operating system. */
export function exportFileName(title: string | null | undefined): string {
    const cleaned = (title ?? "")
        .normalize("NFKD")
        .replace(/[^\w\- ]+/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-{2,}/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
        .replace(/-+$/g, "");
    const base = cleaned === "" ? "visualization" : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `visualization-${cleaned}` : cleaned;
    return `${base}.algoforge.json`;
}

export type ImportCheck = { ok: true; text: string } | { ok: false; error: string };

const fail = (error: string): ImportCheck => ({ ok: false, error });

/** Validates the content of an imported file. Nothing is loaded here: the caller loads `text` only when ok. */
export function checkImportedScript(raw: string): ImportCheck {
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    if (text.trim() === "") return fail("The file is empty.");
    if (text.length > LIMITS.script.maxChars) {
        return fail(`The file has ${text.length.toLocaleString("en-US")} characters; the limit is ${LIMITS.script.maxChars.toLocaleString("en-US")}.`);
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (e) {
        return fail(`The file is not valid JSON${e instanceof Error ? `: ${e.message}` : "."}`);
    }
    if (typeof parsed !== "object" || parsed === null) {
        return fail('A script file must contain a JSON array of steps (or an object with a "script" array).');
    }
    const compiled = compileScript(text);
    if (!compiled.ok) {
        const first = compiled.diagnostics.find((d) => d.severity === "error");
        return fail(first ? `The file is not a valid script (line ${first.line}): ${first.message}` : "The file is not a valid script.");
    }
    if (compiled.frames.length === 0) return fail("The script has no steps.");
    return { ok: true, text };
}

export function isJsonText(text: string): boolean {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}

/** Starts a browser download of `text` as `filename`. */
export function downloadTextFile(filename: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
R2_EOF

  # ---------------------------------------------------------------- R2-T10
  task "Applying R2-T10 (tests)"
  create_file "apps/web/src/components/visualizers/engine/store.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: store.loadScriptText */
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveScript = vi.hoisted(() => vi.fn(() => true));
vi.mock("../script/storage", () => ({ saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));

import { createVisualizer } from "./store";

const SCRIPT = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);
const OTHER = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [9, 8] }]);

describe("visualizer store: loadScriptText", () => {
    beforeEach(() => saveScript.mockClear());

    it("starts without a script", () => {
        expect(createVisualizer().getState().scriptText).toBe("");
    });

    it("compiles the text, loads it and remembers it", () => {
        const store = createVisualizer();
        const compiled = store.getState().loadScriptText(SCRIPT);
        expect(compiled.ok).toBe(true);
        const s = store.getState();
        expect(s.compiled).toBe(compiled);
        expect(s.compiled?.frames.length).toBe(2);
        expect(s.scriptText).toBe(SCRIPT);
        expect(s.transport.status).toBe("ready");
        expect(s.transport.total).toBe(2);
    });

    it("goes through the existing load()", () => {
        const store = createVisualizer();
        const load = vi.spyOn(store.getState(), "load");
        store.getState().loadScriptText(SCRIPT);
        expect(load).toHaveBeenCalledTimes(1);
        expect(load.mock.calls[0][0]?.frames.length).toBe(2);
    });

    it("persists the text once through saveScript", () => {
        const store = createVisualizer();
        store.getState().loadScriptText(SCRIPT);
        expect(saveScript).toHaveBeenCalledTimes(1);
        expect(saveScript).toHaveBeenCalledWith(SCRIPT);
    });

    it("does not persist in a private store (persist: false), but still updates it", () => {
        const store = createVisualizer({ persist: false });
        store.getState().loadScriptText(SCRIPT);
        expect(saveScript).not.toHaveBeenCalled();
        expect(store.getState().scriptText).toBe(SCRIPT);
    });

    it("follows the compiler's validation: invalid text loads as invalid", () => {
        const store = createVisualizer();
        const compiled = store.getState().loadScriptText("not json");
        expect(compiled.ok).toBe(false);
        expect(store.getState().transport.status).toBe("invalid");
        expect(store.getState().scriptText).toBe("not json");
    });

    it("never persists an empty script", () => {
        const store = createVisualizer();
        store.getState().loadScriptText("   ");
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("resets playback like load() does", () => {
        const store = createVisualizer();
        store.getState().loadScriptText(SCRIPT);
        store.getState().seekTo(1);
        expect(store.getState().transport.cursor).toBe(1);
        store.getState().loadScriptText(OTHER);
        const t = store.getState().transport;
        expect(t.cursor).toBe(-1);
        expect(t.total).toBe(1);
    });
});
R2_EOF

  create_file "apps/web/src/components/visualizers/ui/ScriptDrawer.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: ScriptDrawer with a textarea stub editor */
import { act, createElement, type ChangeEvent, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { StoreApi } from "zustand/vanilla";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";

const saveScript = vi.hoisted(() => vi.fn(() => true));
vi.mock("../script/storage", () => ({ saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));

import { createVisualizer, type VisualizerStore } from "../engine/store";
import type { ScriptEditorProps } from "./ScriptEditor";
import { ScriptDrawer } from "./ScriptDrawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);
const B = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [7, 8, 9] }]);

const StubEditor: ComponentType<ScriptEditorProps> = ({ value, onChange }) =>
    createElement("textarea", {
        "aria-label": "Script editor",
        value,
        onChange: (e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
    });

let mounted: { root: Root; container: HTMLElement } | null = null;

async function mount(store: StoreApi<VisualizerStore>) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted = { root, container };
    await act(async () => {
        root.render(createElement(ScriptDrawer, { editor: StubEditor, store, defaultOpen: true }));
    });
    return container;
}

const area = (c: HTMLElement) => c.querySelector("textarea") as HTMLTextAreaElement;
const status = (c: HTMLElement) => c.querySelector("[data-script-status]")?.textContent ?? "";
const runButton = (c: HTMLElement) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Run") as HTMLButtonElement;

async function type(el: HTMLTextAreaElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(el: HTMLElement) {
    await act(async () => {
        el.click();
    });
}

describe("ScriptDrawer", () => {
    beforeEach(() => saveScript.mockClear());
    afterEach(async () => {
        vi.useRealTimers();
        if (mounted) {
            const m = mounted;
            await act(async () => m.root.unmount());
            m.container.remove();
            mounted = null;
        }
    });

    it("starts from store.scriptText", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        expect(area(c).value).toBe(A);
    });

    it("follows external changes of the store script", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        await act(async () => {
            store.getState().loadScriptText(B);
        });
        expect(area(c).value).toBe(B);
    });

    it("Run loads the editor text through the store", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        saveScript.mockClear();
        await type(area(c), B);
        expect(store.getState().scriptText).toBe(A); // typing alone does not commit
        await click(runButton(c));
        expect(store.getState().scriptText).toBe(B);
        expect(store.getState().compiled?.frames.length).toBe(1);
        expect(saveScript).toHaveBeenCalledTimes(1);
        expect(saveScript).toHaveBeenCalledWith(B);
    });

    it("never saves or loads an empty script", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        saveScript.mockClear();
        await type(area(c), "   ");
        await click(runButton(c));
        expect(store.getState().scriptText).toBe(A);
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("resets the run summary when the store script changes", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        expect(status(c)).not.toMatch(/Ready/);
        await click(runButton(c));
        expect(status(c)).toMatch(/Ready.*2 steps/);
        await act(async () => {
            store.getState().loadScriptText(B);
        });
        expect(status(c)).not.toMatch(/Ready/);
    });

    it("has no autosave of its own", async () => {
        vi.useFakeTimers();
        const store = createVisualizer();
        const c = await mount(store);
        await type(area(c), "[]");
        await act(async () => {
            vi.advanceTimersByTime(3000);
        });
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("loads a catalog example through the store and shows it in the editor", async () => {
        const store = createVisualizer();
        const c = await mount(store);
        const select = c.querySelector("select") as HTMLSelectElement;
        await act(async () => {
            select.value = "bubble-sort";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        expect(store.getState().scriptText).toBe(CATALOG_SCRIPTS["bubble-sort"]);
        expect(area(c).value).toBe(CATALOG_SCRIPTS["bubble-sort"]);
    });
});
R2_EOF

  create_file "apps/web/src/components/visualizers/ui/TransportBar.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: TransportBar Visualize button */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const visualize = vi.hoisted(() => vi.fn());
const feature = vi.hoisted(() => ({ state: "ready" as string }));

vi.mock("@/lib/workspace/VisualizerApi", () => ({ useVisualize: () => ({ visualize, loading: false, error: null }) }));
vi.mock("@/lib/auth", () => ({ useFeatureState: () => feature.state }));

import { createVisualizer } from "../engine/store";
import { TransportBar, type TransportOptions } from "./TransportBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: TransportOptions = { details: false, onDetails: () => {}, persist: true, onPersist: () => {}, help: false, onHelp: () => {} };

let mounted: { root: Root; container: HTMLElement } | null = null;

async function render(options: TransportOptions) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted = { root, container };
    await act(async () => {
        root.render(createElement(TransportBar, { store: createVisualizer(), options }));
    });
    return container;
}
const button = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('button[aria-label="Visualize algorithm"]');

describe("TransportBar Visualize", () => {
    beforeEach(() => {
        visualize.mockClear();
        feature.state = "ready";
    });
    afterEach(async () => {
        if (mounted) {
            const m = mounted;
            await act(async () => m.root.unmount());
            m.container.remove();
            mounted = null;
        }
    });

    it("is shown by default and starts Visualize on click", async () => {
        const c = await render(base);
        const b = button(c);
        expect(b).not.toBeNull();
        expect(b?.getAttribute("aria-disabled")).toBeNull();
        await act(async () => b?.click());
        expect(visualize).toHaveBeenCalledTimes(1);
    });

    it("is hidden with showVisualize={false}, other controls stay", async () => {
        const c = await render({ ...base, showVisualize: false });
        expect(button(c)).toBeNull();
        expect(c.querySelector('button[aria-label="Play"]')).not.toBeNull();
    });

    it("stays enabled for guests (the click opens the sign-in prompt)", async () => {
        feature.state = "needs-account";
        const c = await render(base);
        expect(button(c)?.getAttribute("aria-disabled")).toBeNull();
        await act(async () => button(c)?.click());
        expect(visualize).toHaveBeenCalledTimes(1);
    });

    for (const state of ["unavailable", "preview"]) {
        it(`is disabled with an explanation when the server offers no AI (${state})`, async () => {
            feature.state = state;
            const c = await render(base);
            const b = button(c);
            expect(b?.getAttribute("aria-disabled")).toBe("true");
            expect(b?.getAttribute("title")).toMatch(/not configured/i);
            expect(c.querySelector("#visualize-unavailable")?.textContent).toMatch(/not configured/i);
            await act(async () => b?.click());
            expect(visualize).not.toHaveBeenCalled();
        });
    }

    it("does not start a request while availability is still being checked", async () => {
        feature.state = "loading";
        const c = await render(base);
        expect(button(c)?.getAttribute("aria-disabled")).toBe("true");
        await act(async () => button(c)?.click());
        expect(visualize).not.toHaveBeenCalled();
    });
});
R2_EOF

  create_file "apps/web/src/components/visualizers/ui/ExamplesMenu.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: ExamplesMenu */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { EXAMPLE_TITLES, ExamplesMenu, exampleTitle } from "./ExamplesMenu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: { root: Root; container: HTMLElement } | null = null;
afterEach(async () => {
    if (mounted) {
        const m = mounted;
        await act(async () => m.root.unmount());
        m.container.remove();
        mounted = null;
    }
});

describe("ExamplesMenu", () => {
    it("has a title for every catalog entry and no stale titles", () => {
        const keys = Object.keys(CATALOG_SCRIPTS);
        for (const key of keys) expect(EXAMPLE_TITLES[key], `title for ${key}`).toBeTruthy();
        for (const key of Object.keys(EXAMPLE_TITLES)) expect(keys).toContain(key);
        expect(exampleTitle("some-new-entry")).toBe("Some new entry");
    });

    it("lists the examples and calls api.load(text) for the chosen one", async () => {
        const load = vi.fn();
        const container = document.createElement("div");
        document.body.appendChild(container);
        const root = createRoot(container);
        mounted = { root, container };
        await act(async () => {
            root.render(createElement(ExamplesMenu, { api: { load } }));
        });
        const select = container.querySelector("select") as HTMLSelectElement;
        expect(select.options.length).toBe(Object.keys(CATALOG_SCRIPTS).length + 1);
        await act(async () => {
            select.value = "binary-search";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        expect(load).toHaveBeenCalledTimes(1);
        expect(load).toHaveBeenCalledWith(CATALOG_SCRIPTS["binary-search"]);
    });
});
R2_EOF

  create_file "apps/web/src/components/visualizers/ui/scriptFile.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: script import / export helpers */
import { describe, expect, it } from "vitest";
import { LIMITS } from "@algoforge/contracts";
import { checkImportedScript, exportFileName, isJsonText } from "./scriptFile";

const SCRIPT = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);

describe("exportFileName", () => {
    it("builds a sanitized <title>.algoforge.json", () => {
        expect(exportFileName("My / Sort: v2")).toBe("My-Sort-v2.algoforge.json");
        expect(exportFileName(null)).toBe("visualization.algoforge.json");
        expect(exportFileName("???")).toBe("visualization.algoforge.json");
        expect(exportFileName("CON")).toBe("visualization-CON.algoforge.json");
        expect(exportFileName("a".repeat(200)).length).toBeLessThanOrEqual(60 + ".algoforge.json".length);
    });
});

describe("checkImportedScript", () => {
    it("accepts a valid script (and strips a BOM)", () => {
        expect(checkImportedScript(SCRIPT)).toEqual({ ok: true, text: SCRIPT });
        expect(checkImportedScript("\uFEFF" + SCRIPT)).toEqual({ ok: true, text: SCRIPT });
    });
    it("rejects empty, oversize, non-JSON and non-object files", () => {
        for (const raw of ["", "  \n", "x".repeat(LIMITS.script.maxChars + 1), "not json", "42", "null"]) {
            expect(checkImportedScript(raw).ok, raw.slice(0, 20)).toBe(false);
        }
    });
    it("rejects scripts the compiler refuses, with the line number", () => {
        const r = checkImportedScript(JSON.stringify([{ step: 1, id: "A", ds: "nope", op: "initialize" }]));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error).toMatch(/line \d+/);
    });
    it("rejects a script without steps", () => {
        expect(checkImportedScript("[]").ok).toBe(false);
    });
});

describe("isJsonText", () => {
    it("tells JSON from text", () => {
        expect(isJsonText(SCRIPT)).toBe(true);
        expect(isJsonText("{")).toBe(false);
    });
});
R2_EOF

  create_file "apps/web/src/lib/auth/featureState.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: the visualize feature key */
import { describe, expect, it } from "vitest";
import type { CapabilitiesResponse } from "@algoforge/contracts";
import { resolveFeatureState } from "./featureState";

const caps = (visualize: boolean): CapabilitiesResponse => ({
    analysis: visualize,
    assistant: visualize,
    sharing: true,
    savedWork: true,
    visualize,
    limits: { codeMaxChars: 1, scriptMaxChars: 1, messageMaxChars: 1 },
});
const input = (over: Partial<Parameters<typeof resolveFeatureState>[1]> = {}) => ({
    authStatus: "authed" as const,
    capabilities: caps(true),
    capabilitiesLoading: false,
    mockEnabled: false,
    uiReady: true,
    ...over,
});

describe("resolveFeatureState('visualize')", () => {
    it("is ready for a signed-in person when the server offers it", () => {
        expect(resolveFeatureState("visualize", input())).toBe("ready");
    });
    it("asks guests to sign in", () => {
        expect(resolveFeatureState("visualize", input({ authStatus: "guest" }))).toBe("needs-account");
    });
    it("is unavailable when the server has no AI (preview only where samples are enabled)", () => {
        expect(resolveFeatureState("visualize", input({ capabilities: caps(false) }))).toBe("unavailable");
        expect(resolveFeatureState("visualize", input({ capabilities: caps(false), mockEnabled: true }))).toBe("preview");
        expect(resolveFeatureState("visualize", input({ capabilities: undefined }))).toBe("unavailable");
    });
    it("is loading while capabilities load", () => {
        expect(resolveFeatureState("visualize", input({ capabilitiesLoading: true }))).toBe("loading");
    });
});
R2_EOF

  create_file "apps/api/src/utils/capabilities.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: capabilities contract and builder */
import { describe, expect, it } from "vitest";
import { CapabilitiesResponseSchema } from "@algoforge/contracts";
import { buildCapabilities } from "./capabilities";

describe("buildCapabilities", () => {
  it("offers visualize only when AI is configured", () => {
    expect(buildCapabilities({ aiConfigured: true }).visualize).toBe(true);
    expect(buildCapabilities({ aiConfigured: false }).visualize).toBe(false);
  });

  it("keeps analysis, assistant and visualize on the same AI switch", () => {
    for (const aiConfigured of [true, false]) {
      const c = buildCapabilities({ aiConfigured });
      expect([c.analysis, c.assistant, c.visualize]).toEqual([aiConfigured, aiConfigured, aiConfigured]);
    }
  });

  it("never turns off sharing or saved work because AI is missing", () => {
    const c = buildCapabilities({ aiConfigured: false });
    expect(c.sharing).toBe(true);
    expect(c.savedWork).toBe(true);
  });

  it("matches the shared contract", () => {
    for (const aiConfigured of [true, false]) {
      expect(CapabilitiesResponseSchema.safeParse(buildCapabilities({ aiConfigured })).success).toBe(true);
    }
  });
});
R2_EOF

  create_file "apps/api/src/services/capabilities.service.test.ts" "R2-MANAGED" <<'R2_EOF'
/* R2-MANAGED: capabilities service reads the real AI configuration */
import { beforeEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({ geminiApiKey: "", ai: { model: "" } }));
vi.mock("../config/env", () => ({ env: envMock }));

import { capabilitiesService } from "./capabilities.service";

describe("capabilitiesService.get", () => {
  beforeEach(() => {
    envMock.geminiApiKey = "";
    envMock.ai.model = "";
  });

  it("disables visualize when GEMINI_API_KEY is unset", () => {
    envMock.ai.model = "some-model";
    expect(capabilitiesService.get().visualize).toBe(false);
  });

  it("disables visualize when no model is chosen", () => {
    envMock.geminiApiKey = "key";
    expect(capabilitiesService.get().visualize).toBe(false);
  });

  it("enables visualize when the key and the model are set", () => {
    envMock.geminiApiKey = "key";
    envMock.ai.model = "some-model";
    const c = capabilitiesService.get();
    expect(c.visualize).toBe(true);
    expect(c.analysis).toBe(true);
    expect(c.assistant).toBe(true);
  });
});
R2_EOF

  # ---------------------------------------------------------------- assistant context
  task "Applying assistant context (read the script from the store)"
  edit_file "apps/web/src/lib/assistant/context.ts" <<'R2_EOF'
@@OLD
import { loadScript } from "@/components/visualizers/script/storage";
import { describeStep }
@@NEW
import { describeStep }
@@END
@@OLD
  const { compiled, transport } = visualizer.getState();
  const script = loadScript();
@@NEW
  const { compiled, transport, scriptText } = visualizer.getState();
  // The store is the single source of truth for the current script text (recallAlgorithm below is unchanged).
  const script = scriptText || null;
@@END
R2_EOF
}

# =============================================================================
# 1. dry run (touches nothing), 2. backup dir, 3. real run
# =============================================================================
echo "[CHECK] Verifying every expected source pattern (dry run, nothing is modified)"
DRY=1
apply_all
DRY=0
info "All patterns match the analyzed code."

echo "[BACKUP] Creating backups"
TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR=".phase2-backup/r2-$TS"
n=0
until mkdir "$BACKUP_DIR" 2>/dev/null; do n=$((n + 1)); BACKUP_DIR=".phase2-backup/r2-$TS-$n"; done
mkdir -p "$BACKUP_DIR/files" "$BACKUP_DIR/logs"
MANIFEST="$BACKUP_DIR/manifest.txt"
: > "$MANIFEST"
LOG_DIR="$BACKUP_DIR/logs"
info "Backup location: $BACKUP_DIR (originals are copied there before they are changed)"

APPLYING=1
apply_all
APPLYING=0

# ----------------------------------------------------------------------------- post-apply verification
echo "[CHECK] Verifying the result"
leftover="$(grep -rnE 'load\(compileScript\(|getState\(\)\.load\(' apps/web/src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' || true)"
if [[ -n "$leftover" ]]; then
  echo "$leftover" >&2
  die "Direct load(compileScript(...)) style calls are still present (listed above)."
fi
savers="$(grep -rnE 'saveScript\(' apps/web/src --include='*.ts' --include='*.tsx' | grep -vE '\.test\.|script/storage\.ts|engine/store\.ts' || true)"
if [[ -n "$savers" ]]; then
  echo "$savers" >&2
  die "saveScript() is still called outside the store (competing persistence)."
fi
grep -q 'loadScriptText' apps/web/src/components/visualizers/engine/store.ts || die "loadScriptText missing from the store."
info "No direct script-loading calls or competing saveScript callers remain."

# ----------------------------------------------------------------------------- validation
run_cmd() {
  local label="$1"; shift
  local log="$LOG_DIR/$(printf '%02d' $(( ${#CMD_RUN[@]} + 1 )))-${label//[^A-Za-z0-9]/_}.log"
  CMD_RUN+=("$label")
  echo "[VALIDATE] $label"
  if "$@" > "$log" 2>&1; then
    CMD_PASS+=("$label"); echo "           PASS"
  else
    CMD_FAIL+=("$label"); echo "           FAIL (full log: $log)"
    tail -n 25 "$log" | sed 's/^/           | /'
  fi
  return 0
}

if [[ "$DO_VALIDATE" -eq 1 ]]; then
  echo "[VALIDATE] Running tests and checks (this can take a while)"
  run_cmd "web targeted tests (store, ScriptDrawer, TransportBar, ExamplesMenu, scriptFile, featureState)" \
    pnpm --filter @algoforge/web exec vitest run store.test ScriptDrawer.test TransportBar.test ExamplesMenu.test scriptFile.test featureState.test
  run_cmd "api targeted tests (capabilities)" \
    pnpm --filter api exec vitest run src/utils/capabilities.test.ts src/services/capabilities.service.test.ts
  run_cmd "pnpm db:generate"   pnpm db:generate
  run_cmd "pnpm typecheck"     pnpm typecheck
  run_cmd "pnpm typecheck:web" pnpm typecheck:web
  run_cmd "pnpm lint"          pnpm lint
  run_cmd "pnpm lint:web"      pnpm lint:web
  run_cmd "pnpm test"          pnpm test
  run_cmd "pnpm build:api"     pnpm build:api
  run_cmd "pnpm build:web"     pnpm build:web
else
  warn "Validation skipped (--no-validate)."
fi

# ----------------------------------------------------------------------------- report
print_list() { local t="$1" x; shift; echo "  $t ($#):"; for x in "$@"; do echo "    - $x"; done; }

echo
echo "==================== R2 REPORT ===================="
print_list "Files created"   ${CREATED[@]+"${CREATED[@]}"}
print_list "Files modified"  ${MODIFIED[@]+"${MODIFIED[@]}"}
print_list "Files deleted"
print_list "Files skipped (already applied)" ${SKIPPED[@]+"${SKIPPED[@]}"}
print_list "Files backed up" ${BACKED_UP[@]+"${BACKED_UP[@]}"}
echo "  Backup folder: $BACKUP_DIR   (undo with: ./phase2.sh --rollback $BACKUP_DIR)"
echo "  Tasks applied: R2-T1 R2-T2 R2-T3 R2-T4 R2-T5 R2-T6 R2-T7 R2-T8 R2-T9 R2-T10 + assistant context"
print_list "Commands executed" ${CMD_RUN[@]+"${CMD_RUN[@]}"}
print_list "Commands passed"   ${CMD_PASS[@]+"${CMD_PASS[@]}"}
print_list "Commands failed"   ${CMD_FAIL[@]+"${CMD_FAIL[@]}"}
echo "  Acceptance criteria:"
if [[ "$DO_VALIDATE" -eq 1 && ${#CMD_RUN[@]} -gt 0 ]]; then
  if [[ ${#CMD_FAIL[@]} -eq 0 ]]; then A8="PASS (unit tests)"; else A8="see failed commands above"; fi
else
  A8="not run"
fi
echo "    5 (visualize capability gate)   : covered by unit tests only; verify in the browser with GEMINI_API_KEY unset"
echo "    6 (code/language preserved)     : implemented; verify against a real API in the browser"
echo "    7 (single source of truth)      : verified statically (no direct loads, no competing saveScript) + unit tests"
echo "    8 (store/ScriptDrawer/TransportBar tests): $A8"
echo "    1, 2, 3, 4                      : NOT verified (no browser testing was run); check them manually"
echo "==================================================="

if [[ ${#CMD_FAIL[@]} -gt 0 ]]; then
  echo "[WARN] R2 files were applied, but ${#CMD_FAIL[@]} validation command(s) failed. Not reporting success."
  exit 1
fi
echo "[SUCCESS] R2 implementation completed"
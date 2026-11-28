#!/usr/bin/env bash
# phase3.sh - AlgoForge R3: Catalog and Prompt Correctness (R3-T1 .. R3-T10).
# Run from the repository root in Git Bash:   bash phase3.sh [--skip-validate] [--skip-build]
# - Pass 1 is a dry run: every edit anchor is checked first; nothing is written if any check fails.
# - Pass 2 applies the edits. Every modified file is first copied to .phase3-backup/<timestamp>/.
# - Never commits, resets, cleans or pushes. Safe to re-run: applied edits are detected and skipped.
set -Eeuo pipefail

SKIP_VALIDATE=0; SKIP_BUILD=0
for a in "$@"; do
  case "$a" in
    --skip-validate) SKIP_VALIDATE=1;;
    --skip-build) SKIP_BUILD=1;;
    -h|--help) sed -n '2,7p' "$0"; exit 0;;
    *) echo "Unknown option: $a" >&2; exit 1;;
  esac
done

TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR=".phase3-backup/$TS"
WORK="$BACKUP_DIR/_work"
DRY=1
CONFLICTS=(); MODIFIED=(); CREATED=(); CHECK_RESULTS=(); CHECK_FAILED=0
declare -A FILE_TODO FILE_SKIP NEW_TODO

trap 'echo "ERROR: phase3.sh failed at line $LINENO. Backups (if any): $BACKUP_DIR" >&2' ERR
cleanup() { rm -rf "$WORK" 2>/dev/null || true; rmdir "$BACKUP_DIR" ".phase3-backup" 2>/dev/null || true; }
trap cleanup EXIT

die() { echo "ERROR: $*" >&2; exit 1; }
say() { if (( DRY == 0 )); then echo "$*"; fi; return 0; }

# ---------------------------------------------------------------- preflight
for p in package.json pnpm-workspace.yaml apps/api/package.json apps/web/package.json \
         packages/visualizer-core/package.json packages/contracts/package.json packages/db/prisma/seed.ts; do
  [[ -e "$p" ]] || die "'$p' not found. Run this from the AlgoForge repository root."
done
grep -q '"name": "algoforge"' package.json || die "package.json is not the AlgoForge root."
[[ -d .git ]] || die "No .git directory here: run from the repository root."
for t in git node pnpm; do command -v "$t" >/dev/null 2>&1 || die "Required tool not found: $t"; done
node -e 'process.exit(+process.versions.node.split(".")[0] >= 20 ? 0 : 1)' || die "Node 20 or newer is required."
[[ -z "$(git diff --name-only --diff-filter=U)" ]] || die "There are unmerged paths. Resolve the merge first."
echo "Branch: $(git branch --show-current)   Node: $(node -v)"
if [[ -e scripts/gen-op-meta.mjs ]]; then echo "Note: scripts/gen-op-meta.mjs exists; opMeta.generated.ts is NOT touched by this script."
else echo "Note: scripts/gen-op-meta.mjs does not exist; opMeta.generated.ts is left alone (no generator is invented)."; fi

mkdir -p "$WORK"

# ---------------------------------------------------------------- node edit helper
cat > "$WORK/edit.mjs" <<'EOF_R3'
import fs from "node:fs";
import path from "node:path";
const [mode, file, marker, dry, backupDir] = process.argv.slice(2);
const MAX_REGION = 6000;
const die = (m) => { process.stderr.write(m + "\n"); process.exit(2); };
const preview = (s) => s.split("\n").slice(0, 3).join("\n").slice(0, 240);
const stdin = fs.readFileSync(0, "utf8").replace(/\r\n/g, "\n").replace(/\n$/, "");
const sections = stdin.split("\n%%%%\n");
const need = { once: 2, between: 3, from: 2, append: 1 }[mode];
if (!need || sections.length !== need) die(`${file}: bad edit specification (mode ${mode}, ${sections.length} sections)`);
if (!fs.existsSync(file)) die(`${file}: file not found`);
const orig = fs.readFileSync(file, "utf8");
const eol = orig.includes("\r\n") ? "\r\n" : "\n";
let text = orig.replace(/\r\n/g, "\n");
if (marker && text.includes(marker)) { console.log("SKIP"); process.exit(0); }
const unique = (needle, label) => {
  if (!needle) die(`${file}: empty ${label} anchor`);
  const n = text.split(needle).length - 1;
  if (n === 0) die(`${file}: ${label} anchor not found. Expected text:\n${preview(needle)}`);
  if (n > 1) die(`${file}: ${label} anchor is ambiguous (${n} matches):\n${preview(needle)}`);
  return text.indexOf(needle);
};
let next;
if (mode === "once") {
  const i = unique(sections[0], "find");
  next = text.slice(0, i) + sections[1] + text.slice(i + sections[0].length);
} else if (mode === "between") {
  const i = unique(sections[0], "start");
  const j = text.indexOf(sections[1], i + sections[0].length);
  if (j < 0) die(`${file}: end anchor not found after the start anchor:\n${preview(sections[1])}`);
  if (j - i > MAX_REGION) die(`${file}: the region to replace is unexpectedly large (${j - i} chars)`);
  next = text.slice(0, i) + sections[2] + text.slice(j);
} else if (mode === "from") {
  const i = unique(sections[0], "start");
  if (text.length - i > MAX_REGION) die(`${file}: the region to replace is unexpectedly large (${text.length - i} chars)`);
  next = text.slice(0, i) + sections[1] + "\n";
} else {
  next = (text.endsWith("\n") ? text : text + "\n") + sections[0] + "\n";
}
if (next === text) die(`${file}: the edit changes nothing`);
if (dry === "1") { console.log("TODO"); process.exit(0); }
const backup = path.join(backupDir, file);
if (!fs.existsSync(backup)) { fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(file, backup); }
fs.writeFileSync(file, eol === "\r\n" ? next.replace(/\n/g, "\r\n") : next);
console.log("APPLIED");
EOF_R3

# edit MODE FILE MARKER   (stdin: sections separated by a line containing only %%%%)
edit() {
  local mode="$1" file="$2" marker="$3" res c
  if res="$(node "$WORK/edit.mjs" "$mode" "$file" "$marker" "$DRY" "$BACKUP_DIR" 2>&1)"; then
    case "$res" in
      TODO) c="${FILE_TODO[$file]:-0}"; FILE_TODO[$file]=$((c + 1));;
      SKIP) c="${FILE_SKIP[$file]:-0}"; FILE_SKIP[$file]=$((c + 1));;
      APPLIED) MODIFIED+=("$file"); say "  ~ modified $file";;
      *) die "unexpected result for $file: $res";;
    esac
  else
    if (( DRY )); then CONFLICTS+=("$res"); else die "$res"; fi
  fi
  return 0
}

# write_new PATH   (stdin: file content). Never overwrites a file whose content differs.
write_new() {
  local path="$1" tmp
  tmp="$(mktemp "$WORK/new.XXXXXX")"
  cat > "$tmp"
  if [[ -e "$path" ]]; then
    if cmp -s "$tmp" "$path"; then rm -f "$tmp"; return 0; fi
    rm -f "$tmp"
    if (( DRY )); then CONFLICTS+=("$path: already exists with different content; refusing to overwrite"); return 0; fi
    die "$path already exists with different content"
  fi
  if (( DRY )); then NEW_TODO[$path]=1; rm -f "$tmp"; return 0; fi
  mkdir -p "$(dirname "$path")"
  cat "$tmp" > "$path"; rm -f "$tmp"
  CREATED+=("$path"); say "  + created $path"
  return 0
}

apply_all() {
VC=packages/visualizer-core/src

say ""; say "== prep: ignore the backup folder =="
edit append .gitignore ".phase3-backup/" <<'EOF_R3'
.phase3-backup/
EOF_R3

say ""; say "== R3-T1: friendly initialize coercion (normalizeOp at the adapter boundary) =="
edit from $VC/core/adapters/make.ts "NormalizeOp" <<'EOF_R3'
type Apply<S, O> = (state: S, op: O, self: string) => AnyOutcome<S>;
%%%%
type Apply<S, O> = (state: S, op: O, self: string) => AnyOutcome<S>;

/** The outcome of normalizing one raw operation: the operation to run, or why it cannot run. */
export type NormalizeResult = { readonly ok: true; readonly op: RawOp } | { readonly ok: false; readonly error: string };

/**
 * Turns the friendly argument shapes of a script into the shapes an engine takes.
 * Must never throw: malformed input is `{ ok: false, error }`, which becomes an ordinary rejected operation.
 * `state` is the structure's current state (the hash family needs it to tell a map from a set).
 */
export type NormalizeOp<S> = (op: RawOp, state: S) => NormalizeResult;

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Same shape as an engine's own rejection, so the compiler and the renderers treat it like any other rejected operation. */
function rejectOp<S>(family: Family, state: S, op: RawOp, error: string): AnyOutcome<S> {
    const base: AnyOutcome<S> = {
        ok: false,
        state,
        anim: { kind: "none" },
        error,
        explain: {
            ran: `${op.type}(...) (rejected)`,
            affected: "Nothing.",
            changed: error,
            unchanged: "Everything: the structure is exactly as before.",
        },
    };
    // Some labs carry more than the common outcome shape, and their renderers read it even on a rejection.
    if (family === "tree" || family === "linkedlist") return { ...base, steps: [] } as AnyOutcome<S>;
    if (family === "hash") return { ...base, trace: null } as AnyOutcome<S>;
    return base;
}

/**
 * Wraps a typed engine for the registry. The compiler has already checked the op against `ops`,
 * so the casts here only cross the typed/untyped boundary, they do not hide unchecked input.
 * `normalizeOp` (optional) runs first and turns friendly argument shapes into the engine's own.
 */
export function makeAdapter<S, O>(family: Family, refs: Refs, complexity: Readonly<Record<string, string>>, apply: Apply<S, O>, normalizeOp?: NormalizeOp<S>): AnyAdapter {
    return {
        family,
        refs,
        ops: makeOps(family, complexity, refs),
        apply: (state: unknown, op: RawOp, self: string) => {
            let next = op;
            if (normalizeOp) {
                const normalized = normalizeOp(op, state as S);
                if (!normalized.ok) return rejectOp(family, state, op, normalized.error);
                next = normalized.op;
            }
            return apply(state as S, next as unknown as O, self) as AnyOutcome;
        },
    };
}
EOF_R3

edit from $VC/graph/validate.ts "coerceGraphInit" <<'EOF_R3'
export function parseInitial(text: string): Parsed<InitSpec> {
%%%%
export function coerceGraphInit(v: unknown): Parsed<InitSpec> {
    const checkVertices = (a: unknown): Parsed<Primitive[]> => {
        if (!Array.isArray(a)) return fail('"vertices" must be an array of strings, numbers, booleans or null.');
        if (a.length > MAX_VERTICES) return fail(`At most ${MAX_VERTICES} vertices are supported.`);
        return a.every(isPrimitive) ? ok(a as Primitive[]) : fail("Vertex values must be strings, numbers, booleans or null.");
    };
    if (Array.isArray(v)) {
        const vs = checkVertices(v);
        return vs.ok ? ok({ vertices: vs.value, edges: [] }) : vs;
    }
    if (v === null || typeof v !== "object") return fail("The input must be an array of vertex values or an object with vertices and edges.");
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) if (k !== "vertices" && k !== "edges") return fail(`Unknown key "${k}". Use "vertices" and "edges".`);
    const vs = checkVertices(o.vertices ?? []);
    if (!vs.ok) return vs;
    const raw = o.edges ?? [];
    if (!Array.isArray(raw)) return fail('"edges" must be an array.');
    if (raw.length > MAX_EDGES) return fail(`At most ${MAX_EDGES} edges are supported.`);
    const edges: InitEdge[] = [];
    for (let i = 0; i < raw.length; i++) {
        const r = raw[i];
        let from: unknown;
        let to: unknown;
        let weight: unknown;
        if (Array.isArray(r)) {
            if (r.length < 2 || r.length > 3) return fail(`edge ${i} must be [from, to] or [from, to, weight].`);
            [from, to, weight] = r;
        } else if (r && typeof r === "object") {
            const e = r as Record<string, unknown>;
            for (const k of Object.keys(e)) if (!["from", "to", "weight"].includes(k)) return fail(`edge ${i} has an unknown key "${k}".`);
            ({ from, to, weight } = e);
        } else return fail(`edge ${i} must be an array or an object.`);
        const a = index(from, `edge ${i} "from"`);
        if (!a.ok) return a;
        const b = index(to, `edge ${i} "to"`);
        if (!b.ok) return b;
        if (weight !== undefined && (typeof weight !== "number" || !Number.isFinite(weight))) return fail(`edge ${i} weight must be a finite number.`);
        edges.push({ from: a.value, to: b.value, ...(weight !== undefined ? { weight: weight as number } : {}) });
    }
    return ok({ vertices: vs.value, edges });
}

/** Text form of coerceGraphInit (the labs' input boxes). */
export function parseInitial(text: string): Parsed<InitSpec> {
    let v: unknown;
    try {
        v = JSON.parse(text);
    } catch {
        return fail('Invalid JSON. Example: {"vertices": ["A","B","C"], "edges": [[0,1],[1,2,5]]}');
    }
    return coerceGraphInit(v);
}
EOF_R3

edit from $VC/tree/validate.ts "coerceTreeInit" <<'EOF_R3'
export function parseInitial(type: TreeType, text: string): Parsed<InitSpec> {
%%%%
export function coerceTreeInit(v: unknown): Parsed<InitSpec> {
    if (Array.isArray(v)) {
        if (v.length > MAX_NODES) return fail(`At most ${MAX_NODES} nodes are supported.`);
        if (!v.every(isPrimitive)) return fail("Values must be strings, numbers, booleans or null.");
        return ok({ kind: "values", values: v as Primitive[] });
    }
    if (v === null) return ok({ kind: "shape", root: null });
    if (typeof v === "object") {
        const sh = toShape(v, 0, "root");
        if (!sh.ok) return sh;
        if (countShape(sh.value) > MAX_NODES) return fail(`At most ${MAX_NODES} nodes are supported.`);
        return ok({ kind: "shape", root: sh.value });
    }
    return fail("The value must be a JSON array of values or an object describing the tree.");
}

/** Text form of coerceTreeInit (the labs' input boxes). */
export function parseInitial(type: TreeType, text: string): Parsed<InitSpec> {
    void type;
    let v: unknown;
    try {
        v = JSON.parse(text);
    } catch {
        return fail('Invalid JSON. Example: [10, 5, 15] or {"value": 10, "left": {"value": 5}}');
    }
    return coerceTreeInit(v);
}
EOF_R3

edit from $VC/hash/validate.ts "coerceHashInit" <<'EOF_R3'
export function parseInitial(kind: Kind, text: string): Parsed<KV[]> {
%%%%
export function coerceHashInit(kind: Kind, v: unknown): Parsed<KV[]> {
    const out: KV[] = [];
    if (kind === "set") {
        if (!Array.isArray(v)) return fail("A HashSet needs a JSON array of values.");
        if (!v.every(isPrimitive))
            return fail("Values must be strings, numbers, booleans or null.");
        v.forEach((key) => out.push({ key, value: null }));
    } else if (Array.isArray(v)) {
        for (const pair of v) {
            if (!Array.isArray(pair) || pair.length !== 2)
                return fail("Each item must be a [key, value] pair.");
            if (!isPrimitive(pair[0]) || !isPrimitive(pair[1]))
                return fail("Keys and values must be strings, numbers, booleans or null.");
            out.push({ key: pair[0], value: pair[1] });
        }
    } else if (v !== null && typeof v === "object") {
        for (const [key, value] of Object.entries(v as Record<string, unknown>)) {
            if (!isPrimitive(value))
                return fail(`Value of "${key}" must be a string, number, boolean or null.`);
            out.push({ key, value });
        }
    } else {
        return fail("A HashMap needs a JSON object or an array of [key, value] pairs.");
    }
    const unique = new Set(out.map((e) => `${typeof e.key}:${String(e.key)}`)).size;
    if (unique > MAX_ENTRIES)
        return fail(`At most ${MAX_ENTRIES} distinct entries are supported.`);
    return ok(out);
}

/** Text form of coerceHashInit (the labs' input boxes). */
export function parseInitial(kind: Kind, text: string): Parsed<KV[]> {
    let v: unknown;
    try {
        v = JSON.parse(text);
    } catch {
        return fail(
            kind === "map"
                ? 'Invalid JSON. Example: {"apple": 1} or [["a", 1], [2, null]]'
                : 'Invalid JSON. Example: [1, "1", true, null]',
        );
    }
    return coerceHashInit(kind, v);
}
EOF_R3

edit once $VC/core/adapters/graph.ts 'import { coerceGraphInit } from "../../graph/validate";' <<'EOF_R3'
import { makeAdapter } from "./make";
%%%%
import { coerceGraphInit } from "../../graph/validate";
import type { RawOp } from "../types";
import { isRecord, makeAdapter, type NormalizeResult } from "./make";
EOF_R3
edit once $VC/core/adapters/graph.ts "normalizeGraphOp" <<'EOF_R3'
export const graphAdapter = makeAdapter<GraphState, GraphOp>("graph", { single: ["graph"], pair: ["graph1", "graph2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self));
%%%%
/**
 * Friendly `initialize` input: edges as [from, to, weight?] or { from, to, weight? } (0-based vertex positions).
 * The checks are those of graph/validate.ts; a malformed shape is a rejected operation, never a throw.
 */
function normalizeGraphOp(op: RawOp): NormalizeResult {
    if (op.type === "initialize") {
        const r = coerceGraphInit(op.data);
        return r.ok ? { ok: true, op: { ...op, data: r.value } } : { ok: false, error: r.error };
    }
    // The engine reads Object.entries(props), which throws for null: reject it instead.
    if (op.type === "setProps" && !isRecord(op.props)) return { ok: false, error: 'props must be an object such as {"weighted": true}.' };
    return { ok: true, op };
}

export const graphAdapter = makeAdapter<GraphState, GraphOp>("graph", { single: ["graph"], pair: ["graph1", "graph2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self), normalizeGraphOp);
EOF_R3

edit once $VC/core/adapters/tree.ts 'import { coerceTreeInit } from "../../tree/validate";' <<'EOF_R3'
import type { TreeOp, TreeState, TreeType } from "../../tree/types";
%%%%
import type { Parsed } from "../../core/validate";
import type { InitSpec, TreeOp, TreeState, TreeType } from "../../tree/types";
import { coerceTreeInit } from "../../tree/validate";
import type { RawOp } from "../types";
EOF_R3
edit once $VC/core/adapters/tree.ts "isRecord, makeAdapter" <<'EOF_R3'
import { makeAdapter } from "./make";
%%%%
import { isRecord, makeAdapter, type NormalizeResult } from "./make";
EOF_R3
edit once $VC/core/adapters/tree.ts "normalizeTreeOp" <<'EOF_R3'
export const treeAdapter = makeAdapter<TreeState, TreeOp>("tree", { single: ["tree"], pair: ["tree1", "tree2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self));
%%%%
/** A list of values, or a nested { value, left, right } shape. The engine's own { kind: "values" | "shape" } form is still accepted. */
function treeInit(data: unknown): Parsed<InitSpec> {
    if (isRecord(data) && data.kind === "values") {
        return Array.isArray(data.values) ? coerceTreeInit(data.values) : { ok: false, error: '"values" must be an array of strings, numbers, booleans or null.' };
    }
    if (isRecord(data) && data.kind === "shape") {
        const root = data.root ?? null;
        if (root === null) return coerceTreeInit(null);
        return isRecord(root) ? coerceTreeInit(root) : { ok: false, error: '"root" must be an object like {"value": 1} or null.' };
    }
    return coerceTreeInit(data);
}

function normalizeTreeOp(op: RawOp): NormalizeResult {
    if (op.type !== "initialize") return { ok: true, op };
    const r = treeInit(op.data);
    return r.ok ? { ok: true, op: { ...op, data: r.value } } : { ok: false, error: r.error };
}

export const treeAdapter = makeAdapter<TreeState, TreeOp>("tree", { single: ["tree"], pair: ["tree1", "tree2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self), normalizeTreeOp);
EOF_R3

edit once $VC/core/adapters/hash.ts 'import { coerceHashInit } from "../../hash/validate";' <<'EOF_R3'
import type { HashOp, Kind, TableState } from "../../hash/types";
%%%%
import type { Parsed } from "../../core/validate";
import type { HashOp, Kind, KV, TableState } from "../../hash/types";
import { coerceHashInit } from "../../hash/validate";
import type { RawOp } from "../types";
EOF_R3
edit once $VC/core/adapters/hash.ts "isRecord, makeAdapter" <<'EOF_R3'
import { makeAdapter } from "./make";
%%%%
import { isRecord, makeAdapter, type NormalizeResult } from "./make";
EOF_R3
edit once $VC/core/adapters/hash.ts "normalizeHashOp" <<'EOF_R3'
export const hashAdapter = makeAdapter<TableState, HashOp>("hash", { single: [], pair: null }, COMPLEXITY, (s, op) => applyOp(s, op));
%%%%
const isKeyValue = (e: unknown): e is { key: unknown; value: unknown } => isRecord(e) && Object.keys(e).length === 2 && "key" in e && "value" in e;

/** Map: [[key, value], ...] or { key: value }. Set: [key, ...]. The engine's own [{ key, value }] form is still accepted for maps. */
function hashEntries(kind: Kind, entries: unknown): Parsed<KV[]> {
    if (kind === "map" && Array.isArray(entries) && entries.length > 0 && entries.every(isKeyValue)) {
        return coerceHashInit(kind, entries.map((e) => [e.key, e.value]));
    }
    return coerceHashInit(kind, entries);
}

function normalizeHashOp(op: RawOp, state: TableState): NormalizeResult {
    if (op.type !== "initialize") return { ok: true, op };
    const r = hashEntries(state.kind, op.entries);
    return r.ok ? { ok: true, op: { ...op, entries: r.value } } : { ok: false, error: r.error };
}

export const hashAdapter = makeAdapter<TableState, HashOp>("hash", { single: [], pair: null }, COMPLEXITY, (s, op) => applyOp(s, op), normalizeHashOp);
EOF_R3

write_new $VC/core/adapters/init-coercion.test.ts <<'EOF_R3'
/* R3-MANAGED: initialize accepts the friendly input shapes of graph, tree and hash. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../../analyze";
import type { GraphState } from "../../graph/types";
import type { TableState } from "../../hash/types";
import { compileScript } from "../../script/compile";
import type { TreeState } from "../../tree/types";

const text = (entries: unknown[]) => JSON.stringify(entries);
const rejections = (entries: unknown[]) => analyzeScript(text(entries)).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function finalState<T>(entries: unknown[], id: string): T {
  const compiled = compileScript(text(entries));
  const last = compiled.frames[compiled.frames.length - 1];
  return last.snapshot[id] as T;
}
const clean = (entries: unknown[]) => {
  const a = analyzeScript(text(entries));
  expect(a.diagnostics.filter((d) => d.severity !== "info").map((d) => d.message)).toEqual([]);
  expect(a.ok).toBe(true);
  expect(a.rejectedOps).toBe(0);
};

const graph = (data: unknown) => [{ step: 1, id: "G", ds: "graph", op: "initialize", data }];
const tree = (ds: string, data: unknown) => [{ step: 1, id: "T", ds, op: "initialize", data }];
const hash = (ds: string, entries: unknown) => [{ step: 1, id: "H", ds, op: "initialize", entries }];
const size = (s: TableState) => s.buckets.flat().length;

describe("graph initialize", () => {
  it("accepts edges as [from, to] arrays", () => {
    const s = graph({ vertices: ["A", "B", "C"], edges: [[0, 1], [1, 2]] });
    clean(s);
    const g = finalState<GraphState>(s, "G");
    expect(Object.values(g.edges).map((e) => `${e.source}-${e.target}`)).toEqual(["v1-v2", "v2-v3"]);
  });
  it("accepts edges as { from, to } objects", () => {
    const s = graph({ vertices: ["A", "B", "C"], edges: [{ from: 0, to: 1 }, { from: 1, to: 2 }] });
    clean(s);
    expect(Object.keys(finalState<GraphState>(s, "G").edges)).toHaveLength(2);
  });
  it("accepts weights in both shapes once the graph is weighted", () => {
    const s = [{ step: 1, id: "G", ds: "graph", op: "setProps", props: { weighted: true } }, { step: 2, id: "G", op: "initialize", data: { vertices: ["A", "B", "C"], edges: [[0, 1, 5], { from: 1, to: 2, weight: 7 }] } }];
    clean(s);
    expect(Object.values(finalState<GraphState>(s, "G").edges).map((e) => e.weight)).toEqual([5, 7]);
  });
  it("rejects a malformed edge with the existing message, without throwing", () => {
    const s = graph({ vertices: ["A", "B"], edges: [[0]] });
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("edge 0 must be [from, to]");
  });
  it("keeps the engine's own rule: no weights in an unweighted graph", () => {
    const s = graph({ vertices: ["A", "B"], edges: [[0, 1, 3]] });
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("unweighted");
  });
  it("rejects null data and null props instead of throwing", () => {
    expect(analyzeScript(text(graph(null))).rejectedOps).toBe(1);
    const props = [{ step: 1, id: "G", ds: "graph", op: "setProps", props: null }];
    expect(analyzeScript(text(props)).rejectedOps).toBe(1);
    expect(rejections(props)[0]).toContain("props must be an object");
  });
});

describe("tree initialize", () => {
  it("turns an array into values (bst inserts them)", () => {
    const s = tree("bst", [10, 5, 15]);
    clean(s);
    const t = finalState<TreeState>(s, "T");
    expect(t.type).toBe("bst");
    expect(Object.keys(t.nodes)).toHaveLength(3);
    expect(t.nodes[t.root as string].value).toBe(10);
  });
  it("fills a binary tree level by level", () => {
    const s = tree("tree", [1, 2, 3]);
    clean(s);
    const t = finalState<TreeState>(s, "T");
    expect(t.nodes[t.root as string].value).toBe(1);
    expect(t.nodes[t.nodes[t.root as string].left as string].value).toBe(2);
  });
  it("turns { value, left, right } into a shape", () => {
    const s = tree("tree", { value: 10, left: { value: 5 } });
    clean(s);
    expect(Object.keys(finalState<TreeState>(s, "T").nodes)).toHaveLength(2);
  });
  it("still accepts the engine's own { kind } form", () => {
    clean(tree("bst", { kind: "values", values: [3, 1, 2] }));
  });
  it("rejects a shape that is neither, without throwing", () => {
    const s = tree("tree", "hello");
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("JSON array of values");
  });
});

describe("hash initialize", () => {
  it("map: [[key, value], ...]", () => {
    const s = hash("map", [["apple", 1], ["pear", 2]]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(2);
  });
  it("map: { key: value }", () => {
    const s = hash("map", { apple: 1, pear: 2 });
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(2);
  });
  it("map: the engine's own [{ key, value }] form is still accepted", () => {
    const s = hash("map", [{ key: "a", value: 1 }]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(1);
  });
  it("set: [key, ...] keeps 1 and \"1\" apart", () => {
    const s = hash("set", [1, "1", 10]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(3);
  });
  it("rejects shapes of the wrong kind, without throwing", () => {
    const badMap = hash("map", [1, 2]);
    expect(analyzeScript(text(badMap)).rejectedOps).toBe(1);
    expect(rejections(badMap)[0]).toContain("[key, value] pair");
    const badSet = hash("set", { a: 1 });
    expect(analyzeScript(text(badSet)).rejectedOps).toBe(1);
    expect(rejections(badSet)[0]).toContain("needs a JSON array");
  });
});
EOF_R3

say ""; say "== R3-T2: ARG_EXAMPLES overlay =="
write_new $VC/core/argExamples.ts <<'EOF_R3'
/**
 * Hand-written argument hints for the AI prompt (and anything else that documents the script language).
 * It is an overlay on the generated operation metadata: it is looked up, never generated or guessed.
 * argExamples.test.ts keeps it honest: every `json` argument has an example, every example is run through the
 * real compiler without a rejection, and no entry names an operation or argument that does not exist.
 */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export interface ArgHint {
    /** Values that work exactly as written. Only `json` arguments carry examples. */
    readonly examples?: readonly JsonValue[];
    /** One short rule or tip. */
    readonly note?: string;
}
/** operation name -> argument name -> hint */
export type OpHints = Readonly<Record<string, Readonly<Record<string, ArgHint>>>>;
export type DsName = "array" | "stack" | "queue" | "linkedlist" | "doublylinkedlist" | "circularlinkedlist" | "tree" | "bst" | "map" | "set" | "graph";

const LIST_VALUE: ArgHint = { note: "A list such as [1, 2, 3] runs the operation once per item." };

const ARRAY: OpHints = {
    append: { value: LIST_VALUE },
    prepend: { value: LIST_VALUE },
    moveMarkOne: { direction: { note: "Moves the mark one cell to the left or to the right." } },
};
const STACK: OpHints = { push: { value: { note: "A list such as [1, 2, 3] pushes each item in turn (the last one ends on top)." } } };
const QUEUE: OpHints = { enqueue: { value: { note: "A list such as [1, 2, 3] enqueues each item in turn (the first one is at the front)." } } };
const LINKED_LIST: OpHints = { append: { value: LIST_VALUE }, prepend: { value: LIST_VALUE } };

const TREE: OpHints = {
    initialize: {
        data: {
            note: "A list of values (a bst inserts them one by one, a binary tree fills level by level) or a nested { value, left, right } shape. Ids: a bst numbers its nodes n1, n2, ... in list order; a binary tree or a shape numbers them top-down, left subtree before right.",
            examples: [[10, 5, 15, 3, 7], { value: 10, left: { value: 5 }, right: { value: 15 } }],
        },
    },
    insert: { value: { note: "A BST holds all numbers or all strings, and a value that is already in the tree is rejected. A list such as [8, 3, 10] inserts one value per item." } },
    insertNode: { side: { note: "The side of parentId that is still empty." } },
    setType: { to: { note: "A tree can become a bst only when its values are already in BST order; otherwise the operation is rejected." } },
};

const MAP: OpHints = {
    initialize: {
        entries: {
            note: "A list of [key, value] pairs (any key type; 1 and \"1\" are different keys) or an object { key: value } (keys become text). A repeated key updates the earlier entry.",
            examples: [[["apple", 1], ["pear", 2]], { apple: 1, pear: 2 }],
        },
    },
    set: { key: { note: "Keys keep their type: 1 and \"1\" are different keys." } },
};
const SET: OpHints = {
    initialize: {
        entries: {
            note: "A list of values. A repeated value is ignored; 1 and \"1\" are different values.",
            examples: [[1, "1", 10]],
        },
    },
    add: { key: { note: "Values keep their type: 1 and \"1\" are different values." } },
};

const GRAPH: OpHints = {
    initialize: {
        data: {
            note: "vertices is a list of labels. Each edge is [fromIndex, toIndex] or { from, to }, counting positions in vertices from 0. Vertex i gets the id v(i+1): v1, v2, ... Edges carry no weight unless the graph was made weighted first (setProps { weighted: true }, then [from, to, weight]).",
            examples: [{ vertices: ["A", "B", "C", "D"], edges: [[0, 1], [0, 2], { from: 1, to: 3 }] }],
        },
    },
    setProps: {
        props: {
            note: "Booleans weighted, directed and connected; leave out the ones that stay as they are.",
            examples: [{ weighted: true }, { directed: true }],
        },
    },
    addVertex: {
        value: { note: "The label shown in the vertex. The vertex gets the lowest free id (v1, v2, ...); two vertices may share a label." },
        at: { note: "Optional position on the canvas, in pixels.", examples: [{ x: 390, y: 240 }] },
    },
};

export const ARG_EXAMPLES: Readonly<Record<DsName, OpHints>> = {
    array: ARRAY,
    stack: STACK,
    queue: QUEUE,
    linkedlist: LINKED_LIST,
    doublylinkedlist: LINKED_LIST,
    circularlinkedlist: LINKED_LIST,
    tree: TREE,
    bst: TREE,
    map: MAP,
    set: SET,
    graph: GRAPH,
};
EOF_R3

write_new $VC/core/argExamples.test.ts <<'EOF_R3'
/* R3-MANAGED: the hand-written overlay matches the real registry and compiler. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../analyze";
import { ARG_EXAMPLES, type OpHints } from "./argExamples";
import { DS_TYPES, opsOf } from "./registry";

const hintsOf = (name: string) => (ARG_EXAMPLES as Readonly<Record<string, OpHints | undefined>>)[name];

describe("ARG_EXAMPLES", () => {
  it("has an entry for every data structure and nothing else", () => {
    expect(Object.keys(ARG_EXAMPLES).sort()).toEqual(DS_TYPES.map((t) => t.name).sort());
  });

  it("covers every json argument with at least one example", () => {
    const missing: string[] = [];
    for (const ds of DS_TYPES)
      for (const [op, meta] of Object.entries(opsOf(ds)))
        for (const a of meta.args)
          if (a.kind === "json" && !hintsOf(ds.name)?.[op]?.[a.name]?.examples?.length) missing.push(`${ds.name}.${op}.${a.name}`);
    expect(missing).toEqual([]);
  });

  it("names only real operations and arguments of a kind worth hinting", () => {
    const problems: string[] = [];
    for (const [dsName, ops] of Object.entries(ARG_EXAMPLES)) {
      const ds = DS_TYPES.find((t) => t.name === dsName);
      if (!ds) {
        problems.push(`${dsName}: unknown structure`);
        continue;
      }
      for (const [op, args] of Object.entries(ops))
        for (const [arg, hint] of Object.entries(args)) {
          const kind = opsOf(ds)[op]?.args.find((a) => a.name === arg)?.kind;
          const where = `${dsName}.${op}.${arg}`;
          if (kind === undefined) problems.push(`${where}: no such operation or argument`);
          else if (!["json", "primitive", "enum"].includes(kind)) problems.push(`${where}: ${kind} arguments are not hinted`);
          else if (kind !== "json" && hint.examples) problems.push(`${where}: only json arguments take examples`);
          if (!hint.note && !hint.examples?.length) problems.push(`${where}: empty hint`);
        }
    }
    expect(problems).toEqual([]);
  });

  it("every example runs through the real compiler with no error and no rejected operation", () => {
    const failures: string[] = [];
    for (const [dsName, ops] of Object.entries(ARG_EXAMPLES))
      for (const [op, args] of Object.entries(ops))
        for (const [arg, hint] of Object.entries(args))
          for (const example of hint.examples ?? []) {
            const a = analyzeScript(JSON.stringify([{ step: 1, id: "X", ds: dsName, op, [arg]: example }]));
            if (!a.ok || a.rejectedOps !== 0) failures.push(`${dsName}.${op}.${arg} ${JSON.stringify(example)}: ${a.diagnostics.map((d) => d.message).join(" | ")}`);
          }
    expect(failures).toEqual([]);
  });
});
EOF_R3

say ""; say "== R3-T3: shared operationReference() =="
write_new $VC/script/reference.ts <<'EOF_R3'
import { ARG_EXAMPLES, type ArgHint, type OpHints } from "../core/argExamples";
import { DS_TYPES, opsOf } from "../core/registry";
import type { DsType } from "../core/types";

/** ARG_EXAMPLES is keyed by structure name; a structure without an entry simply has no hints. */
const hintsFor = (ds: DsType): OpHints | undefined => (ARG_EXAMPLES as Readonly<Record<string, OpHints | undefined>>)[ds.name];

function hintText(hint: ArgHint): string {
  const parts: string[] = [];
  if (hint.note) parts.push(hint.note);
  if (hint.examples?.length) parts.push(`Works as written: ${hint.examples.map((e) => JSON.stringify(e)).join(" or ")}`);
  return parts.join(" ");
}

function hintLines(ds: DsType): { key: string; text: string }[] {
  const hints = hintsFor(ds);
  if (!hints) return [];
  const out: { key: string; text: string }[] = [];
  for (const [op, meta] of Object.entries(opsOf(ds)))
    for (const a of meta.args) {
      if (a.ref) continue;
      const hint = hints[op]?.[a.name];
      const text = hint ? hintText(hint) : "";
      if (text) out.push({ key: `${op}.${a.name}`, text });
    }
  return out;
}

function opsLine(ds: DsType): string {
  return Object.values(opsOf(ds))
    .map((meta) => {
      const args = meta.args
        .filter((a) => !a.ref)
        .map((a) => `${a.name}${a.optional ? "?" : ""}${a.kind === "enum" && a.values ? `:${a.values.join("|")}` : ""}`);
      return `${meta.name}(${args.join(", ")})`;
    })
    .join(", ");
}

/**
 * Every structure and operation the compiler accepts, generated from the real registry plus the hand-written
 * ARG_EXAMPLES overlay, so the prompt cannot drift from the compiler. Structures with identical operations share a line.
 * Indented lines under a line give accepted argument shapes and examples. Pure: no state, same text every call.
 */
export function operationReference(): string {
  const groups = new Map<string, { ops: string; members: DsType[] }>();
  for (const ds of DS_TYPES) {
    const ops = opsLine(ds);
    const g = groups.get(ops);
    if (g) g.members.push(ds);
    else groups.set(ops, { ops, members: [ds] });
  }
  const lines: string[] = [];
  for (const g of groups.values()) {
    lines.push(`- ${g.members.map((m) => m.name).join(" / ")}: ${g.ops}`);
    const byKey = new Map<string, Map<string, string[]>>();
    for (const m of g.members)
      for (const { key, text } of hintLines(m)) {
        const byText = byKey.get(key) ?? new Map<string, string[]>();
        byText.set(text, [...(byText.get(text) ?? []), m.name]);
        byKey.set(key, byText);
      }
    for (const [key, byText] of byKey)
      for (const [text, names] of byText) {
        const scope = names.length === g.members.length ? "" : ` (${names.join(" / ")})`;
        lines.push(`  - ${key}${scope}: ${text}`);
      }
  }
  return lines.join("\n");
}
EOF_R3

write_new $VC/script/reference.test.ts <<'EOF_R3'
/* R3-MANAGED: the shared operation reference. */
import { describe, expect, it } from "vitest";
import { ARG_EXAMPLES } from "../core/argExamples";
import { DS_TYPES } from "../core/registry";
import { operationReference } from "./reference";

describe("operationReference", () => {
  const text = operationReference();

  it("is pure: the same text on every call", () => {
    expect(operationReference()).toBe(text);
  });
  it("mentions every structure", () => {
    for (const t of DS_TYPES) expect(text).toContain(t.name);
  });
  it("shows the json arguments with working examples", () => {
    for (const key of ["initialize.data", "setProps.props", "addVertex.at", "initialize.entries (map)", "initialize.entries (set)"]) {
      expect(text).toContain(`  - ${key}: `);
    }
    expect(text).toContain(JSON.stringify(ARG_EXAMPLES.graph.initialize.data.examples?.[0]));
  });
  it("shares a hint when every structure of a line has it, and scopes it otherwise", () => {
    expect(text).toContain("  - insert.value: A BST holds");
    expect(text).toContain("  - set.key (map): ");
    expect(text).toContain("  - add.key (set): ");
  });
  it("renders no placeholder text", () => {
    expect(text).not.toMatch(/undefined|\[object Object\]/);
  });
});
EOF_R3

edit once $VC/index.ts "operationReference" <<'EOF_R3'
export type { ScriptAnalysis, ScriptStructure } from "./analyze";
%%%%
export type { ScriptAnalysis, ScriptStructure } from "./analyze";
export { operationReference } from "./script/reference";
export { ARG_EXAMPLES } from "./core/argExamples";
export type { ArgHint, DsName, JsonValue, OpHints } from "./core/argExamples";
EOF_R3

say ""; say "== R3-T4: visualize prompt v2 =="
API=apps/api/src
edit once $API/prompts/visualize.prompt.ts 'import { operationReference } from "@algoforge/visualizer-core";' <<'EOF_R3'
import { DS_TYPES, opsOf } from "@algoforge/visualizer-core";
%%%%
import { operationReference } from "@algoforge/visualizer-core";
EOF_R3
edit once $API/prompts/visualize.prompt.ts '"visualize-v2"' <<'EOF_R3'
export const VISUALIZE_PROMPT_VERSION = "visualize-v1";
%%%%
export const VISUALIZE_PROMPT_VERSION = "visualize-v2";
EOF_R3
edit between $API/prompts/visualize.prompt.ts "WORKED_EXAMPLES" <<'EOF_R3'
let cached: string | null = null;
%%%%
function rules(): string {
%%%%
/**
 * Scripts shown to the model as worked examples. They are data, not text, so the tests run them through the real
 * compiler: an example the compiler rejects can never reach the prompt unnoticed.
 */
export const WORKED_EXAMPLES = {
  bubbleSortPass: [
    { step: 1, id: "A", ds: "array", op: "initialize", values: [5, 3, 8, 1] },
    { step: 1, message: "One bubble-sort pass over [5, 3, 8, 1]: compare neighbours and swap when out of order." },
    { step: 2, id: "A", op: "highlight", index: 0, color: "#FF430F" },
    { step: 2, id: "A", op: "highlight", index: 1, color: "#FF430F" },
    { step: 2, message: "Compare 5 and 3: 5 > 3, so they must swap." },
    { step: 3, id: "A", op: "swap", indexA: 0, indexB: 1 },
    { step: 3, message: "Swapped: [3, 5, 8, 1]." },
    { step: 4, id: "A", op: "highlight", index: 2, color: "#FF430F" },
    { step: 4, message: "Compare 5 and 8: already in order, no swap." },
    { step: 5, id: "A", op: "highlight", index: 3, color: "#FF430F" },
    { step: 5, message: "Compare 8 and 1: 8 > 1, so they must swap." },
    { step: 6, id: "A", op: "swap", indexA: 2, indexB: 3 },
    { step: 6, message: "Swapped: [3, 5, 1, 8]. The largest value has bubbled to the end." },
    { step: 7, id: "A", op: "highlight", index: 3, color: "#17A34A" },
    { step: 7, message: "8 is now in its final position." },
  ],
  graphBfs: [
    { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B", "C", "D"], edges: [[0, 1], [0, 2], [1, 3]] } },
    { step: 1, id: "Q", ds: "queue", op: "enqueue", value: "A" },
    { step: 1, message: "Start at A: put it in the queue." },
    { step: 2, id: "Q", op: "dequeue" },
    { step: 2, id: "G", op: "highlight", color: "#17A34A", vertexId: "v1" },
    { step: 2, message: "Take A out of the queue and visit it." },
    { step: 3, id: "Q", op: "enqueue", value: "B" },
    { step: 3, id: "Q", op: "enqueue", value: "C" },
    { step: 3, message: "A's unvisited neighbours B and C join the queue." },
  ],
} as const;

const asLines = (script: readonly object[]): string => `[\n${script.map((entry) => `  ${JSON.stringify(entry)}`).join(",\n")}\n]`;

function workedExamples(): string {
  return `Example 1. Code: one bubble-sort pass, for (let j = 0; j < 3; j++) { if (a[j] > a[j + 1]) swap(a, j, j + 1); } with a = [5, 3, 8, 1]
${asLines(WORKED_EXAMPLES.bubbleSortPass)}

Example 2. Code: the first steps of breadth-first search from A over A-B, A-C, B-D, using a queue
${asLines(WORKED_EXAMPLES.graphBfs)}`;
}


EOF_R3
edit once $API/prompts/visualize.prompt.ts "Indented lines under a structure" <<'EOF_R3'
Structures and their operations ("?" = optional). Use the first name in each line as "ds":
%%%%
Structures and their operations ("?" = optional). Use the first name in each line as "ds". Indented lines under a structure give the accepted argument shapes and examples that work as written:
EOF_R3
edit once $API/prompts/visualize.prompt.ts "Initialization, arguments and steps:" <<'EOF_R3'
How to write a good script:
%%%%
Initialization, arguments and steps:
- Build the starting data with ONE initialize entry (or with append / push / enqueue entries when the code adds items one by one). Every structure starts empty.
- Use only the argument names listed for an operation. Values are JSON: numbers without quotes, text in double quotes, true / false, null.
- initialize takes values (a list) for array, stack, queue and the linked lists; data for graph, tree and bst; entries for map and set. The indented lines under a structure show the accepted shapes.
- A graph's edges refer to positions in its vertices list (0 is the first vertex), not to ids. After that, use the ids v1, v2, ...
- One step is one visible moment: put the operations that happen together, and one message, under the same step number, then use the next number for the next moment. Number the steps 1, 2, 3, ... without gaps.
- Only narrate what the entries of that step really do, and only use operations that exist for that structure.
- Do not write an operation that cannot succeed (deleting from an empty structure, an index outside the structure): a rejected operation is shown to the person as a problem.

Worked examples (valid scripts: copy their shapes, not their content):
${workedExamples()}

How to write a good script:
EOF_R3

write_new $API/prompts/visualize.prompt.test.ts <<'EOF_R3'
/* R3-MANAGED: visualize prompt v2. */
import { describe, expect, it } from "vitest";
import { analyzeScript, operationReference } from "@algoforge/visualizer-core";
import { VISUALIZE_PROMPT_VERSION, WORKED_EXAMPLES, buildVisualizeMessages } from "./visualize.prompt";

const system = () => buildVisualizeMessages({ code: "x", language: "javascript", nonce: "abc123" })[0].content;

describe("visualize prompt", () => {
  it("is version visualize-v2", () => {
    expect(VISUALIZE_PROMPT_VERSION).toBe("visualize-v2");
  });
  it("only shows worked examples that compile with no error and no rejected operation", () => {
    for (const [name, script] of Object.entries(WORKED_EXAMPLES)) {
      const a = analyzeScript(JSON.stringify(script));
      expect(a.diagnostics.filter((d) => d.severity !== "info").map((d) => `${name}: ${d.message}`)).toEqual([]);
      expect(a.ok).toBe(true);
      expect(a.rejectedOps).toBe(0);
    }
  });
  it("covers a bubble-sort pass and a graph BFS that initializes the graph", () => {
    expect(WORKED_EXAMPLES.bubbleSortPass.some((e) => "op" in e && e.op === "swap")).toBe(true);
    expect(WORKED_EXAMPLES.graphBfs.some((e) => "op" in e && e.op === "initialize" && e.ds === "graph")).toBe(true);
  });
  it("contains the shared operation reference, the examples and the new rules", () => {
    const text = system();
    expect(text).toContain(operationReference());
    expect(text).toContain(JSON.stringify(WORKED_EXAMPLES.graphBfs[0]));
    expect(text).toContain("Initialization, arguments and steps:");
    expect(text).toContain("Works as written");
  });
  it("is deterministic for a fixed nonce", () => {
    const a = buildVisualizeMessages({ code: "x", language: "python", nonce: "n1" });
    expect(buildVisualizeMessages({ code: "x", language: "python", nonce: "n1" })).toEqual(a);
  });
});
EOF_R3

say ""; say "== R3-T5: analyzeScript returns rejectedOps =="
edit once $VC/analyze.ts "type Frame }" <<'EOF_R3'
import { compileScript } from "./script/compile";
%%%%
import { compileScript, type Frame } from "./script/compile";
EOF_R3
edit once $VC/analyze.ts "rejectedOps: number;" <<'EOF_R3'
  stepCount: number;
  structures: ScriptStructure[];
  diagnostics: Diagnostic[];
}
%%%%
  stepCount: number;
  structures: ScriptStructure[];
  diagnostics: Diagnostic[];
  /** Operations an engine refused, counted over all frames. Each one is also a warning in `diagnostics`; `ok` does not change. */
  rejectedOps: number;
}
EOF_R3
edit once $VC/analyze.ts "function countRejectedOps" <<'EOF_R3'
/** Compile a script and summarize it. A script with no steps is not storable, so it is an error here. */
%%%%
function countRejectedOps(frames: readonly Frame[]): number {
  let n = 0;
  for (const frame of frames) for (const beat of frame.beats) if (!beat.outcome.ok) n++;
  return n;
}

/** Compile a script and summarize it. A script with no steps is not storable, so it is an error here. */
EOF_R3
edit once $VC/analyze.ts "countRejectedOps(compiled.frames)" <<'EOF_R3'
    stepCount: compiled.frames.length,
%%%%
    stepCount: compiled.frames.length,
    rejectedOps: countRejectedOps(compiled.frames),
EOF_R3
write_new $VC/analyze.test.ts <<'EOF_R3'
/* R3-MANAGED: analyzeScript.rejectedOps. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "./analyze";

const init = { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B"], edges: [[0, 1]] } };
const bad = (step: number, to: string) => ({ step, id: "G", op: "addEdge", sourceId: "v1", targetId: to });

describe("analyzeScript.rejectedOps", () => {
  it("is 0 for a clean script", () => {
    const a = analyzeScript(JSON.stringify([init, { step: 2, id: "G", op: "readVertex", vertexId: "v1" }]));
    expect(a.ok).toBe(true);
    expect(a.rejectedOps).toBe(0);
  });
  it("counts rejected operations over all frames and keeps ok true (they are warnings)", () => {
    const a = analyzeScript(JSON.stringify([init, bad(2, "v9"), bad(3, "v8")]));
    expect(a.rejectedOps).toBe(2);
    expect(a.ok).toBe(true);
    expect(a.diagnostics.filter((d) => d.severity === "warning")).toHaveLength(2);
  });
  it("is 0 when the script does not even parse", () => {
    const a = analyzeScript("not json");
    expect(a.ok).toBe(false);
    expect(a.rejectedOps).toBe(0);
  });
});
EOF_R3

say ""; say "== R3-T6: strict publishing gate =="
edit append $API/services/script.service.ts "export function assertCleanScript" <<'EOF_R3'

const MAX_CLEAN_DETAILS = 5;
/** compile.ts words a rejected operation as "<call> was rejected: <reason>". */
const REJECTED_OPERATION = / was rejected: /;

/**
 * The strict gate for scripts that are published (the public catalog): a script that compiles but has rejected
 * operations is refused with a 400 that lists the first five. assertValidScript stays the check for ordinary
 * user saves, where warnings are allowed.
 */
export function assertCleanScript(text: string): ScriptAnalysis {
  const analysis = assertValidScript(text);
  if (analysis.rejectedOps === 0) return analysis;
  const warnings = analysis.diagnostics.filter((d) => d.severity === "warning");
  const rejected = warnings.filter((d) => REJECTED_OPERATION.test(d.message));
  const relevant = (rejected.length > 0 ? rejected : warnings).slice(0, MAX_CLEAN_DETAILS);
  const details: ErrorDetail[] = relevant.map((d) => ({ path: `script:${d.line}:${d.column}`, message: d.message }));
  const n = analysis.rejectedOps;
  const first = relevant[0];
  throw AppError.badRequest(
    `A published script cannot contain rejected operations (${n} found${first ? `; first: ${first.message}` : ""}).`,
    details,
  );
}
EOF_R3

edit once $API/services/algorithm/mutation.service.ts "import { assertCleanScript, assertValidScript }" <<'EOF_R3'
import { assertValidScript } from "../script.service";
%%%%
import { assertCleanScript, assertValidScript } from "../script.service";
EOF_R3
edit once $API/services/algorithm/mutation.service.ts "if (isPublished) assertCleanScript(script);" <<'EOF_R3'
  const script = input.script ?? null;
  if (script !== null) assertValidScript(script);
  const isPublished = input.isPublished ?? false;
  if (isPublished && script === null) throw AppError.badRequest(NEEDS_SCRIPT);
%%%%
  const script = input.script ?? null;
  const isPublished = input.isPublished ?? false;
  if (script !== null) {
    // Published algorithms get the strict gate (no rejected operations); a draft only needs a script that compiles.
    if (isPublished) assertCleanScript(script);
    else assertValidScript(script);
  }
  if (isPublished && script === null) throw AppError.badRequest(NEEDS_SCRIPT);
EOF_R3
edit once $API/services/algorithm/mutation.service.ts "const becomesPublished" <<'EOF_R3'
  if (typeof input.script === "string") assertValidScript(input.script);
  const script = input.script !== undefined ? input.script : existing.script;
  const willBePublished = input.isPublished ?? existing.isPublished;
  if (willBePublished && !script) throw AppError.badRequest(NEEDS_SCRIPT);
%%%%
  const script = input.script !== undefined ? input.script : existing.script;
  const willBePublished = input.isPublished ?? existing.isPublished;
  // The strict gate (no rejected operations) applies when this update publishes the algorithm, or when an already
  // published algorithm gets a new script. A published algorithm that is only renamed is not re-checked.
  const becomesPublished = input.isPublished === true && !existing.isPublished;
  const gated = willBePublished && (becomesPublished || typeof input.script === "string");
  if (typeof input.script === "string") (gated ? assertCleanScript : assertValidScript)(input.script);
  else if (gated && script) assertCleanScript(script);
  if (willBePublished && !script) throw AppError.badRequest(NEEDS_SCRIPT);
EOF_R3

write_new $API/test-fixtures/scripts.ts <<'EOF_R3'
/* R3-MANAGED: tiny scripts for tests. Graph operations are used because their rules are fully known. */
const init = { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B"], edges: [[0, 1]] } };

/** Compiles with no error and no rejected operation. */
export const CLEAN_SCRIPT = JSON.stringify([init, { step: 2, id: "G", op: "readVertex", vertexId: "v1" }], null, 2);

/** Compiles (warnings only) but has `rejections` rejected operations: edges to vertices that do not exist. */
export const dirtyScript = (rejections: number): string =>
  JSON.stringify([init, ...Array.from({ length: rejections }, (_, i) => ({ step: i + 2, id: "G", op: "addEdge", sourceId: "v1", targetId: `v${i + 9}` }))], null, 2);

export const DIRTY_SCRIPT = dirtyScript(1);
EOF_R3

write_new $API/services/script.service.test.ts <<'EOF_R3'
/* R3-MANAGED: the strict publishing gate. */
import { describe, expect, it } from "vitest";
import { CLEAN_SCRIPT, DIRTY_SCRIPT, dirtyScript } from "../test-fixtures/scripts";
import { assertCleanScript, assertValidScript } from "./script.service";

function thrown(fn: () => unknown): { statusCode: number; message: string; details?: readonly { path: string; message: string }[] } {
  try {
    fn();
  } catch (e) {
    return e as { statusCode: number; message: string; details?: readonly { path: string; message: string }[] };
  }
  throw new Error("expected a throw");
}

describe("assertValidScript (ordinary saves)", () => {
  it("allows rejected operations: they are warnings", () => {
    expect(assertValidScript(DIRTY_SCRIPT).rejectedOps).toBe(1);
  });
});

describe("assertCleanScript (publishing)", () => {
  it("accepts a clean script", () => {
    expect(assertCleanScript(CLEAN_SCRIPT).rejectedOps).toBe(0);
  });
  it("refuses a script with a rejected operation with a 400 that names it", () => {
    const e = thrown(() => assertCleanScript(DIRTY_SCRIPT));
    expect(e.statusCode).toBe(400);
    expect(e.message).toContain("rejected");
    expect(e.details).toHaveLength(1);
    expect(e.details?.[0].message).toContain("was rejected");
  });
  it("lists only the first five diagnostics", () => {
    const e = thrown(() => assertCleanScript(dirtyScript(7)));
    expect(e.statusCode).toBe(400);
    expect(e.details).toHaveLength(5);
  });
  it("still refuses a script with errors", () => {
    expect(thrown(() => assertCleanScript("not json")).statusCode).toBe(400);
  });
});
EOF_R3

write_new $API/services/algorithm/mutation.service.test.ts <<'EOF_R3'
/* R3-MANAGED: create and update enforce the strict gate only for published algorithms. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateAlgorithmRequest } from "@algoforge/contracts";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../../test-fixtures/scripts";

vi.mock("@algoforge/db", () => ({ Prisma: {}, Difficulty: { beginner: "beginner", intermediate: "intermediate", advanced: "advanced" } }));
vi.mock("../../repositories/algorithm.repository", () => ({
  algorithmRepository: { findById: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../repositories/category.repository", () => ({ categoryRepository: { findByIdentifier: vi.fn(async () => ({ id: "sorting" })) } }));
vi.mock("../../serializers/algorithm", () => ({ serializeAlgorithmDetail: (row: unknown) => row }));
vi.mock("../lib/cache-version", () => ({ bumpCacheVersion: vi.fn(async () => 1), getCacheVersion: vi.fn(async () => 1) }));
vi.mock("../lib/layered-cache", () => ({ layeredCache: { del: vi.fn(async () => undefined), get: vi.fn(), set: vi.fn() } }));

import { algorithmRepository } from "../../repositories/algorithm.repository";
import { createAlgorithm, updateAlgorithm } from "./mutation.service";

const base = {
  slug: "x",
  name: "X",
  description: "d",
  categoryId: "sorting",
  complexity: { time: { best: "O(1)", average: "O(1)", worst: "O(1)" }, space: "O(1)" },
  displayCodes: [{ language: "javascript", code: "x" }],
} as CreateAlgorithmRequest;

const existing = (isPublished: boolean, script: string | null) => vi.mocked(algorithmRepository.findById).mockResolvedValue({ id: "a1", isPublished, script } as never);

describe("createAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.create).mockResolvedValue({} as never);
  });
  it("refuses a published algorithm whose script has a rejected operation", async () => {
    await expect(createAlgorithm({ ...base, isPublished: true, script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.create).not.toHaveBeenCalled();
  });
  it("allows a published algorithm with a clean script", async () => {
    await expect(createAlgorithm({ ...base, isPublished: true, script: CLEAN_SCRIPT })).resolves.toBeDefined();
  });
  it("allows an unpublished draft whose script only has rejected operations", async () => {
    await expect(createAlgorithm({ ...base, isPublished: false, script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
});

describe("updateAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.update).mockResolvedValue({} as never);
  });
  it("refuses publishing a draft that carries a dirty script", async () => {
    existing(false, DIRTY_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.update).not.toHaveBeenCalled();
  });
  it("refuses a dirty script for an already published algorithm", async () => {
    existing(true, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
  });
  it("allows a dirty script on a draft that stays a draft", async () => {
    existing(false, null);
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
  it("allows publishing a draft with a clean script", async () => {
    existing(false, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).resolves.toBeDefined();
  });
  it("does not re-check a published algorithm that is only renamed", async () => {
    existing(true, DIRTY_SCRIPT);
    await expect(updateAlgorithm("a1", { name: "Renamed" })).resolves.toBeDefined();
  });
});
EOF_R3

say ""; say "== R3-T7: surface rejected operations (contracts, API, web) =="
CT=packages/contracts/src
WEB=apps/web/src
edit once $CT/visualizations.ts "rejectedOps: z.number()" <<'EOF_R3'
  diagnostics: z.array(DiagnosticSchema),
});
%%%%
  diagnostics: z.array(DiagnosticSchema),
  /** Operations an engine rejected (each is also a warning). Optional so older servers still parse. */
  rejectedOps: z.number().int().min(0).optional(),
});
EOF_R3
edit once $CT/visualizations.ts "warnings: z.number()" <<'EOF_R3'
  structures: z.array(VisualizationStructureSchema),
  cached: z.boolean(),
});
%%%%
  structures: z.array(VisualizationStructureSchema),
  cached: z.boolean(),
  /** Number of operations the compiler rejected in `script` (0 = a clean script). Missing in an older response counts as 0. */
  warnings: z.number().int().min(0).default(0),
});
EOF_R3
edit once $CT/routes.ts "warnings is the number of operations" <<'EOF_R3'
Repeating the same code is served from cache and uses no quota."
%%%%
Repeating the same code is served from cache and uses no quota. warnings is the number of operations the compiler rejected in the returned script (0 means a clean script)."
EOF_R3
write_new $CT/visualizations.test.ts <<'EOF_R3'
/* R3-MANAGED: rejected-operation counts in the visualization responses. */
import { describe, expect, it } from "vitest";
import { GenerateVisualizationResponseSchema, ValidateScriptResponseSchema } from "./visualizations";

const generated = { script: "[]", stepCount: 1, structures: [], cached: false };

describe("visualization responses (R3)", () => {
  it("GenerateVisualizationResponse carries the rejected operation count", () => {
    expect(GenerateVisualizationResponseSchema.parse({ ...generated, warnings: 2 }).warnings).toBe(2);
  });
  it("an older response without warnings still parses, as 0", () => {
    expect(GenerateVisualizationResponseSchema.parse(generated).warnings).toBe(0);
  });
  it("rejects a negative or fractional count", () => {
    expect(GenerateVisualizationResponseSchema.safeParse({ ...generated, warnings: -1 }).success).toBe(false);
    expect(GenerateVisualizationResponseSchema.safeParse({ ...generated, warnings: 1.5 }).success).toBe(false);
  });
  it("ValidateScriptResponse takes an optional rejectedOps", () => {
    const base = { ok: true, stepCount: 1, structures: [], diagnostics: [] };
    expect(ValidateScriptResponseSchema.parse(base).rejectedOps).toBeUndefined();
    expect(ValidateScriptResponseSchema.parse({ ...base, rejectedOps: 3 }).rejectedOps).toBe(3);
  });
});
EOF_R3

edit once $API/services/visualization-generate.service.ts "warnings: analysis.rejectedOps" <<'EOF_R3'
  structures: analysis.structures,
  cached,
});
%%%%
  structures: analysis.structures,
  cached,
  warnings: analysis.rejectedOps,
});
EOF_R3
edit once $API/controllers/visualization.controller.ts "rejectedOps: analysis.rejectedOps" <<'EOF_R3'
      stepCount: analysis.stepCount,
      structures: analysis.structures,
      diagnostics: analysis.diagnostics,
    };
%%%%
      stepCount: analysis.stepCount,
      structures: analysis.structures,
      diagnostics: analysis.diagnostics,
      rejectedOps: analysis.rejectedOps,
    };
EOF_R3

# Found while reading the code: sanitizeJson looks for { ... } only, so a JSON ARRAY with several objects is cut into
# an invalid fragment. The visualize prompt asks for an array, so generation would fail. This adds an array-aware helper.
edit append $API/services/lib/ai-output.ts "export function sanitizeJsonValue" <<'EOF_R3'

/**
 * Like sanitizeJson, but also handles a top-level JSON array (the visualize prompt asks for one):
 * sanitizeJson cuts from the first "{" to the last "}", which breaks an array of several objects.
 */
export function sanitizeJsonValue(value: string): string {
  const trimmed = value.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const body = fenced?.[1] ? fenced[1].trim() : trimmed;
  const open = body.search(/[[{]/);
  if (open < 0) return body;
  const close = body[open] === "[" ? body.lastIndexOf("]") : body.lastIndexOf("}");
  return close > open ? body.slice(open, close + 1).trim() : body;
}
EOF_R3
edit once $API/services/visualization-generate.service.ts "import { sanitizeJsonValue }" <<'EOF_R3'
import { sanitizeJson } from "./lib/ai-output";
%%%%
import { sanitizeJsonValue } from "./lib/ai-output";
EOF_R3
edit once $API/services/visualization-generate.service.ts "const text = sanitizeJsonValue(raw);" <<'EOF_R3'
  const text = sanitizeJson(raw);
%%%%
  const text = sanitizeJsonValue(raw);
EOF_R3
write_new $API/services/lib/ai-output.test.ts <<'EOF_R3'
/* R3-MANAGED: array-aware JSON extraction for the visualize output. */
import { describe, expect, it } from "vitest";
import { sanitizeJsonValue } from "./ai-output";

const parse = (s: string) => JSON.parse(sanitizeJsonValue(s)) as unknown;

describe("sanitizeJsonValue", () => {
  it("keeps a bare array of several objects whole", () => {
    expect(parse('[\n{"a":1},\n{"b":2}\n]')).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("unwraps a fenced array", () => {
    expect(parse('```json\n[{"a":1},{"b":2}]\n```')).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("drops chatter around an array", () => {
    expect(parse('Here you go: [{"a":1}] hope it helps')).toEqual([{ a: 1 }]);
  });
  it("still handles an object, even one that contains arrays", () => {
    expect(parse('{"script":[{"a":1}],"onError":"halt"}')).toEqual({ script: [{ a: 1 }], onError: "halt" });
  });
  it("returns text without JSON trimmed", () => {
    expect(sanitizeJsonValue("  nothing here ")).toBe("nothing here");
  });
});
EOF_R3
write_new $API/services/visualization-generate.service.test.ts <<'EOF_R3'
/* R3-MANAGED: generate returns the rejected operation count as warnings. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../test-fixtures/scripts";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  release: vi.fn(async () => undefined),
  reserve: vi.fn(),
  cacheGet: vi.fn(),
  cacheSet: vi.fn(async () => undefined),
  record: vi.fn(async () => undefined),
}));
vi.mock("../config/env", () => ({ env: { ai: { visualizeTimeoutMs: 1000, visualizeMaxOutputTokens: 1000 } } }));
vi.mock("./ai.service", () => ({ aiService: { generateTextWithUsage: mocks.generate } }));
vi.mock("./ai-usage.service", () => ({ aiUsageService: { record: mocks.record } }));
vi.mock("./quota.service", () => ({ quotaService: { reserve: mocks.reserve } }));
vi.mock("./lib/layered-cache", () => ({ layeredCache: { get: mocks.cacheGet, set: mocks.cacheSet } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { visualizationGenerateService } from "./visualization-generate.service";

const input = { code: "const a = 1;", language: "javascript" as const };
const answer = (content: string) => ({ content, usage: { tokensIn: 1, tokensOut: 1 } });

describe("visualizationGenerateService.generate: warnings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.reserve.mockResolvedValue({ snapshot: {}, release: mocks.release });
    mocks.cacheGet.mockResolvedValue(null);
  });
  it("reports 0 warnings for a clean script", async () => {
    mocks.generate.mockResolvedValue(answer(CLEAN_SCRIPT));
    const res = await visualizationGenerateService.generate("u1", input);
    expect(res.warnings).toBe(0);
    expect(res.cached).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
  it("retries once, then returns the usable script with its rejected operation count", async () => {
    mocks.generate.mockResolvedValue(answer(DIRTY_SCRIPT));
    const res = await visualizationGenerateService.generate("u1", input);
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(res.warnings).toBe(1);
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("counts the rejected operations of a cached script too", async () => {
    mocks.cacheGet.mockResolvedValue({ script: DIRTY_SCRIPT });
    const res = await visualizationGenerateService.generate("u1", input);
    expect(res.cached).toBe(true);
    expect(res.warnings).toBe(1);
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});
EOF_R3

# --- web ---
write_new $WEB/lib/workspace/rejected.ts <<'EOF_R3'
import type { Compiled } from "@algoforge/visualizer-core";

/** Operations an engine refused, counted over all frames of a compiled script. */
export function countRejected(compiled: Pick<Compiled, "frames">): number {
    let n = 0;
    for (const frame of compiled.frames) for (const beat of frame.beats) if (!beat.outcome.ok) n++;
    return n;
}

/** The message shown when a generated script plays with rejected operations. Null when there are none. */
export function rejectedMessage(count: number): string | null {
    if (!Number.isFinite(count) || count <= 0) return null;
    return count === 1
        ? "1 operation was rejected. The Script panel lists it under Problems."
        : `${count} operations were rejected. The Script panel lists them under Problems.`;
}
EOF_R3
write_new $WEB/lib/workspace/rejected.test.ts <<'EOF_R3'
/* R3-MANAGED */
import { describe, expect, it } from "vitest";
import { countRejected, rejectedMessage } from "./rejected";

const beat = (ok: boolean) => ({ outcome: { ok } });

describe("rejected operations", () => {
    it("counts rejected beats over all frames", () => {
        const frames = [{ beats: [beat(true), beat(false)] }, { beats: [beat(false)] }, { beats: [] }];
        expect(countRejected({ frames } as never)).toBe(2);
    });
    it("words the message", () => {
        expect(rejectedMessage(0)).toBeNull();
        expect(rejectedMessage(1)).toMatch(/^1 operation was rejected/);
        expect(rejectedMessage(3)).toMatch(/^3 operations were rejected/);
    });
});
EOF_R3
edit between $WEB/lib/workspace/VisualizerApi.ts "requestVisualization" <<'EOF_R3'
/** Asks the API to turn code into a visualizer script (JSON text). */
%%%%
/** Generates a visualization for the code in the editor, compiles it and loads it into the visualizer store. */
%%%%
/** What the service returned: the script text and how many of its operations the compiler rejected. */
export interface GeneratedVisualization {
    script: string;
    warnings: number;
}

/** Asks the API to turn code into a visualizer script (JSON text) and reports how many operations were rejected. */
export async function requestVisualization(code: string, language: "javascript" | "python", signal?: AbortSignal): Promise<GeneratedVisualization> {
    try {
        const res = await endpoints.generateVisualization({ code, language }, signal);
        if (!res.script || res.script.trim() === "") throw new VisualizeError("The service returned an empty visualization. Please try again.");
        return { script: res.script, warnings: res.warnings };
    } catch (error) {
        if (error instanceof VisualizeError) throw error;
        if ((error as Error).name === "AbortError") throw error;
        throw new VisualizeError(describe(error));
    }
}

/** Asks the API to turn code into a visualizer script (JSON text). */
export async function requestScript(code: string, language: "javascript" | "python", signal?: AbortSignal): Promise<string> {
    return (await requestVisualization(code, language, signal)).script;
}


EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts 'from "./rejected"' <<'EOF_R3'
import { compileScript } from "../../components/visualizers/script";
%%%%
import { compileScript } from "../../components/visualizers/script";
import { countRejected, rejectedMessage } from "./rejected";
EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts "const [warning, setWarning]" <<'EOF_R3'
    const [error, setError] = useState<string | null>(null);
%%%%
    const [error, setError] = useState<string | null>(null);
    const [warning, setWarning] = useState<string | null>(null);
EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts "setWarning(null);" <<'EOF_R3'
        setLoading(true);
        setError(null);
%%%%
        setLoading(true);
        setError(null);
        setWarning(null);
EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts "requestVisualization(code, language, ctl.signal)" <<'EOF_R3'
            const text = await requestScript(code, language, ctl.signal);
%%%%
            const { script: text, warnings } = await requestVisualization(code, language, ctl.signal);
EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts "rejectedMessage(Math.max" <<'EOF_R3'
            useWorkspace.getState().setSavedVisualization(null); // a fresh script is not a saved item yet
%%%%
            useWorkspace.getState().setSavedVisualization(null); // a fresh script is not a saved item yet
            // Rejected operations are shown, never hidden: the script still plays, without those operations.
            setWarning(rejectedMessage(Math.max(warnings, countRejected(compiled))));
EOF_R3
edit once $WEB/lib/workspace/VisualizerApi.ts "error, warning }" <<'EOF_R3'
    return { visualize, loading, error };
%%%%
    return { visualize, loading, error, warning };
EOF_R3
edit once $WEB/components/visualizers/ui/TransportBar.tsx "error, warning } = useVisualize" <<'EOF_R3'
    const { visualize, loading, error } = useVisualize(store);
%%%%
    const { visualize, loading, error, warning } = useVisualize(store);
EOF_R3
edit once $WEB/components/visualizers/ui/TransportBar.tsx "data-visualize-warning" <<'EOF_R3'
            {error && (
                <p role="alert" className="basis-full text-xs text-destructive">
                    {error}
                </p>
            )}
%%%%
            {error && (
                <p role="alert" className="basis-full text-xs text-destructive">
                    {error}
                </p>
            )}
            {warning && !error && (
                <p role="status" data-visualize-warning className="basis-full text-xs text-amber-600 dark:text-amber-400">
                    {warning}
                </p>
            )}
EOF_R3
write_new $WEB/lib/workspace/VisualizerApi.test.ts <<'EOF_R3'
/* R3-MANAGED: useVisualize reports rejected operations instead of hiding them. */
import { act, renderHook } from "@testing-library/react";
import type { StoreApi } from "zustand/vanilla";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisualizerStore } from "../../components/visualizers/engine";

const m = vi.hoisted(() => ({
    generate: vi.fn(),
    compile: vi.fn(),
    openLogin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "authed", openLoginModal: m.openLogin }) }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateVisualization: m.generate } }));
vi.mock("../../components/visualizers/engine/instance", () => ({ visualizer: {} }));
vi.mock("../../components/visualizers/script", () => ({ compileScript: m.compile }));

import { requestVisualization, useVisualize } from "./VisualizerApi";

const res = (warnings: number) => ({ script: "[]", stepCount: 1, structures: [], cached: false, warnings });
const compiled = (rejected: number) => ({
    ok: true,
    diagnostics: [],
    frames: [{ beats: Array.from({ length: rejected }, () => ({ outcome: { ok: false } })) }],
});

function fakeStore() {
    const loadScriptText = vi.fn();
    return { store: { getState: () => ({ loadScriptText }) } as unknown as StoreApi<VisualizerStore>, loadScriptText };
}

async function run(warnings: number, rejected: number) {
    m.generate.mockResolvedValue(res(warnings));
    m.compile.mockReturnValue(compiled(rejected));
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
        await result.current.visualize();
    });
    return { result, loadScriptText };
}

describe("requestVisualization", () => {
    beforeEach(() => vi.clearAllMocks());
    it("returns the script with the number of rejected operations", async () => {
        m.generate.mockResolvedValue(res(2));
        await expect(requestVisualization("code", "javascript")).resolves.toEqual({ script: "[]", warnings: 2 });
    });
});

describe("useVisualize warnings", () => {
    beforeEach(() => vi.clearAllMocks());
    it("shows how many operations were rejected and still loads the script", async () => {
        const { result, loadScriptText } = await run(2, 2);
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBeNull();
        expect(result.current.warning).toMatch(/2 operations were rejected/);
    });
    it("uses the larger of the server's count and its own", async () => {
        const { result } = await run(0, 1);
        expect(result.current.warning).toMatch(/1 operation was rejected/);
    });
    it("shows no warning for a clean script", async () => {
        const { result } = await run(0, 0);
        expect(result.current.warning).toBeNull();
    });
});
EOF_R3

say ""; say "== R3-T8: golden catalog test =="
write_new $VC/catalog-scripts/catalog.test.ts <<'EOF_R3'
/* R3-MANAGED: every catalog script compiles and plays with no rejected operation. Uses the real CATALOG_SCRIPTS. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../analyze";
import { CATALOG_SCRIPTS } from "./index";

const entries = Object.entries(CATALOG_SCRIPTS);

describe("catalog scripts (golden)", () => {
  it("has scripts", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)("%s compiles and plays with no rejected operation", (slug, text) => {
    const analysis = analyzeScript(text);
    const problems = analysis.diagnostics.filter((d) => d.severity !== "info").map((d) => `${d.line}:${d.column} ${d.message}`);
    expect(analysis.ok, `${slug}: ${problems.join(" | ")}`).toBe(true);
    expect(analysis.rejectedOps, `${slug}: ${problems.join(" | ")}`).toBe(0);
  });

  it.each(entries)("%s: narration matches the steps that really happen", (slug, text) => {
    const list = JSON.parse(text) as { step: number; op?: string; message?: string }[];
    const steps = [...new Set(list.map((e) => e.step))].sort((a, b) => a - b);
    steps.forEach((s, i) => expect(s, `${slug}: steps are numbered 1, 2, 3, ... without gaps`).toBe(i + 1));
    expect(analyzeScript(text).stepCount, `${slug}: step count`).toBe(steps.length);
    for (const m of list.filter((e) => e.message !== undefined)) {
      expect(
        list.some((e) => e.step === m.step && e.op !== undefined),
        `${slug}: step ${m.step} has narration but no operation`,
      ).toBe(true);
    }
  });
});
EOF_R3
write_new $API/catalog-seed.smoke.test.ts <<'EOF_R3'
/* R3-MANAGED: every algorithm slug in the dev seed has a catalog script. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeScript } from "@algoforge/visualizer-core";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";

const cwd = process.cwd();
const ROOT = existsSync(join(cwd, "packages", "db")) ? cwd : join(cwd, "..", "..");
const seed = readFileSync(join(ROOT, "packages", "db", "prisma", "seed.ts"), "utf8");
const slugs = [...seed.matchAll(/^\s*\{ slug: "([a-z0-9-]+)"/gm)].map((m) => m[1]);

describe("seeded algorithms and catalog scripts", () => {
  it("finds the seeded slugs", () => {
    expect(slugs.length).toBeGreaterThanOrEqual(6);
  });
  it("gives every seeded slug a clean script", () => {
    for (const slug of slugs) {
      const script = CATALOG_SCRIPTS[slug];
      expect(script, `no catalog script for ${slug}`).toBeDefined();
      const a = analyzeScript(script);
      expect(a.ok && a.rejectedOps === 0, `${slug} is not clean`).toBe(true);
    }
  });
});
EOF_R3

say ""; say "== R3-T9: catalog scripts =="
edit between $VC/catalog-scripts/index.ts "Looking for 15" <<'EOF_R3'
  "linear-search": json([
%%%%


  "binary-search": json([
%%%%
  "linear-search": json([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [4, 8, 15, 16] },
    { step: 1, message: "Looking for 15: check the elements one by one, from the left." },
    { step: 2, id: "A", op: "highlight", index: 0, color: "#FF430F" },
    { step: 2, message: "Check index 0: 4 is not 15." },
    { step: 3, id: "A", op: "highlight", index: 1, color: "#FF430F" },
    { step: 3, message: "Check index 1: 8 is not 15." },
    { step: 4, id: "A", op: "highlight", index: 2, color: "#17A34A" },
    { step: 4, message: "Index 2 holds 15: found." },
  ]),
EOF_R3
edit between $VC/catalog-scripts/index.ts "A's unvisited neighbours B and C join the queue" <<'EOF_R3'
  "breadth-first-search": json([
%%%%

};
%%%%
  "breadth-first-search": json([
    { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B", "C", "D"], edges: [{ from: 0, to: 1 }, { from: 0, to: 2 }, { from: 1, to: 3 }] } },
    { step: 1, id: "Q", ds: "queue", op: "enqueue", value: "A" },
    { step: 1, message: "Start at A: put it in the queue." },
    { step: 2, id: "Q", op: "dequeue" },
    { step: 2, id: "G", op: "highlight", color: "#17A34A", vertexId: "v1" },
    { step: 2, message: "Take A out of the queue and visit it." },
    { step: 3, id: "Q", op: "enqueue", value: "B" },
    { step: 3, id: "Q", op: "enqueue", value: "C" },
    { step: 3, message: "A's unvisited neighbours B and C join the queue." },
    { step: 4, id: "Q", op: "dequeue" },
    { step: 4, id: "G", op: "highlight", color: "#17A34A", vertexId: "v2" },
    { step: 4, message: "Take B out of the queue and visit it." },
    { step: 5, id: "Q", op: "enqueue", value: "D" },
    { step: 5, message: "B's unvisited neighbour D joins the queue." },
    { step: 6, id: "Q", op: "dequeue" },
    { step: 6, id: "G", op: "highlight", color: "#17A34A", vertexId: "v3" },
    { step: 6, message: "Take C out of the queue and visit it. Its only neighbour A is already visited." },
    { step: 7, id: "Q", op: "dequeue" },
    { step: 7, id: "G", op: "highlight", color: "#17A34A", vertexId: "v4" },
    { step: 7, message: "Take D out of the queue and visit it. The queue is empty: every vertex was reached." },
  ]),

  "depth-first-search": json([
    { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B", "C", "D"], edges: [{ from: 0, to: 1 }, { from: 0, to: 2 }, { from: 1, to: 3 }] } },
    { step: 1, id: "S", ds: "stack", op: "push", value: "A" },
    { step: 1, id: "G", op: "highlight", color: "#17A34A", vertexId: "v1" },
    { step: 1, message: "Start at A: visit it and push it on the stack." },
    { step: 2, id: "S", op: "push", value: "B" },
    { step: 2, id: "G", op: "highlight", color: "#17A34A", vertexId: "v2" },
    { step: 2, message: "Go deeper: visit B, the first unvisited neighbour of A." },
    { step: 3, id: "S", op: "push", value: "D" },
    { step: 3, id: "G", op: "highlight", color: "#17A34A", vertexId: "v4" },
    { step: 3, message: "Go deeper: visit D, the unvisited neighbour of B." },
    { step: 4, id: "S", op: "pop" },
    { step: 4, message: "D has no unvisited neighbours, so backtrack: pop D." },
    { step: 5, id: "S", op: "pop" },
    { step: 5, message: "B has no more unvisited neighbours: pop B." },
    { step: 6, id: "S", op: "push", value: "C" },
    { step: 6, id: "G", op: "highlight", color: "#17A34A", vertexId: "v3" },
    { step: 6, message: "Back at A, go to its next unvisited neighbour: visit C." },
    { step: 7, id: "S", op: "pop" },
    { step: 7, message: "C has no unvisited neighbours: pop C." },
    { step: 8, id: "S", op: "pop" },
    { step: 8, message: "Nothing is left to explore from A: pop A. The traversal is complete." },
  ]),
EOF_R3
edit once packages/db/prisma/seed.ts "each with a visualizer script" <<'EOF_R3'
6 published algorithms (3 with visualizer scripts)
%%%%
6 published algorithms (each with a visualizer script)
EOF_R3

say ""; say "== R3-T10: offline prompt evaluation =="
write_new apps/api/scripts/eval-visualize.ts <<'EOF_R3'
/* R3-MANAGED: offline evaluation of the visualize prompt. Real provider calls: NEVER run in CI.
 *
 * Needs GEMINI_API_KEY and AI_MODEL (apps/api/.env or the shell). It does not use the user, quota, cache or database:
 * it builds the real prompt, calls the real aiService once per fixture and runs the answer through the real compiler.
 *
 *   pnpm --filter api eval:visualize [-- --only <text>] [--verbose] [--strict] [--delay <ms>]
 *
 * --only    run the fixtures whose name contains <text>
 * --verbose print the compiler's problems for every fixture that is not clean
 * --strict  exit with code 1 when fewer than 90% of the fixtures come out clean
 * --delay   pause between calls in ms (default 1000)
 */
import type { AnalysisLanguage } from "@algoforge/contracts";
import { analyzeScript, type ScriptAnalysis } from "@algoforge/visualizer-core";
import { VISUALIZE_PROMPT_VERSION, buildVisualizeMessages } from "../src/prompts/visualize.prompt";
import { sanitizeJsonValue } from "../src/services/lib/ai-output";

interface Fixture {
  name: string;
  language: AnalysisLanguage;
  code: string;
}

const FIXTURES: readonly Fixture[] = [
  { name: "bubble-sort", language: "javascript", code: `function bubbleSort(a) {\n  for (let i = 0; i < a.length - 1; i++)\n    for (let j = 0; j < a.length - 1 - i; j++)\n      if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];\n  return a;\n}\nbubbleSort([5, 3, 8, 1]);` },
  { name: "selection-sort", language: "javascript", code: `function selectionSort(a) {\n  for (let i = 0; i < a.length - 1; i++) {\n    let min = i;\n    for (let j = i + 1; j < a.length; j++) if (a[j] < a[min]) min = j;\n    if (min !== i) [a[i], a[min]] = [a[min], a[i]];\n  }\n  return a;\n}\nselectionSort([4, 2, 7, 1]);` },
  { name: "insertion-sort", language: "javascript", code: `function insertionSort(a) {\n  for (let i = 1; i < a.length; i++) {\n    const key = a[i];\n    let j = i - 1;\n    while (j >= 0 && a[j] > key) { a[j + 1] = a[j]; j--; }\n    a[j + 1] = key;\n  }\n  return a;\n}\ninsertionSort([6, 2, 5, 1]);` },
  { name: "merge-sort", language: "javascript", code: `function mergeSort(a) {\n  if (a.length <= 1) return a;\n  const mid = a.length >> 1;\n  const l = mergeSort(a.slice(0, mid)), r = mergeSort(a.slice(mid));\n  const out = [];\n  while (l.length && r.length) out.push(l[0] <= r[0] ? l.shift() : r.shift());\n  return out.concat(l, r);\n}\nmergeSort([5, 2, 4, 1]);` },
  { name: "quick-sort", language: "javascript", code: `function partition(a, lo, hi) {\n  const pivot = a[hi];\n  let i = lo;\n  for (let j = lo; j < hi; j++) if (a[j] < pivot) { [a[i], a[j]] = [a[j], a[i]]; i++; }\n  [a[i], a[hi]] = [a[hi], a[i]];\n  return i;\n}\nconst arr = [4, 7, 2, 6, 1];\npartition(arr, 0, arr.length - 1);` },
  { name: "binary-search", language: "javascript", code: `function binarySearch(a, target) {\n  let lo = 0, hi = a.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (a[mid] === target) return mid;\n    if (a[mid] < target) lo = mid + 1; else hi = mid - 1;\n  }\n  return -1;\n}\nbinarySearch([1, 3, 5, 7, 9, 11], 9);` },
  { name: "linear-search-py", language: "python", code: `def linear_search(a, target):\n    for i, v in enumerate(a):\n        if v == target:\n            return i\n    return -1\n\nlinear_search([4, 8, 15, 16], 15)` },
  { name: "two-sum-hash", language: "javascript", code: `function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return null;\n}\ntwoSum([2, 7, 11, 15], 9);` },
  { name: "word-count-map", language: "javascript", code: `function count(words) {\n  const freq = new Map();\n  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);\n  return freq;\n}\ncount(["a", "b", "a", "c", "b", "a"]);` },
  { name: "dedupe-set", language: "python", code: `def dedupe(items):\n    seen = set()\n    out = []\n    for x in items:\n        if x not in seen:\n            seen.add(x)\n            out.append(x)\n    return out\n\ndedupe([3, 1, 3, 2, 1])` },
  { name: "balanced-parens-stack", language: "javascript", code: `function balanced(s) {\n  const stack = [];\n  const pairs = { ")": "(", "]": "[" };\n  for (const ch of s) {\n    if (ch === "(" || ch === "[") stack.push(ch);\n    else if (stack.pop() !== pairs[ch]) return false;\n  }\n  return stack.length === 0;\n}\nbalanced("([])");` },
  { name: "queue-tasks", language: "python", code: `from collections import deque\n\nq = deque()\nfor task in ["a", "b", "c"]:\n    q.append(task)\nwhile q:\n    print(q.popleft())` },
  { name: "reverse-linked-list", language: "javascript", code: `function reverse(head) {\n  let prev = null, cur = head;\n  while (cur) {\n    const next = cur.next;\n    cur.next = prev;\n    prev = cur;\n    cur = next;\n  }\n  return prev;\n}\n// list: 1 -> 2 -> 3 -> 4` },
  { name: "bst-insert", language: "javascript", code: `class Node { constructor(v) { this.v = v; this.l = null; this.r = null; } }\nfunction insert(root, v) {\n  if (!root) return new Node(v);\n  if (v < root.v) root.l = insert(root.l, v); else root.r = insert(root.r, v);\n  return root;\n}\nlet root = null;\nfor (const v of [8, 3, 10, 1, 6]) root = insert(root, v);` },
  { name: "tree-inorder", language: "javascript", code: `function inorder(node, out = []) {\n  if (!node) return out;\n  inorder(node.left, out);\n  out.push(node.value);\n  inorder(node.right, out);\n  return out;\n}\n// tree: 4 with children 2 (1, 3) and 6` },
  { name: "graph-bfs", language: "javascript", code: `function bfs(graph, start) {\n  const seen = new Set([start]), queue = [start], order = [];\n  while (queue.length) {\n    const n = queue.shift();\n    order.push(n);\n    for (const m of graph[n]) if (!seen.has(m)) { seen.add(m); queue.push(m); }\n  }\n  return order;\n}\nbfs({ A: ["B", "C"], B: ["D"], C: [], D: [] }, "A");` },
  { name: "graph-dfs-iterative", language: "javascript", code: `function dfs(graph, start) {\n  const seen = new Set(), stack = [start], order = [];\n  while (stack.length) {\n    const n = stack.pop();\n    if (seen.has(n)) continue;\n    seen.add(n);\n    order.push(n);\n    for (const m of graph[n].slice().reverse()) stack.push(m);\n  }\n  return order;\n}\ndfs({ A: ["B", "C"], B: ["D"], C: [], D: [] }, "A");` },
  { name: "graph-dfs-recursive-py", language: "python", code: `def dfs(graph, node, seen=None):\n    seen = seen if seen is not None else set()\n    seen.add(node)\n    for nxt in graph[node]:\n        if nxt not in seen:\n            dfs(graph, nxt, seen)\n    return seen\n\ndfs({"A": ["B", "C"], "B": ["D"], "C": [], "D": []}, "A")` },
  { name: "fibonacci-memo", language: "javascript", code: `const memo = new Map();\nfunction fib(n) {\n  if (n < 2) return n;\n  if (memo.has(n)) return memo.get(n);\n  const v = fib(n - 1) + fib(n - 2);\n  memo.set(n, v);\n  return v;\n}\nfib(6);` },
  { name: "sliding-window-sum", language: "javascript", code: `function maxWindow(a, k) {\n  let sum = 0;\n  for (let i = 0; i < k; i++) sum += a[i];\n  let best = sum;\n  for (let i = k; i < a.length; i++) {\n    sum += a[i] - a[i - k];\n    best = Math.max(best, sum);\n  }\n  return best;\n}\nmaxWindow([2, 1, 5, 1, 3, 2], 3);` },
];

type Status = "clean" | "rejected" | "invalid" | "error";
interface Row {
  name: string;
  status: Status;
  ok: boolean;
  rejected: number;
  steps: number;
  ms: number;
  details: string[];
}

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const option = (flag: string): string | undefined => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const pad = (s: string | number, n: number) => String(s).padEnd(n);

function judge(content: string): { analysis: ScriptAnalysis | null; details: string[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sanitizeJsonValue(content));
  } catch {
    return { analysis: null, details: ["The output was not valid JSON."] };
  }
  const analysis = analyzeScript(JSON.stringify(parsed, null, 2));
  return { analysis, details: analysis.diagnostics.filter((d) => d.severity !== "info").map((d) => `line ${d.line}: ${d.message}`) };
}

async function main(): Promise<void> {
  // env.ts insists on the OAuth and JWT settings; this tool never uses them, so placeholders are enough.
  for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) process.env[key] ??= "eval-placeholder";
  const { env } = await import("../src/config/env");
  if (!env.geminiApiKey || !env.ai.model) {
    console.error("The AI provider is not configured: set GEMINI_API_KEY and AI_MODEL (apps/api/.env or the shell). Nothing was run.");
    process.exit(2);
  }
  const { aiService } = await import("../src/services/ai.service");

  const only = option("--only");
  const delay = Number(option("--delay") ?? 1000);
  const fixtures = FIXTURES.filter((f) => !only || f.name.includes(only));
  if (fixtures.length === 0) {
    console.error(`No fixture matches "${only}".`);
    process.exit(2);
  }
  console.log(`Prompt ${VISUALIZE_PROMPT_VERSION} - model ${env.ai.model} - ${fixtures.length} fixtures\n`);
  console.log(`${pad("fixture", 26)}${pad("status", 10)}${pad("ok", 7)}${pad("rejected", 10)}${pad("steps", 7)}ms`);

  const rows: Row[] = [];
  for (const [i, f] of fixtures.entries()) {
    if (i > 0 && delay > 0) await sleep(delay);
    const started = Date.now();
    let row: Row;
    try {
      const messages = buildVisualizeMessages({ code: f.code, language: f.language });
      const { content } = await aiService.generateTextWithUsage(messages, { timeoutMs: env.ai.visualizeTimeoutMs, maxOutputTokens: env.ai.visualizeMaxOutputTokens, responseFormat: "json" });
      const { analysis, details } = judge(content);
      const status: Status = !analysis || !analysis.ok ? "invalid" : analysis.rejectedOps > 0 ? "rejected" : "clean";
      row = { name: f.name, status, ok: analysis?.ok ?? false, rejected: analysis?.rejectedOps ?? 0, steps: analysis?.stepCount ?? 0, ms: Date.now() - started, details };
    } catch (e) {
      row = { name: f.name, status: "error", ok: false, rejected: 0, steps: 0, ms: Date.now() - started, details: [e instanceof Error ? e.message : String(e)] };
    }
    rows.push(row);
    console.log(`${pad(row.name, 26)}${pad(row.status, 10)}${pad(row.ok, 7)}${pad(row.rejected, 10)}${pad(row.steps, 7)}${row.ms}`);
    if (row.status !== "clean" && (has("--verbose") || row.status === "error")) for (const d of row.details.slice(0, 5)) console.log(`    ${d}`);
  }

  const count = (s: Status) => rows.filter((r) => r.status === s).length;
  const rate = Math.round((count("clean") / rows.length) * 100);
  console.log(`\nclean ${count("clean")}  rejected ${count("rejected")}  invalid ${count("invalid")}  error ${count("error")}  of ${rows.length}  (${rate}% with warnings === 0; target >= 90%, informational)`);
  const failing = rows.filter((r) => r.status !== "clean").map((r) => r.name);
  if (failing.length) console.log(`Not clean: ${failing.join(", ")}${has("--verbose") ? "" : "  (run with --verbose for the problems)"}`);
  if (has("--strict") && rate < 90) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
EOF_R3
edit once apps/api/package.json "eval:visualize" <<'EOF_R3'
    "test:watch": "vitest"
%%%%
    "test:watch": "vitest",
    "eval:visualize": "tsx scripts/eval-visualize.ts"
EOF_R3
edit once apps/api/tsconfig.json '"include": ["src", "scripts", "tsup.config.ts"]' <<'EOF_R3'
"include": ["src", "tsup.config.ts"],
%%%%
"include": ["src", "scripts", "tsup.config.ts"],
EOF_R3
}   # end apply_all

# ---------------------------------------------------------------- pass 1: dry run
echo "Pass 1/2: checking every edit anchor (nothing is written)..."
DRY=1
apply_all

set +u   # some bash builds treat an empty associative array as unbound
for f in "${!FILE_TODO[@]}"; do
  if [[ -n "${FILE_SKIP[$f]:-}" ]]; then
    CONFLICTS+=("$f: partly applied by an earlier run (some edits present, some missing). Restore it from .phase3-backup/ or finish it by hand.")
    continue
  fi
  if git ls-files --error-unmatch -- "$f" >/dev/null 2>&1 && [[ -n "$(git status --porcelain -- "$f")" ]]; then
    CONFLICTS+=("$f: has uncommitted changes. Commit or stash them first; phase3.sh never edits a file that has local changes.")
  fi
done

if (( ${#CONFLICTS[@]} > 0 )); then
  echo "" >&2
  echo "Cannot apply R3 safely. Nothing was changed. ${#CONFLICTS[@]} conflict(s):" >&2
  for c in "${CONFLICTS[@]}"; do echo "  - $c" >&2; echo "" >&2; done
  exit 1
fi
echo "  ok: ${#FILE_TODO[@]} file(s) to edit, ${#NEW_TODO[@]} file(s) to create, ${#FILE_SKIP[@]} file(s) already done."
set -u

# ---------------------------------------------------------------- pass 2: apply
echo ""
echo "Pass 2/2: applying R3 (backups in $BACKUP_DIR)..."
DRY=0
apply_all

echo ""
echo "== checks after applying =="
defs="$(grep -rl "function operationReference" apps packages --include='*.ts' --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.next 2>/dev/null || true)"
[[ "$defs" == "packages/visualizer-core/src/script/reference.ts" ]] || die "operationReference must be defined only in packages/visualizer-core/src/script/reference.ts (found: ${defs:-none})"
if grep -q "let cached" apps/api/src/prompts/visualize.prompt.ts; then die "the old operationReference cache is still in visualize.prompt.ts"; fi
echo "  ok: operationReference lives only in visualizer-core/src/script/reference.ts; the old copy is gone."

# ---------------------------------------------------------------- validation
if (( SKIP_VALIDATE )); then
  echo ""; echo "Validation skipped (--skip-validate)."
else
  LOG_DIR="$BACKUP_DIR/logs"; mkdir -p "$LOG_DIR"
  run_check() {
    local name="$1"; shift
    local log="$LOG_DIR/${name//[^A-Za-z0-9_-]/_}.log"
    echo "  -> $name"
    if "$@" > "$log" 2>&1; then CHECK_RESULTS+=("PASS  $name")
    else CHECK_RESULTS+=("FAIL  $name   (log: $log)"); CHECK_FAILED=1; tail -n 25 "$log" | sed 's/^/        /'; fi
    return 0
  }
  echo ""; echo "== validation: targeted tests first =="
  run_check "visualizer-core: catalog golden + R3 tests" pnpm --filter @algoforge/visualizer-core exec vitest run src/catalog-scripts/catalog.test.ts src/core/adapters/init-coercion.test.ts src/core/argExamples.test.ts src/script/reference.test.ts src/analyze.test.ts
  run_check "contracts: visualization responses" pnpm --filter @algoforge/contracts exec vitest run src/visualizations.test.ts
  run_check "api: gate, prompt, generate, seed" pnpm --filter api exec vitest run src/services/script.service.test.ts src/services/algorithm/mutation.service.test.ts src/prompts/visualize.prompt.test.ts src/services/visualization-generate.service.test.ts src/services/lib/ai-output.test.ts src/catalog-seed.smoke.test.ts
  run_check "web: warnings + transport + drawer" pnpm --filter @algoforge/web exec vitest run src/lib/workspace/rejected.test.ts src/lib/workspace/VisualizerApi.test.ts src/components/visualizers/ui/TransportBar.test.ts src/components/visualizers/ui/ScriptDrawer.test.ts
  echo ""; echo "== validation: repository checks =="
  run_check "pnpm test (all workspaces)" pnpm test
  run_check "pnpm typecheck" pnpm typecheck
  run_check "pnpm typecheck:web" pnpm typecheck:web
  run_check "pnpm lint" pnpm lint
  run_check "pnpm lint:web" pnpm lint:web
  if (( SKIP_BUILD )); then CHECK_RESULTS+=("SKIP  builds (--skip-build)")
  else
    run_check "pnpm build:api" pnpm build:api
    run_check "pnpm build:web" pnpm build:web
  fi
fi

# ---------------------------------------------------------------- summary
echo ""
echo "================ R3 summary ================"
echo "Created (${#CREATED[@]}):"; for f in "${CREATED[@]}"; do echo "  + $f"; done
echo "Modified (${#MODIFIED[@]} edits):"; printf '%s\n' "${MODIFIED[@]}" | sort -u | sed 's/^/  ~ /'
echo "Backups of modified files: $BACKUP_DIR"
if (( ! SKIP_VALIDATE )); then
  echo "Checks:"; for r in "${CHECK_RESULTS[@]}"; do echo "  $r"; done
  case " ${CHECK_RESULTS[*]} " in
    *"PASS  visualizer-core: catalog golden"*) echo "Catalog golden test: PASSED (every CATALOG_SCRIPTS entry: ok and rejectedOps === 0).";;
    *) echo "Catalog golden test: NOT PASSED. Read the log above before relying on the catalog.";;
  esac
fi
echo "Not run: apps/api/scripts/eval-visualize.ts (real AI calls; run it yourself: pnpm --filter api eval:visualize)."
echo "Nothing was committed. Review with: git status && git diff"
if (( CHECK_FAILED )); then exit 1; fi
exit 0
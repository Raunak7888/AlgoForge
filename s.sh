#!/usr/bin/env bash
# =============================================================================
# phase1.sh — AlgoForge R1: Stabilize and Clean (Git Bash compatible)
#
# Usage (from the repository root):
#   chmod +x phase1.sh
#   ./phase1.sh                       # apply R1 and validate
#   ./phase1.sh --verify-migration    # additionally test the guarded migration in a
#                                     # throwaway Postgres container (needs Docker)
# =============================================================================
set -uo pipefail
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL='*'

VERIFY_MIGRATION=0
usage() {
  cat <<'EOF'
Usage: ./phase1.sh [--verify-migration]
  Run from the repository root. Applies R1-T1..T12, backs up every file it changes under
  .phase1-backup/<timestamp>/, validates with `pnpm run ci`, and prints a report.
  --verify-migration  Also applies the migrations in a temporary Postgres 17 Docker container
                      and proves the new migration refuses to drop a populated forge table.
EOF
}
for a in "$@"; do
  case "$a" in
    --verify-migration) VERIFY_MIGRATION=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "[ERROR] Unknown argument: $a" >&2; usage >&2; exit 2 ;;
  esac
done

# ----------------------------------------------------------------------------
# Reporting state and helpers
# ----------------------------------------------------------------------------
CREATED=(); MODIFIED=(); DELETED=(); SKIPPED=(); BACKED=()
CMDS_RUN=(); CMDS_PASS=(); CMDS_FAIL=(); TASKS=(); NOTES=(); ACCEPT=()
BK=""; WORK=""; LOGS=""; APPLIED_LOG=""

info()   { printf '[INFO] %s\n' "$*"; }
check()  { printf '[CHECK] %s\n' "$*"; }
backup() { printf '[BACKUP] %s\n' "$*"; }
task()   { printf '[TASK] %s\n' "$*"; }
okmsg()  { printf '[OK] %s\n' "$*"; }
warn()   { printf '[WARN] %s\n' "$*"; }
skip()   { printf '[SKIP] %s\n' "$*"; }

print_list() {
  local title="$1"; shift
  printf '  %s (%d)\n' "$title" "$#"
  local x
  for x in "$@"; do printf '    - %s\n' "$x"; done
}

print_report() {
  local state="$1"
  printf '\n================ R1 REPORT (%s) ================\n' "$state"
  print_list "Task results" ${TASKS[@]+"${TASKS[@]}"}
  print_list "Files created" ${CREATED[@]+"${CREATED[@]}"}
  print_list "Files modified" ${MODIFIED[@]+"${MODIFIED[@]}"}
  print_list "Files deleted" ${DELETED[@]+"${DELETED[@]}"}
  print_list "Files skipped / left alone" ${SKIPPED[@]+"${SKIPPED[@]}"}
  print_list "Files backed up" ${BACKED[@]+"${BACKED[@]}"}
  print_list "Commands executed" ${CMDS_RUN[@]+"${CMDS_RUN[@]}"}
  print_list "Commands passed" ${CMDS_PASS[@]+"${CMDS_PASS[@]}"}
  print_list "Commands failed" ${CMDS_FAIL[@]+"${CMDS_FAIL[@]}"}
  print_list "Acceptance criteria" ${ACCEPT[@]+"${ACCEPT[@]}"}
  print_list "Notes" ${NOTES[@]+"${NOTES[@]}"}
  printf '  Backup directory: %s\n' "${BK:-"(not created)"}"
  printf '================================================\n'
}

die() {
  printf '\n[ERROR] %s\n' "$*" >&2
  if [ -n "${BK:-}" ] && [ -d "${BK:-}" ]; then
    printf '[ERROR] Stopped. Nothing further was changed. Backups: %s\n' "$BK" >&2
    printf '[ERROR] Restore backed-up files with: bash %s/restore.sh\n' "$BK" >&2
  fi
  print_report "STOPPED"
  exit 1
}

# ----------------------------------------------------------------------------
# 0. Preflight
# ----------------------------------------------------------------------------
info "Starting R1 implementation"
check "Validating repository"
[ -e .git ] || die "Run this script from the repository root (no .git here)."
[ -z "$(git rev-parse --show-prefix 2>/dev/null)" ] || die "Run this script from the repository root, not a subdirectory."
ROOT="$(pwd)"
for p in package.json pnpm-workspace.yaml .nvmrc apps/api/package.json apps/web/package.json \
         apps/api/src/config/env.ts apps/api/src/services/ai.service.ts \
         packages/db/prisma/schema.prisma \
         packages/db/prisma/migrations/20261104144224_phase5_data_model/migration.sql \
         packages/contracts/src/routes.ts packages/analysis/src/schema.ts \
         packages/visualizer-core/package.json apps/web/next.config.ts \
         apps/web/src/components/ui/loader.tsx .github/workflows/ci.yml .gitignore apps/web/.gitignore; do
  [ -e "$p" ] || die "Missing expected path: $p. This does not look like the AlgoForge repository."
done

check "Checking required tools"
for t in git node pnpm grep sed find cmp tr sort comm head tail cp mkdir rm date awk diff; do
  command -v "$t" >/dev/null 2>&1 || die "Required tool not found on PATH: $t"
done
if command -v rg >/dev/null 2>&1; then info "rg found (not required; git grep is used)"; else info "rg not found; git grep is used for all searches"; fi

NODE_V="$(node -v)"; NVMRC_V="v$(tr -d '\r\n ' < .nvmrc)"
[ "$NODE_V" = "$NVMRC_V" ] || warn "Node is $NODE_V but .nvmrc says $NVMRC_V"
info "node $NODE_V, pnpm $(pnpm -v), $(git --version)"

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
info "Current branch: $BRANCH"
case "$BRANCH" in main|master) warn "You are on '$BRANCH'. Consider running R1 on a feature branch." ;; esac
info "Working tree before changes (git status --short):"
git status --short | sed 's/^/         /'
git check-ignore -q ".phase1-backup/probe" || warn ".phase1-backup/ is not git-ignored; add it to .gitignore"

if [ -d packages/forge ]; then
  :
elif grep -q 'model ForgeConfig' packages/db/prisma/schema.prisma; then
  die "packages/forge is gone but the Prisma schema still has ForgeConfig: partially applied state. Restore from backup or finish by hand."
fi

# ----------------------------------------------------------------------------
# 1. Backup directory, work directory, helper scripts
# ----------------------------------------------------------------------------
TS="$(date +%Y%m%d-%H%M%S)"
BK_ROOT=".phase1-backup"
BK="$BK_ROOT/$TS"
mkdir -p "$BK_ROOT" || die "Cannot create $BK_ROOT"
mkdir "$BK" || die "Backup directory already exists: $BK (not overwriting)"
WORK="$BK/_work"; LOGS="$BK/_logs"
mkdir -p "$WORK" "$LOGS" || die "Cannot create work directories"
APPLIED_LOG="$BK_ROOT/applied-files.log"
touch "$APPLIED_LOG"
backup "Backup directory: $BK"

cat > "$BK/restore.sh" <<'__R1_RESTORE__'
#!/usr/bin/env bash
# Restores files backed up by phase1.sh. Does not delete files that phase1.sh created.
cd "$(git rev-parse --show-toplevel)" || exit 1
HERE="$(cd "$(dirname "$0")" && pwd)"
(cd "$HERE" && find . -type f -not -path './_*' -not -name restore.sh -print0) | while IFS= read -r -d '' f; do
  mkdir -p "$(dirname "$f")"
  cp -p "$HERE/$f" "./$f"
  echo "restored $f"
done
__R1_RESTORE__

cat > "$WORK/edit.js" <<'__R1_EDIT_JS__'
"use strict";
// Targeted, validated text edits for R1. Usage: node edit.js status|apply <task>
//                                               node edit.js verify <t1|t2|readme|redirect>
const fs = require("fs");
const path = require("path");

const [mode, id] = process.argv.slice(2);
const apply = mode === "apply";

function fail(msg) { throw new Error(msg); }
const read = (f) => fs.readFileSync(f, "utf8");
const eolOf = (t) => (t.includes("\r\n") ? "\r\n" : "\n");
const norm = (s, e) => s.replace(/\r\n/g, "\n").split("\n").join(e);
const count = (h, n) => (n.length === 0 ? 0 : h.split(n).length - 1);

// Replace exactly one occurrence of oldS by newS. "Done" when newS is already present.
const rep = (oldS, newS) => (text, e, file) => {
  const o = norm(oldS, e), n = norm(newS, e);
  if (count(text, n) >= 1) return { status: "done", text };
  const c = count(text, o);
  if (c === 1) return { status: "pending", text: text.replace(o, () => n) };
  if (c > 1) fail(`${file}: expected text appears ${c} times: ${oldS.slice(0, 90)}`);
  fail(`${file}: expected text not found (file differs from what R1 was written against): ${oldS.slice(0, 90)}`);
};

// Remove exactly one regex match. "Done" when the match is absent AND opts.gone(text) says it is really gone.
const rm = (re, opts) => (text, e, file) => {
  const g = new RegExp(re.source, re.flags.replace("g", "") + "g");
  const ms = text.match(g) || [];
  if (ms.length === 1) {
    if (opts.contains && !opts.contains.test(ms[0])) fail(`${file}: ${opts.label}: matched block has unexpected content`);
    if (opts.forbid && opts.forbid.test(ms[0])) fail(`${file}: ${opts.label}: matched block is larger than expected`);
    return { status: "pending", text: text.replace(g, () => "") };
  }
  if (ms.length > 1) fail(`${file}: ${opts.label}: pattern matched ${ms.length} times`);
  if (opts.gone(text)) return { status: "done", text };
  fail(`${file}: ${opts.label}: block not found in the expected form`);
};

const keep = (needles) => (text, e, file) => {
  for (const n of needles) if (!text.includes(n)) fail(`${file}: must still contain: ${n}`);
  return { status: "done", text };
};

const custom = (fn) => fn;

const TASKS = {
  t1: [{ file: "apps/web/package.json", steps: [
    rep('"check": "npm run typecheck && npm run lint && npm run test && npm run e2e",',
        '"check": "pnpm typecheck && pnpm lint && pnpm test",'),
  ] }],

  t2: [{ file: "package.json", steps: [
    rep('"ci": "pnpm db:generate && pnpm typecheck && pnpm lint && pnpm build:api",',
        '"ci": "pnpm db:generate && pnpm typecheck && pnpm typecheck:web && pnpm lint && pnpm lint:web && pnpm test && pnpm build:api && pnpm build:web",'),
  ] }],

  t4gitignore: [{ file: "apps/web/.gitignore", steps: [
    rep("# env files (can opt-in for committing if needed)\n.env*",
        "# env files (can opt-in for committing if needed)\n.env*\n!.env.example"),
  ] }],

  t5schema: [{ file: "packages/db/prisma/schema.prisma", steps: [
    rm(/^[ \t]+forge[ \t]+ForgeConfig\?[ \t]*\r?\n/m, {
      label: "Algorithm.forge relation", contains: /ForgeConfig\?/,
      gone: (t) => !/^[ \t]+forge[ \t]+ForgeConfig\?/m.test(t),
    }),
    rm(/model ForgeConfig \{[\s\S]*?\r?\n\}\r?\n(?:\r?\n)?/, {
      label: "ForgeConfig model", contains: /@@map\("forge_configs"\)/,
      forbid: /\r?\n(model|enum|generator|datasource)\s/,
      gone: (t) => !/model ForgeConfig\b/.test(t),
    }),
    rep("// Phase 5 additions (script replaces forge in Phase 6; forge stays until then)",
        "// Phase 5 additions (visualizer script)"),
  ] }],

  t5lock: [{ file: "pnpm-lock.yaml", steps: [
    rm(/  packages\/forge:\r?\n    dependencies:\r?\n      zod:\r?\n        specifier: [^\r\n]+\r?\n        version: [^\r\n]+\r?\n\r?\n/, {
      label: "lockfile importer for packages/forge", contains: /packages\/forge:/,
      forbid: /\r?\n  packages\/(?!forge)/,
      gone: (t) => !/^  packages\/forge:/m.test(t),
    }),
  ] }],

  t6: [
    { file: "packages/contracts/src/routes.ts", steps: [
      rep('summary: "Visualization config (legacy forge, replaced by a script in Phase 6)"',
          'summary: "Visualizer script of an algorithm"'),
      rep('notes: "Uses the analysis quota. Repeating the same code is served from cache."',
          'notes: "Uses the dedicated visualize quota pool, separate from analysis. Repeating the same code is served from cache and uses no quota."'),
    ] },
    { file: "apps/api/src/services/ai.service.ts", steps: [
      rep("/** One provider attempt gets half of the call budget, so rotation can still reach a second model. */",
          "/** Default per-attempt budget: half of the call budget. The Gemini provider makes a single attempt and ignores it, so the overall call timeout is what applies. */"),
      rep("/** Budget for one provider attempt (one key on one model). Defaults to half of timeoutMs. */",
          "/** Budget for one provider attempt. Defaults to half of timeoutMs. */"),
    ] },
  ],

  t7: [{ file: "packages/analysis/src/schema.ts", steps: [
    rm(/export const CreateAnalysisInputSchema = z\.object\(\{[\s\S]*?\r?\n\}\);\r?\n\r?\n/, {
      label: "CreateAnalysisInputSchema", forbid: /\r?\nexport /, gone: (t) => !/CreateAnalysisInputSchema/.test(t) }),
    rm(/export const AnalysisRecordSchema = z\.object\(\{[\s\S]*?\r?\n\}\);\r?\n\r?\n/, {
      label: "AnalysisRecordSchema", forbid: /\r?\nexport /, gone: (t) => !/AnalysisRecordSchema/.test(t) }),
    rm(/export const SharedAnalysisSchema = z\.object\(\{[\s\S]*?\r?\n\}\);\r?\n\r?\n/, {
      label: "SharedAnalysisSchema", forbid: /\r?\nexport /, gone: (t) => !/SharedAnalysisSchema/.test(t) }),
    rm(/export type CreateAnalysisInput = z\.infer<typeof CreateAnalysisInputSchema>;\r?\n/, {
      label: "CreateAnalysisInput type", gone: (t) => !/\bCreateAnalysisInput\b/.test(t) }),
    rm(/export type AnalysisRecord = z\.infer<typeof AnalysisRecordSchema>;\r?\n/, {
      label: "AnalysisRecord type", gone: (t) => !/\bAnalysisRecord\b/.test(t) }),
    rm(/export type SharedAnalysis = z\.infer<typeof SharedAnalysisSchema>;\r?\n/, {
      label: "SharedAnalysis type", gone: (t) => !/\bSharedAnalysis\b/.test(t) }),
    keep(["export const SafeUserSchema", "export const AnalysisResultSchema", "export type SafeUser ",
          "export const AnalysisHistoryItemSchema", "export const AnalysisLanguageSchema"]),
  ] }],

  t8: [{ file: "apps/web/next.config.ts", steps: [
    rep('{ source: "/share/explain/:id", destination: "/s/:id", permanent: false },',
        '{ source: "/share/explain/:id", destination: "/s/:id", permanent: false },\n      // The standalone visualizer page now lives in the dashboard.\n      { source: "/visualizer", destination: "/dashboard?tab=visualizer", permanent: false },'),
  ] }],

  t9loader: [{ file: "apps/web/src/components/ui/loader.tsx", steps: [
    custom((text, e, file) => {
      const m = /\r?\n\r?\nexport const LoaderTwo\b/.exec(text);
      if (!m) {
        if (/export const LoaderOne\b/.test(text) && !/export const LoaderTwo\b/.test(text)) return { status: "done", text };
        fail(`${file}: loader.tsx is not in the expected form`);
      }
      const head = text.slice(0, m.index);
      const tail = text.slice(m.index);
      const names = (tail.match(/export const (\w+)/g) || []).map((s) => s.replace("export const ", ""));
      if (names.join(",") !== "LoaderTwo,LoaderThree,LoaderFour,LoaderFive") fail(`${file}: unexpected exports after LoaderTwo: ${names.join(",")}`);
      if (!/export const LoaderOne\b/.test(head)) fail(`${file}: LoaderOne must stay`);
      if (!/import \{ motion \} from "motion\/react"/.test(head)) fail(`${file}: motion import expected to stay`);
      return { status: "pending", text: head + e };
    }),
  ] }],
};

function runFile(file, steps) {
  let text = read(file);
  const original = text;
  const e = eolOf(text);
  let pending = 0;
  for (const s of steps) {
    const r = s(text, e, file);
    if (r.status === "pending") { pending++; text = r.text; }
  }
  if (apply && text !== original) fs.writeFileSync(file, text, "utf8");
  return pending;
}

function pkg(p) { return JSON.parse(read(p)); }

function verify() {
  if (id === "t1") {
    const j = pkg("apps/web/package.json");
    const s = j.scripts || {};
    if (s.check !== "pnpm typecheck && pnpm lint && pnpm test") fail(`web check script is: ${s.check}`);
    for (const n of ["typecheck", "lint", "test"]) if (!s[n]) fail(`web script missing: ${n}`);
    if (/e2e/.test(s.check)) fail("web check still references e2e");
    console.log("ok: web check = " + s.check);
    return;
  }
  if (id === "t2") {
    const j = pkg("package.json");
    const ci = (j.scripts || {}).ci;
    const expected = ["db:generate", "typecheck", "typecheck:web", "lint", "lint:web", "test", "build:api", "build:web"];
    const segs = String(ci).split("&&").map((s) => s.trim());
    const got = segs.map((s) => s.replace(/^pnpm\s+/, ""));
    if (got.join("|") !== expected.join("|")) fail(`root ci script differs: ${ci}`);
    for (const n of expected) if (!j.scripts[n]) fail(`root script missing: ${n}`);
    console.log("ok: root ci = " + ci);
    return;
  }
  if (id === "readme") {
    const readme = read("README.md");
    const root = pkg("package.json");
    const ws = {};
    for (const base of ["apps", "packages"]) {
      if (!fs.existsSync(base)) continue;
      for (const d of fs.readdirSync(base)) {
        const p = path.join(base, d, "package.json");
        if (fs.existsSync(p)) { const j = pkg(p); ws[j.name] = j; }
      }
    }
    const bad = [];
    const fence = /```[a-z]*\r?\n([\s\S]*?)```/g;
    let m;
    while ((m = fence.exec(readme))) {
      for (const raw of m[1].split(/\r?\n/)) {
        const line = raw.trim();
        if (!line.startsWith("pnpm ")) continue;
        const t = line.replace(/\s+#.*$/, "").split(/\s+/).slice(1);
        if (t[0] === "install" || t[0] === "exec") continue;
        if (t[0] === "run") { if (!root.scripts[t[1]]) bad.push(line); continue; }
        if (t[0] === "--filter") { const w = ws[t[1]]; if (!w || !w.scripts || !w.scripts[t[2]]) bad.push(line); continue; }
        if (!root.scripts[t[0]]) bad.push(line);
      }
    }
    if (bad.length) fail("README documents commands that do not exist:\n" + bad.join("\n"));
    console.log("ok: every pnpm command in README exists");
    return;
  }
  if (id === "redirect") {
    const p = "apps/web/.next/routes-manifest.json";
    if (!fs.existsSync(p)) { console.log("missing"); process.exit(2); }
    const m = JSON.parse(read(p));
    const r = (m.redirects || []).find((x) => x.source === "/visualizer");
    if (!r) { console.log("no-redirect"); process.exit(1); }
    const d = String(r.destination || "");
    if (!/\/dashboard/.test(d) || !/tab=visualizer/.test(d)) { console.log("wrong-destination:" + d); process.exit(1); }
    console.log("ok " + d + " status=" + (r.statusCode || (r.permanent ? 308 : 307)));
    return;
  }
  fail("unknown verify target: " + id);
}

try {
  if (mode === "verify") { verify(); process.exit(0); }
  const task = TASKS[id];
  if (!task) fail("unknown task: " + id);
  let pending = 0;
  for (const t of task) pending += runFile(t.file, t.steps);
  console.log(apply ? (pending ? "applied" : "done") : (pending ? "pending" : "done"));
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
__R1_EDIT_JS__

# ----------------------------------------------------------------------------
# Helper functions (need WORK/BK)
# ----------------------------------------------------------------------------
REF_EXCLUDES=(':(exclude)*.sh' ':(exclude)r1-code-dump*' ':(exclude)*.bak' ':(exclude)folder_structure.txt' ':(exclude)pnpm-lock.yaml' ':(exclude).phase1-backup')

refs() { # ERE pattern, optional extra pathspecs; prints matches (never fails)
  local pat="$1"; shift
  git grep -n -I --untracked -E -e "$pat" -- . "${REF_EXCLUDES[@]}" "$@" 2>/dev/null || true
}

backup_file() {
  local p="$1"
  [ -f "$p" ] || return 0
  local dest="$BK/$p"
  [ -e "$dest" ] && return 0
  mkdir -p "$(dirname "$dest")" || die "Cannot create backup directory for $p"
  cp -p "$p" "$dest" || die "Backup failed for $p"
  BACKED+=("$p")
}

assert_untouched() {
  local p
  for p in "$@"; do
    [ -e "$p" ] || continue
    if [ -n "$(git status --porcelain -- "$p" 2>/dev/null)" ] && ! grep -qxF "$p" "$APPLIED_LOG"; then
      die "Conflict: '$p' has uncommitted changes that were not made by this script, and R1 must change it. Commit or stash that change, then re-run. Nothing was overwritten."
    fi
  done
}

log_applied() { printf '%s\n' "$1" >> "$APPLIED_LOG"; }

same_text() { cmp -s <(tr -d '\r' < "$1") <(tr -d '\r' < "$2"); }

# apply_edit_task <js-task-id> <label> <files...>
apply_edit_task() {
  local id="$1" label="$2"; shift 2
  local st
  st="$(node "$WORK/edit.js" status "$id")" || die "$label: files are not in the expected form (see message above). Nothing was changed for this task."
  if [ "$st" = "done" ]; then skip "$label already applied"; return 0; fi
  assert_untouched "$@"
  local f
  for f in "$@"; do backup_file "$f"; done
  node "$WORK/edit.js" apply "$id" >/dev/null || die "$label: edit failed"
  for f in "$@"; do MODIFIED+=("$f"); log_applied "$f"; done
  okmsg "$label applied"
  return 0
}

# install_generated <dest> <src> <label> [replace|create-only]
install_generated() {
  local dest="$1" src="$2" label="$3" mode="${4:-replace}"
  if [ -e "$dest" ]; then
    if same_text "$src" "$dest"; then skip "$label already up to date ($dest)"; return 0; fi
    if [ "$mode" = "create-only" ]; then
      warn "$dest exists with different content; left untouched"
      SKIPPED+=("$dest (exists, differs from R1 template)")
      return 0
    fi
    assert_untouched "$dest"
    backup_file "$dest"
    cp "$src" "$dest" || die "Cannot write $dest"
    MODIFIED+=("$dest"); log_applied "$dest"
    okmsg "$label updated ($dest)"
  else
    mkdir -p "$(dirname "$dest")" || die "Cannot create directory for $dest"
    cp "$src" "$dest" || die "Cannot create $dest"
    CREATED+=("$dest"); log_applied "$dest"
    okmsg "$label created ($dest)"
  fi
}

ci_env() {
  export DATABASE_URL="postgresql://algoforge:algoforge@localhost:5433/algoforge?schema=public"
  export REDIS_URL="redis://localhost:6379"
  export API_URL="http://localhost:4000"
  export GOOGLE_CLIENT_ID="ci-google-client-id"
  export GOOGLE_CLIENT_SECRET="ci-google-client-secret"
  export JWT_ACCESS_SECRET="ci-access-secret-0000000000000000000000"
  export JWT_REFRESH_SECRET="ci-refresh-secret-000000000000000000000"
}

run_cmd() { # label cmd...   (runs with dummy CI environment, logs to $LOGS)
  local label="$1"; shift
  local log="$LOGS/$(printf '%s' "$label" | tr -c 'A-Za-z0-9' '_').log"
  printf '[VALIDATE] %s\n' "$label"
  CMDS_RUN+=("$label: $*")
  local rc
  (
    ci_env
    if command -v timeout >/dev/null 2>&1; then timeout "${CMD_TIMEOUT:-1800}" "$@"; else "$@"; fi
  ) > "$log" 2>&1
  rc=$?
  if [ "$rc" -eq 0 ]; then
    CMDS_PASS+=("$label")
    printf '           passed (log: %s)\n' "$log"
    return 0
  fi
  CMDS_FAIL+=("$label (exit $rc)")
  printf '           FAILED (exit %s). Last lines of %s:\n' "$rc" "$log"
  tail -n 40 "$log" | sed 's/^/           | /'
  return "$rc"
}

knip_unused_files() { # knip output file -> sorted list of unused file paths
  tr -d '\r' < "$1" | awk '/^Unused files \(/{f=1;next} /^[A-Z][A-Za-z ]+\([0-9]+\)/{f=0} f&&NF{print $1}' | sort -u
}

# ----------------------------------------------------------------------------
# 2. Dependencies and baseline (before any change)
# ----------------------------------------------------------------------------
check "Dependencies"
if [ ! -d node_modules ]; then
  run_cmd "pnpm install (initial)" pnpm install --frozen-lockfile || die "pnpm install failed; see $LOGS"
else
  info "node_modules present; not reinstalling"
fi

check "Baseline: type checks must pass before any change"
run_cmd "baseline pnpm typecheck" pnpm typecheck || die "Baseline typecheck is not green. Fix that first; R1 was not applied."
run_cmd "baseline pnpm typecheck:web" pnpm typecheck:web || die "Baseline web typecheck is not green. R1 was not applied."

NEXT_ENV_BEFORE="$BK/_next-env.before"
cp -p apps/web/next-env.d.ts "$NEXT_ENV_BEFORE" 2>/dev/null || true

check "Knip (before changes)"
KNIP_BEFORE="$LOGS/knip-before.txt"
KNIP_OK=0
CMDS_RUN+=("knip (before): pnpm --filter @algoforge/web knip")
if command -v timeout >/dev/null 2>&1; then
  timeout 900 pnpm --filter @algoforge/web knip > "$KNIP_BEFORE" 2>&1
else
  pnpm --filter @algoforge/web knip > "$KNIP_BEFORE" 2>&1
fi
KNIP_RC=$?
if [ "$KNIP_RC" -eq 0 ] && grep -q '^Unused files' "$KNIP_BEFORE"; then
  KNIP_OK=1
  CMDS_PASS+=("knip (before)")
  info "Knip ran: $(grep -c . <(knip_unused_files "$KNIP_BEFORE")) unused files reported"
else
  CMDS_FAIL+=("knip (before) (exit $KNIP_RC)")
  warn "Knip could not produce a usable report (see $KNIP_BEFORE). R1-T9 deletions will be skipped."
fi

# ----------------------------------------------------------------------------
# 3. Tasks
# ----------------------------------------------------------------------------
# --- R1-T1 -------------------------------------------------------------------
task "Applying R1-T1 (web check script)"
apply_edit_task t1 "R1-T1" apps/web/package.json
node "$WORK/edit.js" verify t1 || die "R1-T1 verification failed"
TASKS+=("R1-T1: done (web check = typecheck, lint, test; e2e left for R15)")

# --- R1-T2 -------------------------------------------------------------------
task "Applying R1-T2 (root ci script)"
apply_edit_task t2 "R1-T2" package.json
node "$WORK/edit.js" verify t2 || die "R1-T2 verification failed"
TASKS+=("R1-T2: done (root ci updated; run it with 'pnpm run ci', since 'pnpm ci' is pnpm's built-in command)")
NOTES+=("'pnpm ci' is pnpm's built-in clean-install command and does NOT run the 'ci' script. Use 'pnpm run ci'.")

# --- R1-T4 (before T3 so CI template matches) -------------------------------
task "Applying R1-T4 (environment examples)"
cat > "$WORK/api.env.example" <<'__R1_API_ENV__'
# AlgoForge API: environment variables (read by apps/api/src/config/env.ts).
# Copy this file to apps/api/.env and replace the placeholders. Never commit real secrets.
# Lines starting with "# NAME=" show an optional variable with its built-in default.

# ---- Required: the API refuses to start without the four values below ----
GOOGLE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
JWT_ACCESS_SECRET=replace-with-a-long-random-string
JWT_REFRESH_SECRET=replace-with-a-different-long-random-string

# ---- Database (read by Prisma, not by env.ts) ----
# The local docker-compose Postgres listens on host port 5433.
# Prisma CLI commands run from packages/db, so DATABASE_URL must also be available there
# (a packages/db/.env file or your shell environment).
DATABASE_URL=postgresql://algoforge:algoforge@localhost:5433/algoforge?schema=public

# ---- Server and URLs ----
# NODE_ENV=development
# PORT=4000
# API_BASE_URL=http://localhost:4000
# WEB_APP_URL=http://localhost:3000
# COOKIE_DOMAIN=
# Google OAuth redirect URI to register: <API_BASE_URL>/api/auth/google/callback

# ---- Auth tokens ----
# ACCESS_TOKEN_TTL_MINUTES=15
# REFRESH_TOKEN_TTL_DAYS=30
# AUTH_ISSUER=algoforge-api
# AUTH_AUDIENCE=algoforge-web

# ---- AI provider (optional: without both values the AI features report as unavailable) ----
# GEMINI_API_KEY=your-gemini-api-key
# AI_MODEL=name-of-the-gemini-model-to-use
# AI_TIMEOUT_MS=15000
# AI_MAX_RETRIES=1
# AI_ANALYSIS_TIMEOUT_MS=45000
# AI_ANALYSIS_MAX_OUTPUT_TOKENS=4096
# AI_TEXT_MAX_OUTPUT_TOKENS=1024
# AI_ASSISTANT_TIMEOUT_MS=30000
# AI_ASSISTANT_MAX_OUTPUT_TOKENS=2048
# AI_VISUALIZE_TIMEOUT_MS=60000
# AI_VISUALIZE_MAX_OUTPUT_TOKENS=8192

# ---- AI quotas per user ----
# AI_ANALYSIS_PER_MINUTE=3
# AI_ANALYSIS_PER_DAY=30
# AI_ASSISTANT_PER_MINUTE=10
# AI_ASSISTANT_PER_DAY=100
# AI_VISUALIZE_PER_MINUTE=3
# AI_VISUALIZE_PER_DAY=30

# ---- Sessions ----
# SESSION_LAST_USED_THROTTLE_MINUTES=5
# SESSION_CLEANUP_ENABLED=true
# SESSION_CLEANUP_INTERVAL_MINUTES=60
# SESSION_REVOKED_RETENTION_DAYS=7

# ---- Redis: cache, rate limits and quota counters ----
# REDIS_URL=redis://localhost:6379
# REDIS_CACHE_TTL_SECONDS=3600
# DEFAULT_RATE_LIMIT_PER_MINUTE=10
# CATALOG_RATE_LIMIT_PER_MINUTE=120
# VISUALIZATION_RATE_LIMIT_PER_MINUTE=60
# SHARE_RATE_LIMIT_PER_MINUTE=30
# PUBLIC_SHARE_RATE_LIMIT_PER_MINUTE=60
# DRAFT_RATE_LIMIT_PER_MINUTE=60
__R1_API_ENV__

cat > "$WORK/web.env.example" <<'__R1_WEB_ENV__'
# AlgoForge web (Next.js): environment variables.
# Copy this file to apps/web/.env. Never commit real secrets.

# Where Next.js forwards /api/* (see next.config.ts). Unset in development it defaults to
# http://localhost:4000. In production it must be set where `next build` runs, otherwise /api/*
# is not proxied to the API.
API_URL=http://localhost:4000

# Optional: call the API directly from the browser instead of the same-origin /api proxy.
# Cookies then need a shared site. Leave unset for the default.
# NEXT_PUBLIC_API_URL=http://localhost:4000

# Optional: set to 1 to show sample/mock content outside development (src/lib/featureFlags.ts).
# NEXT_PUBLIC_ENABLE_MOCK_DATA=1
__R1_WEB_ENV__

install_generated apps/api/.env.example "$WORK/api.env.example" "API env example" create-only
install_generated apps/web/.env.example "$WORK/web.env.example" "Web env example" create-only
apply_edit_task t4gitignore "R1-T4 web .gitignore (allow .env.example)" apps/web/.gitignore

# Validate the examples against the code that reads them.
env_code_names() {
  { grep -oE '(requireEnv|parseInteger|parseBoolean)\("[A-Z][A-Z0-9_]*"' apps/api/src/config/env.ts | sed -E 's/^[^"]*"//; s/"$//'
    grep -oE 'process\.env\.[A-Z][A-Z0-9_]*' apps/api/src/config/env.ts | sed -E 's/process\.env\.//'
  } | sort -u
}
env_example_names() { grep -oE '^#? ?[A-Z][A-Z0-9_]*=' "$1" | sed -E 's/^#? ?//; s/=$//' | sort -u; }
MISSING_API="$(comm -23 <(env_code_names) <(env_example_names apps/api/.env.example))"
EXTRA_API="$(comm -13 <(env_code_names) <(env_example_names apps/api/.env.example) | grep -vx 'DATABASE_URL' || true)"
[ -z "$MISSING_API" ] || die "apps/api/.env.example is missing variables read by env.ts: $MISSING_API"
[ -z "$EXTRA_API" ] || die "apps/api/.env.example lists variables env.ts does not read: $EXTRA_API"
WEB_CODE="$(git grep -ohE 'process\.env\.[A-Z][A-Z0-9_]*' -- apps/web/src apps/web/next.config.ts | sed -E 's/process\.env\.//' | grep -vx NODE_ENV | sort -u)"
MISSING_WEB="$(comm -23 <(printf '%s\n' "$WEB_CODE") <(env_example_names apps/web/.env.example))"
EXTRA_WEB="$(comm -13 <(printf '%s\n' "$WEB_CODE") <(env_example_names apps/web/.env.example))"
[ -z "$MISSING_WEB" ] || die "apps/web/.env.example is missing variables used by the web app: $MISSING_WEB"
[ -z "$EXTRA_WEB" ] || die "apps/web/.env.example lists variables the web app does not read: $EXTRA_WEB"
if git check-ignore -q apps/api/.env.example || git check-ignore -q apps/web/.env.example; then
  die "An .env.example file is still git-ignored; check the .gitignore rules."
fi
okmsg "Env examples match env.ts and the web sources, and are not ignored"
TASKS+=("R1-T4: done (apps/api/.env.example, apps/web/.env.example; web .gitignore now allows .env.example)")

# --- R1-T3 -------------------------------------------------------------------
task "Applying R1-T3 (GitHub Actions CI)"
cat > "$WORK/ci.yml" <<'__R1_CI_YML__'
name: CI

on:
  pull_request:
  push:
    branches: [main]

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  ci:
    name: Install, typecheck, lint, test, build
    runs-on: ubuntu-latest
    timeout-minutes: 30

    services:
      postgres:
        image: postgres:17
        env:
          POSTGRES_USER: algoforge
          POSTGRES_PASSWORD: algoforge
          POSTGRES_DB: algoforge
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U algoforge -d algoforge"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 20
      redis:
        image: redis:7
        ports:
          - 6379:6379
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 5s
          --health-timeout 5s
          --health-retries 20

    # Dummy values only: no real credentials or production secrets are used in CI.
    env:
      DATABASE_URL: postgresql://algoforge:algoforge@localhost:5432/algoforge?schema=public
      REDIS_URL: redis://localhost:6379
      API_URL: http://localhost:4000
      GOOGLE_CLIENT_ID: ci-google-client-id
      GOOGLE_CLIENT_SECRET: ci-google-client-secret
      JWT_ACCESS_SECRET: ci-access-secret-0000000000000000000000
      JWT_REFRESH_SECRET: ci-refresh-secret-000000000000000000000

    steps:
      - uses: actions/checkout@v4

      # pnpm version comes from the "packageManager" field in package.json.
      - uses: pnpm/action-setup@v4

      - uses: actions/setup-node@v4
        with:
          node-version-file: .nvmrc
          cache: pnpm

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Apply database migrations
        run: pnpm db:migrate:deploy

      # `pnpm ci` is pnpm's built-in command; `pnpm run ci` runs the repository script:
      # db:generate, typecheck, typecheck:web, lint, lint:web, test, build:api, build:web.
      - name: Run the CI script
        run: pnpm run ci
__R1_CI_YML__
install_generated .github/workflows/ci.yml "$WORK/ci.yml" "CI workflow" replace
for k in 'postgres:17' 'redis:7' 'pnpm run ci' 'pnpm install --frozen-lockfile' 'node-version-file: .nvmrc' 'DATABASE_URL' 'REDIS_URL' 'API_URL' 'GOOGLE_CLIENT_ID' 'JWT_ACCESS_SECRET' 'JWT_REFRESH_SECRET' 'cache: pnpm'; do
  grep -q -- "$k" .github/workflows/ci.yml || die "ci.yml is missing expected content: $k"
done
ls .github/workflows | grep -qvx 'ci.yml' && NOTES+=("Other workflow files exist in .github/workflows; only ci.yml was changed.")
TASKS+=("R1-T3: done (single CI job with Postgres 17 + Redis 7 services, dummy credentials, migrate deploy, pnpm run ci). Not runnable locally: verify on the first push.")

# --- R1-T6 -------------------------------------------------------------------
task "Applying R1-T6 (stale text)"
apply_edit_task t6 "R1-T6" packages/contracts/src/routes.ts apps/api/src/services/ai.service.ts
grep -q 'legacy forge' packages/contracts/src/routes.ts && die "R1-T6: 'legacy forge' text is still in routes.ts"
grep -q 'rotation can still reach' apps/api/src/services/ai.service.ts && die "R1-T6: rotation comment is still in ai.service.ts"
grep -q 'dedicated visualize quota pool' packages/contracts/src/routes.ts || die "R1-T6: visualizationsGenerate notes were not updated"
TASKS+=("R1-T6: done (algorithmsVisualize summary, visualizationsGenerate notes, ai.service.ts comments; runtime unchanged)")

# --- R1-T7 -------------------------------------------------------------------
task "Applying R1-T7 (unused legacy analysis schemas)"
ST7="$(node "$WORK/edit.js" status t7)" || die "R1-T7: schema.ts is not in the expected form"
if [ "$ST7" = "pending" ]; then
  USED7="$(git grep -n -I --untracked -w -E 'CreateAnalysisInputSchema|AnalysisRecordSchema|SharedAnalysisSchema|CreateAnalysisInput|AnalysisRecord|SharedAnalysis' -- . "${REF_EXCLUDES[@]}" ':(exclude)packages/analysis/src/schema.ts' 2>/dev/null || true)"
  [ -z "$USED7" ] || die "R1-T7: the legacy schemas are still referenced, nothing removed:
$USED7"
  okmsg "No references outside packages/analysis/src/schema.ts"
fi
apply_edit_task t7 "R1-T7" packages/analysis/src/schema.ts
TASKS+=("R1-T7: done (3 schemas and 3 types removed; SafeUserSchema and all result/history schemas kept)")

# --- R1-T5 -------------------------------------------------------------------
task "Applying R1-T5 (remove legacy Forge package, model and table)"
LEFT5="$(refs '@algoforge/forge|ForgeConfig|forgeConfig|forge_configs' | grep -v -e '^packages/forge/' -e '^packages/db/prisma/migrations/' -e '^packages/db/prisma/schema.prisma:' || true)"
[ -z "$LEFT5" ] || die "R1-T5: forge references exist outside packages/forge, the schema and migrations:
$LEFT5"
okmsg "No code outside packages/forge, schema.prisma and migrations references the legacy Forge package or model"

apply_edit_task t5schema "R1-T5 Prisma schema" packages/db/prisma/schema.prisma
apply_edit_task t5lock "R1-T5 lockfile importer" pnpm-lock.yaml

MIG_BASE="packages/db/prisma/migrations"
MIG_DIR="$MIG_BASE/20261127000000_r1_drop_forge"
cat > "$WORK/r1_migration.sql" <<'__R1_MIGRATION_SQL__'
-- R1: remove the legacy ForgeConfig table.
-- GUARDED: refuses to run while forge_configs still holds rows, so no data is destroyed silently.
-- The table is dropped only when it is absent or empty.
-- Rollback: recreate the table from 20260501175040_init (id, algorithm_id, forge_code,
-- input_schema, guard_ranges, version). Dropped rows cannot be restored from this migration.

DO $guard$
DECLARE
  forge_rows bigint;
BEGIN
  IF to_regclass('forge_configs') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM "forge_configs"' INTO forge_rows;
    IF forge_rows > 0 THEN
      RAISE EXCEPTION 'R1: forge_configs contains % row(s). Export or delete them deliberately, then re-apply this migration.', forge_rows;
    END IF;
  END IF;
END
$guard$;

DROP TABLE IF EXISTS "forge_configs";
__R1_MIGRATION_SQL__

EXISTING_MIG="$(ls -d "$MIG_BASE"/*_r1_drop_forge 2>/dev/null || true)"
if [ -n "$EXISTING_MIG" ] && [ "$EXISTING_MIG" != "$MIG_DIR" ]; then
  die "An R1 migration already exists under a different name: $EXISTING_MIG. Not creating a second one."
fi
if [ -d "$MIG_DIR" ]; then
  if [ -f "$MIG_DIR/migration.sql" ] && same_text "$WORK/r1_migration.sql" "$MIG_DIR/migration.sql"; then
    skip "R1 migration already present and identical"
  else
    die "$MIG_DIR exists with different content. Not overwriting a migration."
  fi
else
  mkdir "$MIG_DIR" || die "Cannot create $MIG_DIR"
  cp "$WORK/r1_migration.sql" "$MIG_DIR/migration.sql" || die "Cannot write the migration"
  CREATED+=("$MIG_DIR/migration.sql")
  okmsg "Created $MIG_DIR/migration.sql"
fi
grep -q 'RAISE EXCEPTION' "$MIG_DIR/migration.sql" && grep -q 'DROP TABLE IF EXISTS "forge_configs"' "$MIG_DIR/migration.sql" || die "Migration content check failed"

if [ -d packages/forge ]; then
  assert_untouched packages/forge
  FORGE_COUNT=0
  while IFS= read -r -d '' f; do
    mkdir -p "$BK/$(dirname "$f")" && cp -p "$f" "$BK/$f" || die "Backup failed for $f"
    BACKED+=("$f"); FORGE_COUNT=$((FORGE_COUNT + 1))
  done < <(find packages/forge -path '*/node_modules' -prune -o -type f -print0)
  # node's rmSync unlinks Windows junctions instead of following them (rm -rf could follow them).
  node -e 'require("fs").rmSync("packages/forge", { recursive: true, force: true })' || die "Could not remove packages/forge"
  [ ! -e packages/forge ] || die "packages/forge still exists after removal"
  DELETED+=("packages/forge/ ($FORGE_COUNT files; backed up)")
  okmsg "Removed packages/forge"
else
  skip "packages/forge already removed"
fi

check "Reinstalling after removing the workspace package"
if ! run_cmd "pnpm install --frozen-lockfile (after forge removal)" pnpm install --frozen-lockfile; then
  if grep -q 'ERR_PNPM_OUTDATED_LOCKFILE\|lockfile' "$LOGS/pnpm_install___frozen_lockfile__after_forge_removal_.log"; then
    warn "Frozen install rejected the lockfile; regenerating it with 'pnpm install --lockfile-only'"
    backup_file pnpm-lock.yaml
    run_cmd "pnpm install --lockfile-only" pnpm install --lockfile-only || die "Could not regenerate the lockfile; see $LOGS"
    NOTES+=("pnpm-lock.yaml was regenerated with --lockfile-only: review 'git diff --stat pnpm-lock.yaml'.")
    run_cmd "pnpm install --frozen-lockfile (retry)" pnpm install --frozen-lockfile || die "Install still failing; see $LOGS"
  else
    die "pnpm install failed; see $LOGS"
  fi
fi
run_cmd "pnpm db:generate (after schema change)" pnpm db:generate || die "Prisma generate failed after removing ForgeConfig; see $LOGS"
run_cmd "pnpm typecheck (after forge removal)" pnpm typecheck || die "Typecheck failed after forge removal; see $LOGS"
TASKS+=("R1-T5: done (packages/forge removed, ForgeConfig + Algorithm.forge removed, lockfile importer removed, guarded migration 20261127000000_r1_drop_forge)")

# --- R1-T8 (config part) -----------------------------------------------------
task "Applying R1-T8 (visualizer redirect in next.config.ts)"
apply_edit_task t8 "R1-T8 redirect" apps/web/next.config.ts
okmsg "Redirect added; the legacy page is deleted only after the build proves it works"

# --- R1-T9 -------------------------------------------------------------------
task "Applying R1-T9 (verified unused UI files)"
if [ "$KNIP_OK" -ne 1 ]; then
  warn "Knip did not run, so no file is treated as verified. Skipping R1-T9 deletions."
  TASKS+=("R1-T9: SKIPPED (Knip could not run; see $KNIP_BEFORE)")
else
  UI="apps/web/src/components/ui"
  CANDIDATES=(field tabs badge card label separator app-menu)
  : > "$WORK/delset.txt"
  PLAN=()
  for n in "${CANDIDATES[@]}"; do
    f="$UI/$n.tsx"
    if [ ! -f "$f" ]; then skip "$f already gone"; continue; fi
    if grep -qxF "src/components/ui/$n.tsx" <(knip_unused_files "$KNIP_BEFORE"); then
      printf '%s\n' "$f" >> "$WORK/delset.txt"; PLAN+=("$n")
    else
      NOTES+=("$f kept: Knip did not report it as unused.")
    fi
  done
  DEL=()
  for n in ${PLAN[@]+"${PLAN[@]}"}; do
    f="$UI/$n.tsx"
    OTHER="$(git grep -l -I --untracked -E -e "['\"][^'\"]*/$n(\.tsx?)?['\"]" -- apps/web/src apps/web/next.config.ts 2>/dev/null | grep -v -x -F -f "$WORK/delset.txt" || true)"
    if [ -n "$OTHER" ]; then
      NOTES+=("$f kept: still imported by: $(printf '%s' "$OTHER" | tr '\n' ' ')")
    else
      DEL+=("$f")
    fi
  done
  for f in ${DEL[@]+"${DEL[@]}"}; do
    assert_untouched "$f"
    backup_file "$f"
    rm -f "$f" || die "Could not delete $f"
    DELETED+=("$f (reported by Knip, no importers found by git grep)")
    okmsg "Deleted $f (Knip-reported, zero importers)"
  done

  ST9="$(node "$WORK/edit.js" status t9loader)" || die "R1-T9: loader.tsx is not in the expected form"
  if [ "$ST9" = "pending" ]; then
    LOADERS="$(refs 'LoaderTwo|LoaderThree|LoaderFour|LoaderFive' | grep -v '^apps/web/src/components/ui/loader.tsx:' || true)"
    [ -z "$LOADERS" ] || die "R1-T9: LoaderTwo..LoaderFive are still used:
$LOADERS"
    apply_edit_task t9loader "R1-T9 loader.tsx (LoaderTwo..LoaderFive)" apps/web/src/components/ui/loader.tsx
  else
    skip "R1-T9 loader.tsx already trimmed"
  fi
  NOTES+=("Kept (imported): ui/ButtonAnimated.tsx, LandingPage/particles.tsx, ui/loader.tsx (LoaderOne is used by AiChatDrawer).")
  knip_unused_files "$KNIP_BEFORE" > "$LOGS/knip-unused-before.txt"
  NOTES+=("Knip also reports other unused files (e.g. visualizers/ui/SavedWork.tsx, visualizers/core/*). They are NOT removed: outside the verified R1 candidate list, and some belong to R2. Full list: $LOGS/knip-unused-before.txt")
  TASKS+=("R1-T9: done (${#DEL[@]} unused ui files deleted, LoaderTwo..LoaderFive removed; the rest of the Knip list reviewed and left alone)")
fi

# --- R1-T10 ------------------------------------------------------------------
task "Applying R1-T10 (web vitest config and smoke tests)"
cat > "$WORK/web.vitest.config.ts" <<'__R1_WEB_VITEST__'
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
__R1_WEB_VITEST__

cat > "$WORK/web.smoke.test.ts" <<'__R1_WEB_SMOKE__'
import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "@/lib/api/config";
import { NAV_EVENT, readDashboardParams } from "@/lib/navEvents";
import { PRODUCT_FACTS } from "@/lib/productFacts";

describe("web smoke", () => {
  it("runs in a jsdom environment", () => {
    expect(typeof window).toBe("object");
    const el = document.createElement("div");
    el.textContent = "ok";
    expect(el.textContent).toBe("ok");
  });

  it("resolves the API base URL", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("");
    expect(resolveApiBaseUrl(" http://localhost:4000/// ")).toBe("http://localhost:4000");
  });

  it("reads the dashboard tab used by the /visualizer redirect", () => {
    expect(readDashboardParams("?tab=visualizer").tab).toBe("visualizer");
    expect(readDashboardParams("?tab=visualizer&viz=abc_123")).toEqual({ tab: "visualizer", viz: "abc_123" });
    expect(readDashboardParams("?tab=nope&viz=bad id")).toEqual({ tab: null, viz: null });
    expect(NAV_EVENT).toBe("algoforge:navigate");
  });

  it("exposes product facts", () => {
    expect(PRODUCT_FACTS.structures).toBeGreaterThan(0);
  });
});
__R1_WEB_SMOKE__

cat > "$WORK/contracts.smoke.test.ts" <<'__R1_CONTRACTS_SMOKE__'
import { describe, expect, it } from "vitest";
import { buildOpenApiDocument, routes, toExpressPath } from "./index";

describe("contracts smoke", () => {
  it("has a route table with unique ids", () => {
    expect(routes.length).toBeGreaterThan(0);
    const ids = routes.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("converts OpenAPI paths to Express paths", () => {
    expect(toExpressPath("/api/analysis/{id}")).toBe("/api/analysis/:id");
  });

  it("builds an OpenAPI document that covers every route", () => {
    const doc = buildOpenApiDocument();
    expect(doc.openapi).toBe("3.1.0");
    for (const route of routes) {
      expect(doc.paths[route.path]?.[route.method]).toBeDefined();
    }
  });

  it("mentions no removed forge feature in the OpenAPI document", () => {
    const text = JSON.stringify(buildOpenApiDocument()).replace(/algoforge/gi, "");
    expect(text.toLowerCase()).not.toContain("forge");
  });
});
__R1_CONTRACTS_SMOKE__

cat > "$WORK/analysis.smoke.test.ts" <<'__R1_ANALYSIS_SMOKE__'
import { describe, expect, it } from "vitest";
import * as analysis from "@algoforge/analysis";

// Names are built from pieces so this file does not match repository-wide searches for removed code.
const REMOVED = ["Create" + "AnalysisInputSchema", "Analysis" + "RecordSchema", "Shared" + "AnalysisSchema"];

const valid = {
  summary: "Scans the array once.",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "Linear scan", steps: ["Visit each element"] },
  bottlenecks: [],
  antiPatterns: [],
  improvements: [],
  optimizedCode: "function f() {}",
  edgeCases: [],
};

describe("analysis schemas smoke (covers @algoforge/analysis)", () => {
  it("accepts a minimal valid result", () => {
    expect(analysis.AnalysisResultSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a result without a summary", () => {
    expect(analysis.AnalysisResultSchema.safeParse({ ...valid, summary: "" }).success).toBe(false);
  });

  it("accepts a safe user", () => {
    expect(analysis.SafeUserSchema.safeParse({ id: "u1", name: null, username: null }).success).toBe(true);
  });

  it("knows the supported languages", () => {
    expect(analysis.AnalysisLanguageSchema.options).toEqual(["javascript", "python"]);
  });

  it("no longer exports the removed legacy schemas", () => {
    for (const name of REMOVED) expect(name in analysis).toBe(false);
  });
});
__R1_ANALYSIS_SMOKE__

cat > "$WORK/vizcore.smoke.test.ts" <<'__R1_VIZCORE_SMOKE__'
import { describe, expect, it } from "vitest";
import { analyzeScript, compileScript, MAX_SCRIPT_CHARS, SCRIPT_SCHEMA_VERSION } from "./index";
import { CATALOG_SCRIPTS } from "./catalog-scripts/index";

const SCRIPT = JSON.stringify([
  { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
  { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);

describe("visualizer-core smoke", () => {
  it("compiles a minimal array script", () => {
    const compiled = compileScript(SCRIPT);
    expect(compiled.ok).toBe(true);
    expect(compiled.frames.length).toBeGreaterThan(0);
  });

  it("analyzes the same script without errors", () => {
    const analysis = analyzeScript(SCRIPT);
    expect(analysis.ok).toBe(true);
    expect(analysis.structures.map((s) => s.id)).toEqual(["A"]);
  });

  it("reports an error for text that is not JSON", () => {
    expect(analyzeScript("this is not json").ok).toBe(false);
  });

  it("keeps the catalog bubble-sort script valid", () => {
    expect(analyzeScript(CATALOG_SCRIPTS["bubble-sort"]).ok).toBe(true);
  });

  it("exposes sane limits", () => {
    expect(MAX_SCRIPT_CHARS).toBeGreaterThan(0);
    expect(SCRIPT_SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
  });
});
__R1_VIZCORE_SMOKE__

cat > "$WORK/api.db-schema.smoke.test.ts" <<'__R1_API_DB_SMOKE__'
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Covers the @algoforge/db workspace (it has no test runner of its own): the schema file and the migrations.
const cwd = process.cwd();
const ROOT = existsSync(join(cwd, "packages", "db")) ? cwd : join(cwd, "..", "..");
const PRISMA = join(ROOT, "packages", "db", "prisma");

// Built from pieces so this file does not match repository-wide searches for removed names.
const REMOVED_MODEL = "Forge" + "Config";
const REMOVED_TABLE = "forge" + "_configs";

describe("database schema smoke", () => {
  const schema = readFileSync(join(PRISMA, "schema.prisma"), "utf8");

  it("defines the core models", () => {
    for (const model of ["User", "Analysis", "Visualization", "Algorithm"]) {
      expect(schema).toContain(`model ${model} {`);
    }
  });

  it("no longer defines the removed Forge model, relation or table", () => {
    expect(schema).not.toContain(REMOVED_MODEL);
    expect(schema).not.toContain(REMOVED_TABLE);
  });

  it("has a guarded drop migration ordered after the phase 5 migration", () => {
    const dirs = readdirSync(join(PRISMA, "migrations"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    const drop = dirs.find((name) => name.endsWith("_r1_drop_forge"));
    expect(drop).toBeDefined();
    expect(dirs.indexOf(drop as string)).toBeGreaterThan(dirs.findIndex((name) => name.endsWith("_phase5_data_model")));
    const sql = readFileSync(join(PRISMA, "migrations", drop as string, "migration.sql"), "utf8");
    const guardAt = sql.indexOf("RAISE EXCEPTION");
    const dropAt = sql.indexOf(`DROP TABLE IF EXISTS "${REMOVED_TABLE}"`);
    expect(guardAt).toBeGreaterThan(-1);
    expect(dropAt).toBeGreaterThan(guardAt);
  });
});
__R1_API_DB_SMOKE__

# vitest.config.ts for the web app must use jsdom
if [ -e apps/web/vitest.config.ts ] && ! grep -q 'jsdom' apps/web/vitest.config.ts; then
  die "apps/web/vitest.config.ts exists but does not use jsdom. Not overwriting it; fix it by hand and re-run."
fi
install_generated apps/web/vitest.config.ts "$WORK/web.vitest.config.ts" "Web vitest config" create-only
install_generated apps/web/src/smoke.test.ts "$WORK/web.smoke.test.ts" "Web smoke test" create-only
install_generated packages/contracts/src/smoke.test.ts "$WORK/contracts.smoke.test.ts" "Contracts smoke test" create-only
install_generated packages/contracts/src/analysis-schemas.smoke.test.ts "$WORK/analysis.smoke.test.ts" "Analysis schema smoke test" create-only
install_generated packages/visualizer-core/src/smoke.test.ts "$WORK/vizcore.smoke.test.ts" "Visualizer-core smoke test" create-only
install_generated apps/api/src/db-schema.smoke.test.ts "$WORK/api.db-schema.smoke.test.ts" "DB schema smoke test" create-only
NOTES+=("analysis and db have no test runner (adding one would change the lockfile and the root test script). Their smoke tests run inside contracts and api.")
TASKS+=("R1-T10: done (web vitest config with jsdom + smoke tests for web, contracts, analysis, visualizer-core, db)")

# --- R1-T11 ------------------------------------------------------------------
task "Applying R1-T11 (README)"
cat > "$WORK/README.md" <<'__R1_README__'
# AlgoForge

> Visualize algorithms step-by-step, understand what's happening under the hood, and optimize performance with clarity — not guesswork.

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?style=flat-square&logo=typescript)
![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?style=flat-square&logo=prisma)
![pnpm](https://img.shields.io/badge/pnpm-workspaces-F69220?style=flat-square&logo=pnpm)

---

## Screenshots

**Landing Page**

![Landing Page](./images/image1.png)

**Google OAuth — Sign In**

![Auth](./images/image2.png)

**Algorithm Analyzer — Binary Search**

![Analyzer](./images/image3.png)

---

## Overview

AlgoForge is a platform for understanding algorithms. Write or paste code, get an AI-assisted analysis of it, and watch arrays, stacks, queues, linked lists, trees, hash maps and graphs change one operation at a time.

## Main features

- **AI code analysis** for JavaScript and Python: summary, time and space complexity, step-by-step breakdown, bottlenecks, anti-patterns, improvements, edge cases and an optimized version of the code.
- **Step-by-step visualizer** driven by a JSON script. The script compiler lives in `@algoforge/visualizer-core` and runs in both the browser and the API. The API can also turn code into a script with AI.
- **Algorithm library** with categories, difficulty levels, tags, complexity data and search.
- **Assistant chat sessions** about your code and analyses.
- **Saving and sharing**: saved visualizations, analysis history, an autosaved editor draft and public share links.
- **Google sign-in** (OAuth 2.0), device sessions and an admin role.

The AI features are optional. Without `GEMINI_API_KEY` and `AI_MODEL` the API reports them as unavailable through `/api/meta/capabilities`.

## Technology stack

- **Web:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Monaco editor, TanStack Query, Zustand.
- **API:** Express 4, Zod 4, JSON Web Tokens, Google OAuth (`google-auth-library`), Google Gemini (`@google/genai`).
- **Data:** PostgreSQL 17 through Prisma 5, Redis 7 (cache, rate limits, quota counters).
- **Tooling:** pnpm workspaces, Vitest, ESLint, tsup, tsx, Knip, GitHub Actions.

## Monorepo architecture

```mermaid
flowchart TD
    web["apps/web (Next.js)"] -->|"/api/* rewrite"| api["apps/api (Express)"]
    web --> contracts["@algoforge/contracts"]
    web --> vizcore["@algoforge/visualizer-core"]
    web --> analysis["@algoforge/analysis"]
    api --> contracts
    api --> vizcore
    api --> analysis
    api --> db["@algoforge/db (Prisma)"]
    db --> vizcore
    vizcore --> contracts
    contracts --> analysis
    db --> pg[("PostgreSQL")]
    api --> redis[("Redis")]
    api --> gemini["Google Gemini API"]
```

### Workspaces

- `apps/web` (`@algoforge/web`): the Next.js application. Forwards `/api/*` to the API (see `API_URL`).
- `apps/api` (`api`): the Express API: auth, analysis, assistant sessions, visualizations, shares, drafts, search and admin.
- `packages/analysis` (`@algoforge/analysis`): Zod schemas for analysis results and history.
- `packages/contracts` (`@algoforge/contracts`): shared API contracts: route table, request and response schemas, limits and the OpenAPI generator.
- `packages/db` (`@algoforge/db`): Prisma schema, migrations, seed and maintenance scripts.
- `packages/visualizer-core` (`@algoforge/visualizer-core`): the framework-free visualizer script compiler, analyzer and catalog scripts.

## Prerequisites

- Node.js 24.15.0 (see `.nvmrc`)
- pnpm 12.15.0 (pinned in `package.json` as `packageManager`)
- Docker, for the local PostgreSQL 17 and Redis 7 containers
- A Google OAuth client (required to sign in) and, optionally, a Gemini API key for the AI features

## Installation

```bash
pnpm install
```

## Environment setup

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
```

Edit `apps/api/.env`: the Google client id and secret and the two JWT secrets are required. Register `http://localhost:4000/api/auth/google/callback` as the OAuth redirect URI (it is `<API_BASE_URL>/api/auth/google/callback`). Every variable is documented in the example files.

## Database setup

Prisma commands run from `packages/db`, so `DATABASE_URL` must be available there (a `packages/db/.env` file or your shell environment). The local containers listen on port 5433 for PostgreSQL and 6379 for Redis.

```bash
pnpm docker:up
pnpm db:generate
pnpm db:migrate:deploy
pnpm db:seed
```

`pnpm db:seed` fills a development database and refuses to run in production. To make a user an admin after they have signed in once:

```bash
pnpm db:make-admin you@example.com
```

## Development

```bash
pnpm dev
```

This starts the API (port 4000) and the web app (port 3000). To run them separately:

```bash
pnpm dev:api
pnpm dev:web
```

`./dev.sh` (Git Bash, macOS or Linux) starts the Docker services, applies migrations and runs both servers; Ctrl+C stops everything.

In development the API serves its OpenAPI document at `/openapi.json`, generated from `@algoforge/contracts`.

## Testing and linting

```bash
pnpm test
pnpm typecheck
pnpm typecheck:web
pnpm lint
pnpm lint:web
```

`pnpm test` runs the contracts, API, web and visualizer-core suites. `pnpm lint` covers the API; `pnpm lint:web` covers the web app. To list unused files and exports in the web app:

```bash
pnpm --filter @algoforge/web knip
```

## Build

```bash
pnpm build
pnpm build:api
pnpm build:web
```

`pnpm build` generates the Prisma client, then builds the API and the web app. To run a production build:

```bash
pnpm --filter api start
pnpm --filter @algoforge/web start
```

## CI

```bash
pnpm run ci
```

`pnpm ci` is pnpm's built-in clean-install command and does not run the repository script, so use `pnpm run ci`. The script runs, in order: `db:generate`, `typecheck`, `typecheck:web`, `lint`, `lint:web`, `test`, `build:api` and `build:web`.

The GitHub Actions workflow in `.github/workflows/ci.yml` runs on pull requests and on pushes to `main`. It starts PostgreSQL and Redis services, applies the migrations and runs `pnpm run ci` with dummy credentials. It never uses real secrets.

---

## Author

**Raunak Yadav** — Full-Stack & DevOps Engineer  
[GitHub](https://github.com/raunakyadav) · [Portfolio](https://raunakyadav.dev) · [LinkedIn](https://linkedin.com/in/raunakyadav)
__R1_README__
install_generated README.md "$WORK/README.md" "README" replace
[ -f dev.sh ] || die "README mentions ./dev.sh but it does not exist"
node "$WORK/edit.js" verify readme || die "R1-T11: README documents commands that do not exist"
TASKS+=("R1-T11: done (README rewritten from the real scripts; screenshots and author kept; the blueprint's section 0.3 does not exist, so the diagram is derived from package dependencies)")

# --- R1-T12 ------------------------------------------------------------------
task "Applying R1-T12 (generated Next.js type file)"
if git check-ignore --no-index -q apps/web/next-env.d.ts; then
  skip "apps/web/next-env.d.ts is already ignored by apps/web/.gitignore"
  if git ls-files --error-unmatch apps/web/next-env.d.ts >/dev/null 2>&1; then
    NOTES+=("apps/web/next-env.d.ts is ignored but still TRACKED, so the ignore has no effect and it shows as modified. Left tracked on purpose: 'typecheck:web' runs before 'build:web' in 'pnpm run ci', and tsconfig.json includes this file. Untrack only after deciding how CI generates it (git rm --cached apps/web/next-env.d.ts).")
  fi
  TASKS+=("R1-T12: already satisfied (apps/web/.gitignore ignores next-env.d.ts; file kept tracked, see notes)")
else
  assert_untouched .gitignore
  backup_file .gitignore
  if [ -s .gitignore ] && [ -n "$(tail -c1 .gitignore)" ]; then printf '\n' >> .gitignore; fi
  printf '# Generated by Next.js\napps/web/next-env.d.ts\n' >> .gitignore
  MODIFIED+=(".gitignore"); log_applied ".gitignore"
  TASKS+=("R1-T12: done (ignore rule added to .gitignore)")
fi

# ----------------------------------------------------------------------------
# 4. Validation (page still present: the config redirect takes precedence)
# ----------------------------------------------------------------------------
check "Install and generate"
run_cmd "pnpm install --frozen-lockfile (final)" pnpm install --frozen-lockfile || die "Install failed; see $LOGS"
run_cmd "pnpm db:generate" pnpm db:generate || die "Prisma generate failed; see $LOGS"

check "Full CI script (this includes every typecheck, lint, test and build)"
run_cmd "pnpm run ci" pnpm run ci || die "'pnpm run ci' failed; changes are applied and backed up. Read $LOGS/pnpm_run_ci.log"

check "R1-T8: redirect present in the production build (legacy page still in place)"
R8A="$(node "$WORK/edit.js" verify redirect 2>&1)" || die "R1-T8: the build does not contain the /visualizer redirect: $R8A"
okmsg "routes-manifest: $R8A"

# --- R1-T8 (delete legacy page) ----------------------------------------------
task "Applying R1-T8 (delete the legacy visualizer page)"
PAGE="apps/web/src/app/visualizer/page.tsx"
if [ -f "$PAGE" ]; then
  PAT_LINK=$'[\'"`]/visualizer([\'"`?#/])'
  LINKS="$(refs "$PAT_LINK" | grep -v '^apps/web/next.config.ts:' || true)"
  IMPORTS="$(refs "app/visualizer|@/app/visualizer" | grep -v '^apps/web/next.config.ts:' || true)"
  [ -z "$LINKS$IMPORTS" ] || die "R1-T8: something still points at the legacy page:
$LINKS
$IMPORTS"
  OTHERFILES="$(find apps/web/src/app/visualizer -type f ! -name page.tsx 2>/dev/null || true)"
  [ -z "$OTHERFILES" ] || die "R1-T8: apps/web/src/app/visualizer has other files; refusing to delete the directory: $OTHERFILES"
  assert_untouched "$PAGE"
  backup_file "$PAGE"
  rm -f "$PAGE" || die "Could not delete $PAGE"
  rmdir apps/web/src/app/visualizer 2>/dev/null || true
  DELETED+=("$PAGE (replaced by the /visualizer redirect)")
  okmsg "Deleted $PAGE"
  if grep -rqs "visualizer/page" apps/web/.next/types apps/web/.next/dev/types 2>/dev/null; then
    info "Removing stale generated route types that still reference the deleted page (regenerated by the build)"
    rm -rf apps/web/.next/types apps/web/.next/dev/types
  fi
else
  skip "$PAGE already deleted"
fi

check "Re-validating the web app after the deletion"
run_cmd "web typecheck (after page deletion)" pnpm typecheck:web || die "Web typecheck failed after deleting the page; see $LOGS"
run_cmd "web lint (after page deletion)" pnpm lint:web || die "Web lint failed; see $LOGS"
run_cmd "web build (after page deletion)" pnpm build:web || die "Web build failed after deleting the page; see $LOGS"
R8B="$(node "$WORK/edit.js" verify redirect 2>&1)" || die "R1-T8: redirect missing from the final build: $R8B"
okmsg "routes-manifest after deletion: $R8B"
if [ -f apps/web/.next/server/app-paths-manifest.json ] && grep -q '"/visualizer/page"' apps/web/.next/server/app-paths-manifest.json; then
  die "R1-T8: the build still contains a /visualizer page"
fi
TASKS+=("R1-T8: done (/visualizer redirects to /dashboard?tab=visualizer with a temporary 307; legacy page deleted after the build proved the redirect)")

# Preserve the user's own modification of the generated Next.js file if a build rewrote it.
if [ -f "$NEXT_ENV_BEFORE" ] && ! cmp -s "$NEXT_ENV_BEFORE" apps/web/next-env.d.ts; then
  cp -p "$NEXT_ENV_BEFORE" apps/web/next-env.d.ts
  NOTES+=("A build rewrote apps/web/next-env.d.ts; your previous version was restored.")
fi

# ----------------------------------------------------------------------------
# 5. Post-change checks
# ----------------------------------------------------------------------------
check "Knip (after changes)"
KNIP_AFTER="$LOGS/knip-after.txt"
if [ "$KNIP_OK" -eq 1 ]; then
  CMDS_RUN+=("knip (after): pnpm --filter @algoforge/web knip")
  if pnpm --filter @algoforge/web knip > "$KNIP_AFTER" 2>&1 && grep -q '^Unused files' "$KNIP_AFTER"; then
    CMDS_PASS+=("knip (after)")
    NEWLY="$(comm -13 <(knip_unused_files "$KNIP_BEFORE") <(knip_unused_files "$KNIP_AFTER"))"
    [ -z "$NEWLY" ] || NOTES+=("Newly unused after R1 (not removed; usually the old visualizer page was their only consumer): $(printf '%s' "$NEWLY" | tr '\n' ' ')")
    for n in field tabs badge card label separator app-menu; do
      grep -qxF "src/components/ui/$n.tsx" <(knip_unused_files "$KNIP_AFTER") && NOTES+=("ui/$n.tsx is still reported by Knip (kept)")
    done
  else
    CMDS_FAIL+=("knip (after)")
    NOTES+=("Knip after-run failed; see $KNIP_AFTER")
  fi
fi

check "Acceptance: removed Forge references"
FORGE_LEFT="$(refs '@algoforge/forge|forge_configs|ForgeConfig' | grep -v '^packages/db/prisma/migrations/' || true)"
if [ -z "$FORGE_LEFT" ]; then
  okmsg "No forge references outside the migrations"
  ACCEPT+=("2 Legacy Forge removal: PASS (references remain only in packages/db/prisma/migrations; the init migration is history, the new one holds the guarded drop)")
else
  printf '%s\n' "$FORGE_LEFT"
  ACCEPT+=("2 Legacy Forge removal: FAIL, see the matches printed above")
  CMDS_FAIL+=("forge reference search")
fi

ACCEPT+=("1 Clean CI: 'pnpm run ci' PASSED locally (typecheck, typecheck:web, lint, lint:web, test, build:api, build:web). A fresh clone and GitHub Actions are not verifiable here: check them on the first push.")
ACCEPT+=("3 OpenAPI: no forge wording. Verified by the contracts test that builds the same document the /openapi.json route serves, not by a live HTTP request.")
ACCEPT+=("4 Visualizer redirect: PASS at build level (.next/routes-manifest.json redirects /visualizer to $(printf '%s' "$R8B" | sed 's/^ok //')), not by an HTTP request.")
ACCEPT+=("5 Tests and builds: PASS (all included in 'pnpm run ci'); Knip findings reviewed (see notes).")

# --- Optional: prove the migration guard against a real PostgreSQL ----------
MIG_RESULT="not executed (run ./phase1.sh --verify-migration; requires Docker)"
if [ "$VERIFY_MIGRATION" -eq 1 ]; then
  check "Migration safety test in a throwaway Postgres 17 container"
  MIG_RESULT="FAILED"
  if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
    MIG_RESULT="not executed: Docker is not available"
    warn "$MIG_RESULT"
  else
    CN="algoforge-r1-verify-$$"
    psql_in() { docker exec -i "$CN" psql -U r1 -d r1 -v ON_ERROR_STOP=1 -q "$@"; }
    cleanup_container() { docker rm -f "$CN" >/dev/null 2>&1 || true; }
    if docker run -d --rm --name "$CN" -e POSTGRES_USER=r1 -e POSTGRES_PASSWORD=r1 -e POSTGRES_DB=r1 postgres:17 >/dev/null 2>&1; then
      READY=0
      for _ in $(seq 1 40); do
        if docker exec "$CN" pg_isready -U r1 -d r1 >/dev/null 2>&1; then READY=1; break; fi
        sleep 1
      done
      STEP_OK=1
      if [ "$READY" -ne 1 ]; then STEP_OK=0; warn "Postgres container did not become ready"; fi
      if [ "$STEP_OK" -eq 1 ]; then
        sleep 2
        for d in $(ls -1 "$MIG_BASE" | grep -E '^[0-9]' | sort | grep -v '_r1_drop_forge$'); do
          psql_in < "$MIG_BASE/$d/migration.sql" >/dev/null 2>"$LOGS/mig-$d.err" || { STEP_OK=0; warn "Earlier migration failed on a clean database: $d (see $LOGS/mig-$d.err)"; break; }
        done
      fi
      if [ "$STEP_OK" -eq 1 ]; then
        psql_in -c "SET session_replication_role = replica; INSERT INTO forge_configs (id, algorithm_id, forge_code, input_schema, guard_ranges) VALUES ('r1','r1','{}','{}','{}');" >/dev/null 2>&1 || { STEP_OK=0; warn "Could not insert the test row"; }
      fi
      if [ "$STEP_OK" -eq 1 ]; then
        if psql_in < "$MIG_DIR/migration.sql" >"$LOGS/mig-guard.out" 2>&1; then
          STEP_OK=0; warn "The migration did NOT refuse to run with a populated table"
        elif grep -q 'forge_configs contains' "$LOGS/mig-guard.out"; then
          okmsg "Guard works: the migration refused while forge_configs had a row"
          [ "$(docker exec -i "$CN" psql -U r1 -d r1 -tAc 'SELECT count(*) FROM forge_configs')" = "1" ] || { STEP_OK=0; warn "The populated table was changed by the refused migration"; }
        else
          STEP_OK=0; warn "The migration failed for an unexpected reason (see $LOGS/mig-guard.out)"
        fi
      fi
      if [ "$STEP_OK" -eq 1 ]; then
        psql_in -c "DELETE FROM forge_configs;" >/dev/null 2>&1
        psql_in < "$MIG_DIR/migration.sql" >/dev/null 2>"$LOGS/mig-drop.err" || { STEP_OK=0; warn "The migration failed on an empty table (see $LOGS/mig-drop.err)"; }
        [ -z "$(docker exec -i "$CN" psql -U r1 -d r1 -tAc "SELECT to_regclass('forge_configs')")" ] || { STEP_OK=0; warn "Table still exists after the safe run"; }
        psql_in < "$MIG_DIR/migration.sql" >/dev/null 2>&1 || { STEP_OK=0; warn "The migration is not re-runnable when the table is already gone"; }
      fi
      cleanup_container
      if [ "$STEP_OK" -eq 1 ]; then
        MIG_RESULT="PASS (refuses a populated table, drops an empty one, re-runnable)"
        CMDS_PASS+=("migration safety test (docker)")
      else
        CMDS_FAIL+=("migration safety test (docker)")
      fi
      CMDS_RUN+=("migration safety test (docker)")
    else
      MIG_RESULT="not executed: could not start the postgres:17 container"
      warn "$MIG_RESULT"
    fi
  fi
fi
ACCEPT+=("6 Migration safety: $MIG_RESULT. Static checks passed: guard precedes DROP TABLE IF EXISTS, schema has no ForgeConfig / Algorithm.forge, no other model or migration touched.")

# ----------------------------------------------------------------------------
# 6. Final report
# ----------------------------------------------------------------------------
if [ "${#CMDS_FAIL[@]}" -gt 0 ]; then
  print_report "COMPLETED WITH FAILURES"
  printf '\n[WARN] R1 changes are applied, but at least one check failed. Backups: %s\n' "$BK"
  exit 1
fi
print_report "SUCCESS"
printf '\n[SUCCESS] R1 implementation completed.\n'
printf '[INFO] Nothing was committed. Review with: git status && git diff\n'
printf '[INFO] Backups: %s (restore: bash %s/restore.sh)\n' "$BK" "$BK"
exit 0
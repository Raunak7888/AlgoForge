#!/usr/bin/env bash
# fix7.sh - R7 follow-up: four small fixes. Exact edits, backups, no git writes.
set -Eeuo pipefail
[ -f pnpm-workspace.yaml ] || { echo "Run this from the repo root." >&2; exit 1; }
command -v node >/dev/null || { echo "node is missing." >&2; exit 1; }

BACKUP=".r7-backup/fix-$(date +%Y%m%d-%H%M%S)"
def() { IFS= read -r -d '' "$1" || true; }

replace() {
  local file="$1"
  [ -f "$file" ] || { echo "Missing file: $file" >&2; exit 1; }
  OLD="${OLD%$'\n'}"
  NEW="${NEW%$'\n'}"
  FILE="$file" OLD="$OLD" NEW="$NEW" BACKUP="$BACKUP" node -e '
const fs = require("fs"), path = require("path");
const f = process.env.FILE;
const raw = fs.readFileSync(f, "utf8");
const crlf = raw.includes("\r\n");
const text = crlf ? raw.replace(/\r\n/g, "\n") : raw;
const o = process.env.OLD, n = process.env.NEW;
if (!text.includes(o) && text.includes(n)) { console.log("  skip   " + f + " (already applied)"); process.exit(0); }
const parts = text.split(o);
if (parts.length !== 2) { console.error("  FAIL   " + f + ": expected block found " + (parts.length - 1) + " times"); process.exit(2); }
const b = path.join(process.env.BACKUP, f);
fs.mkdirSync(path.dirname(b), { recursive: true });
fs.copyFileSync(f, b);
const out = parts[0] + n + parts[1];
fs.writeFileSync(f, crlf ? out.replace(/\n/g, "\r\n") : out);
console.log("  edit   " + f);
' || { echo "Stopped: $file does not match what I expected. Nothing was guessed." >&2; exit 1; }
}

echo "== Edits"

# 1. Dead abort line after the new early return.
def OLD <<'__END__'
        abort.current?.abort();
        const ctl = new AbortController();
__END__
def NEW <<'__END__'
        const ctl = new AbortController();
__END__
replace apps/web/src/lib/workspace/VisualizerApi.ts

# 2. A record without stored code must not blank the editor.
def OLD <<'__END__'
      codes: { ...s.codes, [a.language]: a.code },
      lastOpenedId: a.id,
__END__
def NEW <<'__END__'
      codes: a.code === "" ? s.codes : { ...s.codes, [a.language]: a.code },
      lastOpenedId: a.id,
__END__
replace apps/web/src/lib/workspace/store.ts

# 3. The migration test must read statements, not the rollback notes in comments.
def OLD <<'__END__'
    const sql = readFileSync(join(prisma, "migrations", migrationDir as string, "migration.sql"), "utf8");
__END__
def NEW <<'__END__'
    // The header comments quote the rollback statements. Only the real statements are checked.
    const sql = readFileSync(join(prisma, "migrations", migrationDir as string, "migration.sql"), "utf8")
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
__END__
replace apps/api/src/analysis-link.schema.test.ts

# 4. Unused lint directive.
def OLD <<'__END__'
    }, [open, prefill]); // eslint-disable-line react-hooks/exhaustive-deps
__END__
def NEW <<'__END__'
    }, [open, prefill]);
__END__
replace apps/web/src/components/DashBoard/AiChatDrawer.tsx

# ---------------------------------------------------------------- checks
RESULTS=()
FAILED=0
run_check() {
  local name="$1"; shift
  echo "== $name"
  set +e
  "$@"
  local code=$?
  set -e
  RESULTS+=("$(printf '%-30s exit %s' "$name" "$code")")
  [ "$code" -eq 0 ] || FAILED=1
}

run_check "typecheck web"   pnpm typecheck:web
run_check "typecheck api"   pnpm --filter api typecheck
run_check "lint web"        pnpm lint:web
run_check "lint api"        pnpm lint
run_check "test all"        pnpm test

echo
echo "== Result (real exit codes)"
for line in "${RESULTS[@]}"; do echo "  $line"; done
echo "Backups: $BACKUP"
[ "$FAILED" -eq 0 ] || { echo "Some checks failed. Read the output above."; exit 1; }
echo "All checks passed."
#!/usr/bin/env bash
# remove-mark-step3.sh
# Run from the repo root. Backs up every file it changes.

set -euo pipefail

W="apps/web/src/components/visualizers"
C="packages/visualizer-core/src"
BK=".mark-backup"

AE="$C/array/arrayEngine.ts"
LS="$W/linkedlist/ListStage.tsx"
TS="$W/tree/TreeStage.tsx"

for f in "$AE" "$LS" "$TS"; do
  [ -f "$f" ] || { echo "Missing: $f"; exit 1; }
done

mkdir -p "$BK"
cp "$AE" "$BK/arrayEngine.ts"
cp "$LS" "$BK/ListStage.tsx"
cp "$TS" "$BK/TreeStage.tsx"
echo "Backup saved in $BK/"

python - "$AE" "$LS" "$TS" <<'EOF'
import re, sys

ae, ls, ts = sys.argv[1:4]

def load(p):
    return open(p, encoding="utf-8").read()

def save(p, s):
    open(p, "w", encoding="utf-8").write(s)

# ---------- array engine ----------
s = load(ae)
orig = s

s = s.replace("pointers: [{ name: DEFAULT_MARK, index: 0 }],", "pointers: [],")

s = re.sub(
    r"s\.pointers\.length === 1 &&\s*s\.pointers\[0\]\.name === DEFAULT_MARK &&\s*s\.pointers\[0\]\.index === 0",
    "s.pointers.length === 0",
    s,
)

s = re.sub(
    r"const extraMarks = s\.pointers\.filter\(\s*\(p\) => p\.name !== DEFAULT_MARK,?\s*\)\.length;",
    "const extraMarks = s.pointers.length;",
    s,
)

s = s.replace("`${extraMarks} extra Mark(s) were deleted and `", "`${extraMarks} Mark(s) were deleted. `")
s = s.replace("`Mark ${DEFAULT_MARK} returned to index 0.`", "`The stage is empty.`")

if s == orig:
    print("Array: nothing changed (already done?)")
else:
    save(ae, s)
    left = s.count("pointers: [{ name: DEFAULT_MARK")
    print("Array: done." + (" WARNING: default pointer still found, check by hand." if left else ""))

# ---------- linked list ----------
s = load(ls)
orig = s
out = []
for line in s.split("\n"):
    if 'Pill name="cursor"' in line and "<div hidden>" not in line:
        line = line.replace('<Pill name="cursor"', '<div hidden><Pill name="cursor"', 1)
        line = line.replace("out={ptr.cursorOut} />}", "out={ptr.cursorOut} /></div>}", 1)
    if "{data.cursor >= n && n > 0 && (" in line and "false &&" not in line:
        line = line.replace("{data.cursor >= n && n > 0 && (", "{false && data.cursor >= n && n > 0 && (", 1)
    if "index cursor</span>" in line:
        continue  # drop the legend line
    out.append(line)
s = "\n".join(out)
if s == orig:
    print("List: nothing changed (already done?)")
else:
    save(ls, s)
    print("List: done.")

# ---------- tree legend ----------
s = load(ts)
old = '<span><span style={{ color: INK.green }}>⚑ P</span> default mark, <span style={{ color: INK.purple }}>⚑</span> named mark</span>'
new = '<span><span style={{ color: INK.purple }}>⚑</span> named mark</span>'
if new in s:
    print("Tree legend: already done.")
elif old in s:
    save(ts, s.replace(old, new, 1))
    print("Tree legend: done.")
else:
    print("Tree legend: text not found, edit by hand.")
EOF

echo ""
echo "##### Leftovers (look for P in legends or tests)"
grep -rnE "default mark|Mark P|DEFAULT_MARK" "$W" "$C" 2>/dev/null \
  | grep -vE "opMeta\.generated|node_modules" | head -40 || true

echo ""
echo "Done. Now check types and tests:"
echo "  cd apps/web && npx tsc --noEmit"
echo "  cd ../.. && pnpm -r test"
echo "To undo:"
echo "  cp $BK/arrayEngine.ts $AE"
echo "  cp $BK/ListStage.tsx $LS"
echo "  cp $BK/TreeStage.tsx $TS"
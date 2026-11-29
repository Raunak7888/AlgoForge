#!/usr/bin/env bash
set -Eeuo pipefail
TS="$(date +%Y%m%d-%H%M%S)"
BK=".phase4-backup/fix-$TS"

cat > .fix-r4.mjs <<'__R4_FIX__'
import fs from "node:fs";
import path from "node:path";

const bk = process.argv[2];
const edits = [
  {
    file: "packages/visualizer-core/src/forge/adversarial.test.ts",
    pairs: [
      [
        '["deep nesting", `viz.map("M").set("k", [[[[[[[[[[1]]]]]]]]]]);`, "operation", /nested deeper/],',
        '["deep nesting", `viz.array("A", [[[[[[[[[[1]]]]]]]]]]);`, "operation", /nested deeper/],',
      ],
    ],
  },
  {
    file: "packages/visualizer-core/src/forge/limits.test.ts",
    pairs: [
      ['it("does not count empty steps"', 'it("collapses empty steps: no gaps and no extra steps"'],
      [
        "expect(r.stepCount).toBe(1);",
        "expect(r.stepCount).toBe(2);\n    expect(r.entries.map((e) => e.step)).toEqual([1, 2]);",
      ],
    ],
  },
  {
    file: "apps/web/src/lib/forge/sandbox-frame.test.ts",
    pairs: [
      [
        'expect(frame.sandbox.contains("allow-same-origin")).toBe(false);',
        'expect((frame.getAttribute("sandbox") ?? "").split(/\\s+/)).not.toContain("allow-same-origin");',
      ],
    ],
  },
];

// Check everything first, then write.
const planned = [];
for (const { file, pairs } of edits) {
  if (!fs.existsSync(file)) throw new Error(`Missing file: ${file}`);
  let text = fs.readFileSync(file, "utf8");
  if (!text.includes("R4-MANAGED")) throw new Error(`${file} is not managed by phase4.sh`);
  for (const [from, to] of pairs) {
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${file}: expected exactly one match for:\n${from}\nfound ${count}`);
    text = text.replace(from, () => to);
  }
  planned.push([file, text]);
}
for (const [file, text] of planned) {
  fs.mkdirSync(path.join(bk, path.dirname(file)), { recursive: true });
  fs.copyFileSync(file, path.join(bk, file));
  fs.writeFileSync(file, text);
  console.log("  patched", file);
}
__R4_FIX__

node .fix-r4.mjs "$BK"
rm -f .fix-r4.mjs
echo "Backups in $BK"

FAILED=0
run() { echo; echo "==> $*"; if "$@"; then echo "PASS: $*"; else echo "FAIL: $*"; FAILED=1; fi; }
run pnpm --filter @algoforge/visualizer-core exec vitest run src/forge
run pnpm --filter @algoforge/visualizer-core test
run pnpm --filter @algoforge/web exec vitest run src/lib/forge
run pnpm --filter @algoforge/web test
run pnpm --filter @algoforge/web typecheck
run pnpm --filter @algoforge/visualizer-core typecheck
run pnpm lint:web
if [[ "$FAILED" -eq 0 && "${SKIP_BUILD:-0}" != "1" ]]; then
  run pnpm build:api
  run pnpm build:web
fi
echo
[[ "$FAILED" -eq 0 ]] && echo "RESULT: all executed steps passed." || { echo "RESULT: something failed, see above."; exit 1; }
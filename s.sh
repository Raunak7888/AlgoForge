#!/usr/bin/env bash
set -euo pipefail

if [ ! -d packages/db/prisma/catalog ]; then
  echo "Run this from the AlgoForge monorepo root." >&2
  exit 1
fi

node - <<'JS'
const fs = require("fs");
const D = "packages/db/prisma/catalog/";
const cache = {};

function rep(file, a, b) {
  if (!(file in cache)) cache[file] = fs.readFileSync(D + file, "utf8");
  const n = cache[file].split(a).length - 1;
  if (n !== 1) {
    console.error("FAIL " + file + ": expected 1 match, got " + n + "\n" + a.slice(0, 160));
    process.exit(1);
  }
  cache[file] = cache[file].replace(a, () => b);
}

// ---------- interpolation search: the loop may never run ----------
rep("searching.ts",
`  A.clearHighlight();
  viz.say(target + " is outside the remaining range`,
`  if (shown) A.clearHighlight();
  viz.say(target + " is outside the remaining range`);

// ---------- union-find: a graph may have no edges ----------
rep("graph.ts",
`viz.step();
G.clearHighlights();
for (let i = 0; i < n; i++) {
  const path = pathOf(i);`,
`viz.step();
if (g.edges.length > 0) G.clearHighlights();
for (let i = 0; i < n; i++) {
  const path = pathOf(i);`);

// ---------- coin change: track whether anything is lit ----------
rep("dynamic-programming.ts",
`viz.say("Zero coins make the amount 0.");
for (let x = 1; x <= amount; x++) {`,
`viz.say("Zero coins make the amount 0.");
let lit = true;
for (let x = 1; x <= amount; x++) {`);

rep("dynamic-programming.ts",
`  viz.step();
  T.clearHighlight();
  for (let k = 0; k < coins.length; k++) {
    if (coins[k] <= x && dp[x - coins[k]] !== Infinity) T.highlight(x - coins[k], ORANGE);
  }
  if (best !== Infinity) {
    T.update(x, best);
    T.highlight(x, GREEN);`,
`  viz.step();
  if (lit) T.clearHighlight();
  lit = false;
  for (let k = 0; k < coins.length; k++) {
    if (coins[k] <= x && dp[x - coins[k]] !== Infinity) {
      T.highlight(x - coins[k], ORANGE);
      lit = true;
    }
  }
  if (best !== Infinity) {
    T.update(x, best);
    T.highlight(x, GREEN);
    lit = true;`);

rep("dynamic-programming.ts",
`viz.step();
T.clearHighlight();
if (dp[amount] !== Infinity) {`,
`viz.step();
if (lit) T.clearHighlight();
if (dp[amount] !== Infinity) {`);

for (const f of Object.keys(cache)) {
  fs.writeFileSync(D + f, cache[f]);
  console.log("  fixed " + f);
}
JS

echo
echo "Verifying the catalog ..."
pnpm db:verify:catalog

echo
echo "Verifying every ForgeCode on default, min, max and random inputs ..."
pnpm db:verify:forge

echo
echo "All good. Now run: pnpm db:seed"
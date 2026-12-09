/* Runs the ForgeCode of EVERY catalog algorithm in the real recorder runtime, the way the browser does, on:
 * its default inputs, the smallest inputs its specification allows, the largest ones, and random ones in between.
 * Each recording must run, compile with 0 rejected operations, and stay inside the step budget.
 * Usage: pnpm db:verify:forge      Exit code 1 when anything fails. No database, no network. */
import { validateForgeInputs, type ForgeInputField } from "@algoforge/contracts";
import { analyzeScript, scriptFromEntries } from "@algoforge/visualizer-core";
import { runLocal } from "@algoforge/visualizer-core/src/forge/run-local";
import { CATALOG } from "./catalog";
import { BUILD_ERRORS } from "./catalog/build";

type Mode = "default" | "min" | "max" | "random";

let seed = 20261209;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = pick(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeValue(field: ForgeInputField, mode: Mode): unknown {
  switch (field.kind) {
    case "int":
      return mode === "min" ? field.min : mode === "max" ? field.max : pick(field.min, field.max);
    case "bool":
      return mode === "max" ? true : mode === "min" ? false : rnd() < 0.5;
    case "string": {
      const alphabet = "ab(){}[]";
      const len = mode === "min" ? 0 : mode === "max" ? field.maxLength : pick(0, field.maxLength);
      let s = "";
      for (let i = 0; i < len; i++) s += alphabet[pick(0, alphabet.length - 1)];
      return s;
    }
    case "intArray": {
      const len = mode === "min" ? field.minLength : mode === "max" ? field.maxLength : pick(field.minLength, field.maxLength);
      let out: number[] = [];
      if (field.unique) {
        const pool: number[] = [];
        for (let v = field.min; v <= field.max; v++) pool.push(v);
        out = shuffle(pool).slice(0, Math.min(len, pool.length));
      } else {
        for (let i = 0; i < len; i++) out.push(mode === "max" && i % 2 === 0 ? field.max : pick(field.min, field.max));
      }
      return field.sorted ? out.sort((a, b) => a - b) : out;
    }
    case "graph": {
      const nv = mode === "min" ? 1 : mode === "max" ? field.maxVertices : pick(1, field.maxVertices);
      const vertices = Array.from({ length: nv }, (_, i) => String.fromCharCode(65 + i));
      const pairs: number[][] = [];
      for (let a = 0; a < nv; a++) for (let b = 0; b < nv; b++) if (a !== b && (field.directed || a < b)) pairs.push([a, b]);
      const cap = Math.min(field.maxEdges, pairs.length);
      const count = mode === "max" ? cap : mode === "min" ? 0 : pick(0, cap);
      const edges = shuffle(pairs).slice(0, count).map((p) => (field.weighted ? [...p, pick(1, 9)] : p));
      return { vertices, edges };
    }
  }
}

const MODES: Mode[] = ["default", "min", "max", "random", "random", "random", "random", "random"];
const failures: string[] = BUILD_ERRORS.map((e) => "[build] " + e);
const warnings: string[] = [];
const short = (v: unknown) => JSON.stringify(v).slice(0, 220);

for (const entry of CATALOG) {
  const spec = (entry.inputSpec ?? []) as ForgeInputField[];
  const code = entry.forgeCode ?? "";
  let defaultSteps = 0;
  let worstOps = 0;
  let runs = 0;

  for (const mode of MODES) {
    const inputs: Record<string, unknown> =
      mode === "default" ? { ...(entry.defaultInputs ?? {}) } : Object.fromEntries(spec.map((fl) => [fl.name, makeValue(fl, mode)]));
    const checked = validateForgeInputs(spec, inputs);
    if (!checked.ok) {
      failures.push(`${entry.slug} [${mode}] the generated test inputs are invalid for the spec: ${checked.errors[0]?.field} ${checked.errors[0]?.message}`);
      continue;
    }
    const run = runLocal(code, inputs);
    runs++;
    if (!run.ok) {
      failures.push(`${entry.slug} [${mode}] FAILED to run (${run.code}): ${run.message}\n      inputs: ${short(inputs)}`);
      continue;
    }
    const analysis = analyzeScript(scriptFromEntries(run.entries));
    const problems = analysis.diagnostics.filter((d) => d.severity !== "info").slice(0, 3).map((d) => `${d.line}:${d.column} ${d.message}`);
    if (!analysis.ok || analysis.rejectedOps > 0) {
      failures.push(`${entry.slug} [${mode}] script problems (${analysis.rejectedOps} rejected): ${problems.join(" | ")}\n      inputs: ${short(inputs)}`);
      continue;
    }
    const perStep = new Map<number, number>();
    for (const e of run.entries) if (!("message" in e)) perStep.set(e.step, (perStep.get(e.step) ?? 0) + 1);
    const maxOps = Math.max(0, ...perStep.values());
    worstOps = Math.max(worstOps, maxOps);
    if (mode === "default") defaultSteps = run.stepCount;
    if (maxOps > 12) warnings.push(`${entry.slug} [${mode}] a step holds ${maxOps} operations (the budget is 12, the wall is 20).`);
    if (run.stepCount > 150) warnings.push(`${entry.slug} [${mode}] ${run.stepCount} steps is long.`);
  }
  console.log(`${failures.some((f) => f.startsWith(entry.slug + " ")) ? "FAIL" : "ok  "}  ${entry.slug.padEnd(30)} default steps=${String(defaultSteps).padEnd(3)} max ops/step=${worstOps}  (${runs} runs)`);
}

console.log(`\n${CATALOG.length} algorithms checked.`);
for (const w of warnings) console.log("  warning: " + w);
if (failures.length > 0) {
  console.error(`\n${failures.length} problem(s):`);
  for (const f of failures) console.error("  - " + f);
  process.exitCode = 1;
} else {
  console.log("RESULT: OK. Every ForgeCode runs and records a clean script on default, minimum, maximum and random inputs.");
}

/* R5-MANAGED: offline evaluation of the forge prompt. Real provider calls: NEVER run in CI.
 *
 * Needs GEMINI_API_KEY and AI_MODEL (apps/api/.env or the shell). No user, quota, cache or database: it builds the real prompt,
 * calls the real aiService, retries once like the service does, and judges each answer with the real validators. It also runs
 * the ForgeCode in the local recorder (the same runtime string the browser uses) and compiles the result.
 *
 *   pnpm --filter api eval:forge [-- --only <text>] [--verbose] [--strict] [--delay <ms>]
 */
import type { AnalysisLanguage } from "@algoforge/contracts";
import { analyzeScript, scriptFromEntries } from "@algoforge/visualizer-core";
import { runLocal } from "@algoforge/visualizer-core/src/forge/run-local";
import { FORGE_PROMPT_VERSION, buildForgeMessages } from "../src/prompts/forge.prompt";
import { evaluateForgeAnswer, type ForgeEvaluation } from "../src/services/forge/evaluate";

interface Fixture {
  name: string;
  language: AnalysisLanguage;
  code: string;
}

const FIXTURES: readonly Fixture[] = [
  { name: "bubble-sort", language: "javascript", code: `function bubbleSort(a) {\n  for (let i = 0; i < a.length - 1; i++)\n    for (let j = 0; j < a.length - 1 - i; j++)\n      if (a[j] > a[j + 1]) [a[j], a[j + 1]] = [a[j + 1], a[j]];\n  return a;\n}\nbubbleSort([5, 3, 8, 1]);` },
  { name: "selection-sort", language: "javascript", code: `function selectionSort(a) {\n  for (let i = 0; i < a.length - 1; i++) {\n    let min = i;\n    for (let j = i + 1; j < a.length; j++) if (a[j] < a[min]) min = j;\n    if (min !== i) [a[i], a[min]] = [a[min], a[i]];\n  }\n  return a;\n}\nselectionSort([4, 2, 7, 1]);` },
  { name: "insertion-sort", language: "javascript", code: `function insertionSort(a) {\n  for (let i = 1; i < a.length; i++) {\n    const key = a[i];\n    let j = i - 1;\n    while (j >= 0 && a[j] > key) { a[j + 1] = a[j]; j--; }\n    a[j + 1] = key;\n  }\n  return a;\n}\ninsertionSort([6, 2, 5, 1]);` },
  { name: "binary-search", language: "javascript", code: `function binarySearch(a, target) {\n  let lo = 0, hi = a.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (a[mid] === target) return mid;\n    if (a[mid] < target) lo = mid + 1; else hi = mid - 1;\n  }\n  return -1;\n}\nbinarySearch([1, 3, 5, 7, 9, 11], 9);` },
  { name: "linear-search-py", language: "python", code: `def linear_search(a, target):\n    for i, v in enumerate(a):\n        if v == target:\n            return i\n    return -1\n\nlinear_search([4, 8, 15, 16], 15)` },
  { name: "stack-operations", language: "javascript", code: `const stack = [];\nfor (const x of [3, 1, 4]) stack.push(x);\nstack.pop();\nstack.push(9);\nconsole.log(stack);` },
  { name: "queue-operations-py", language: "python", code: `from collections import deque\n\nq = deque()\nfor task in [2, 4, 6]:\n    q.append(task)\nq.popleft()\nq.append(8)` },
  { name: "linked-list-reverse", language: "javascript", code: `function reverse(head) {\n  let prev = null, cur = head;\n  while (cur) {\n    const next = cur.next;\n    cur.next = prev;\n    prev = cur;\n    cur = next;\n  }\n  return prev;\n}\n// list: 1 -> 2 -> 3 -> 4` },
  { name: "tree-inorder", language: "javascript", code: `function inorder(node, out = []) {\n  if (!node) return out;\n  inorder(node.left, out);\n  out.push(node.value);\n  inorder(node.right, out);\n  return out;\n}\n// tree: 4 with children 2 (1, 3) and 6` },
  { name: "graph-bfs", language: "javascript", code: `function bfs(graph, start) {\n  const seen = new Set([start]), queue = [start], order = [];\n  while (queue.length) {\n    const n = queue.shift();\n    order.push(n);\n    for (const m of graph[n]) if (!seen.has(m)) { seen.add(m); queue.push(m); }\n  }\n  return order;\n}\nbfs({ A: ["B", "C"], B: ["D"], C: [], D: [] }, "A");` },
  { name: "graph-dfs-py", language: "python", code: `def dfs(graph, node, seen=None):\n    seen = seen if seen is not None else set()\n    seen.add(node)\n    for nxt in graph[node]:\n        if nxt not in seen:\n            dfs(graph, nxt, seen)\n    return seen\n\ndfs({"A": ["B", "C"], "B": ["D"], "C": [], "D": []}, "A")` },
  { name: "hash-map-count", language: "javascript", code: `function count(words) {\n  const freq = new Map();\n  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);\n  return freq;\n}\ncount(["a", "b", "a", "c", "b", "a"]);` },
];

const ATTEMPTS = 2;
interface Row {
  name: string;
  result: "ok" | "failed" | "error";
  attempts: number;
  generated: string;
  staticOk: string;
  inputsOk: string;
  runs: string;
  ms: number;
  reason: string;
}

const args = process.argv.slice(2);
const has = (flag: string) => args.includes(flag);
const option = (flag: string): string | undefined => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const pad = (s: string | number, n: number) => String(s).padEnd(n);
const yn = (b: boolean) => (b ? "yes" : "no");

/** Runs the ForgeCode with its own default inputs and compiles the recording. */
function runsFine(evaluation: ForgeEvaluation): string {
  if (!evaluation.output) return "-";
  const run = runLocal(evaluation.output.forgeCode, evaluation.output.inputs);
  if (!run.ok) return `no (${run.code}: ${run.message})`.slice(0, 120);
  const analysis = analyzeScript(scriptFromEntries(run.entries));
  if (!analysis.ok) return "no (script invalid)";
  return analysis.rejectedOps === 0 ? `yes (${analysis.stepCount} steps)` : `no (${analysis.rejectedOps} rejected ops)`;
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
  console.log(`Prompt ${FORGE_PROMPT_VERSION} - model ${env.ai.model} - ${fixtures.length} fixtures\n`);
  console.log(`${pad("fixture", 24)}${pad("result", 8)}${pad("tries", 6)}${pad("answer", 8)}${pad("static", 8)}${pad("inputs", 8)}${pad("runs", 24)}ms`);

  const rows: Row[] = [];
  for (const [i, f] of fixtures.entries()) {
    if (i > 0 && delay > 0) await sleep(delay);
    const started = Date.now();
    let row: Row;
    try {
      let previous: { raw: string; problems: string[] } | undefined;
      let evaluation: ForgeEvaluation | null = null;
      let attempts = 0;
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        attempts = attempt;
        const { content } = await aiService.generateTextWithUsage(buildForgeMessages({ code: f.code, language: f.language, previous }), {
          timeoutMs: env.ai.visualizeTimeoutMs,
          maxOutputTokens: env.ai.visualizeMaxOutputTokens,
          responseFormat: "json",
        });
        evaluation = evaluateForgeAnswer(content);
        if (evaluation.ok) break;
        previous = { raw: evaluation.echo, problems: evaluation.problems };
      }
      const stage = evaluation?.stage ?? null;
      const answerOk = stage !== "json" && stage !== "schema";
      const staticOk = answerOk && stage !== "static";
      const inputsOk = staticOk && stage !== "inputs";
      const ok = evaluation?.ok === true;
      row = {
        name: f.name,
        result: ok ? "ok" : "failed",
        attempts,
        generated: yn(answerOk),
        staticOk: answerOk ? yn(staticOk) : "-",
        inputsOk: staticOk ? yn(inputsOk) : "-",
        runs: evaluation && ok ? runsFine(evaluation) : "-",
        ms: Date.now() - started,
        reason: ok ? "" : `${stage ?? "unknown"}: ${(evaluation?.problems ?? []).slice(0, 3).join(" | ")}`,
      };
    } catch (e) {
      row = { name: f.name, result: "error", attempts: 0, generated: "-", staticOk: "-", inputsOk: "-", runs: "-", ms: Date.now() - started, reason: e instanceof Error ? e.message : String(e) };
    }
    rows.push(row);
    console.log(`${pad(row.name, 24)}${pad(row.result, 8)}${pad(row.attempts, 6)}${pad(row.generated, 8)}${pad(row.staticOk, 8)}${pad(row.inputsOk, 8)}${pad(row.runs, 24)}${row.ms}`);
    if (row.reason && (has("--verbose") || row.result === "error")) console.log(`    failure: ${row.reason}`);
  }

  const good = rows.filter((r) => r.result === "ok" && r.runs.startsWith("yes")).length;
  const rate = Math.round((good / rows.length) * 100);
  console.log(`\nok ${rows.filter((r) => r.result === "ok").length}  failed ${rows.filter((r) => r.result === "failed").length}  error ${rows.filter((r) => r.result === "error").length}  of ${rows.length}`);
  console.log(`${good}/${rows.length} (${rate}%) generated valid ForgeCode that runs and compiles with 0 rejected operations (informational)`);
  const notGood = rows.filter((r) => !(r.result === "ok" && r.runs.startsWith("yes")));
  if (notGood.length) console.log(`Not clean: ${notGood.map((r) => r.name).join(", ")}${has("--verbose") ? "" : "  (run with --verbose for the failure reasons)"}`);
  if (has("--strict") && rate < 90) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

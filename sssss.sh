#!/usr/bin/env bash
set -Eeuo pipefail

echo "Restoring AlgoForge files..."

mkdir -p ./apps/api
cat > ./apps/api/package.json <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
{
  "name": "api",
  "version": "1.0.0",
  "private": true,
  "engines": {
    "node": ">=24.15.0"
  },
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsup",
    "start": "node dist/server.js",
    "typecheck": "tsc --noEmit",
    "lint": "eslint src",
    "test": "vitest run",
    "test:watch": "vitest",
    "eval:visualize": "tsx scripts/eval-visualize.ts",
    "eval:forge": "tsx scripts/eval-forge.ts"
  },
  "dependencies": {
    "@google/genai": "^1.50.1",
    "@prisma/client": "5.22.0",
    "acorn": "^8.16.0",
    "cors": "^2.8.5",
    "dotenv": "^17.4.2",
    "express": "^4.18.2",
    "google-auth-library": "^10.6.2",
    "ioredis": "^5.10.1",
    "jsonwebtoken": "^9.0.3",
    "lru-cache": "^11.3.5",
    "zod": "^4.3.6"
  },
  "devDependencies": {
    "@algoforge/analysis": "workspace:*",
    "@algoforge/contracts": "workspace:*",
    "@algoforge/db": "workspace:*",
    "@algoforge/visualizer-core": "workspace:*",
    "@eslint/js": "^9.39.0",
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jsonwebtoken": "^9.0.10",
    "@types/node": "^24.0.0",
    "eslint": "^9.39.0",
    "tsup": "^8.5.0",
    "tsx": "^4.20.0",
    "typescript": "^5.9.3",
    "typescript-eslint": "^8.46.0",
    "vitest": "^5.0.5"
  }
}

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/scripts
cat > ./apps/api/scripts/eval-forge.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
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

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/scripts
cat > ./apps/api/scripts/eval-visualize.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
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
    console.log(`${pad(row.name, 26)}${pad(row.status, 10)}${pad(String(row.ok), 7)}${pad(row.rejected, 10)}${pad(row.steps, 7)}${row.ms}`);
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

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/src/ai
cat > ./apps/api/src/ai/context-budget.test.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
/* R8-MANAGED */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/env", () => ({ env: { ai: { contextTokenLimit: 200_000 } } }));
const warn = vi.hoisted(() => vi.fn());
vi.mock("../utils/logger", () => ({ logger: { warn, info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { CONTEXT_TOKEN_LIMIT, DEFAULT_CONTEXT_TOKEN_LIMIT, EXACT_COUNT_THRESHOLD, enforceContextBudget, estimateTokens, measurePrompt, resolveContextLimit } from "./context-budget";

const msg = (chars: number) => [{ role: "user" as const, content: "x".repeat(chars) }];
const LIMIT = 10_000; // threshold 7 000 tokens = 24 500 characters

describe("context budget", () => {
  beforeEach(() => warn.mockReset());

  it("estimates ceil(characters / 3.5)", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("x".repeat(7))).toBe(2);
    expect(estimateTokens("x".repeat(8))).toBe(3);
    expect(estimateTokens("x".repeat(35))).toBe(10);
  });
  it("defaults to 200 000 tokens and validates configured limits", () => {
    expect(DEFAULT_CONTEXT_TOKEN_LIMIT).toBe(200_000);
    expect(CONTEXT_TOKEN_LIMIT).toBe(200_000);
    expect(resolveContextLimit(undefined)).toBe(200_000);
    expect(resolveContextLimit(50_000)).toBe(50_000);
    for (const bad of [0, -5, 1.5, Number.NaN, 100, "200000"]) expect(() => resolveContextLimit(bad)).toThrow(/AI_CONTEXT_TOKEN_LIMIT/);
  });
  it("does not call the provider at or below 70% of the limit", async () => {
    const count = vi.fn(async () => 1);
    expect(EXACT_COUNT_THRESHOLD).toBe(0.7);
    const r = await measurePrompt(msg(24_500), { limit: LIMIT, count });
    expect(r).toEqual({ tokens: 7000, method: "estimate" });
    expect(count).not.toHaveBeenCalled();
  });
  it("counts exactly above 70% and uses the provider's number", async () => {
    const count = vi.fn(async () => 123);
    const r = await measurePrompt(msg(24_504), { limit: LIMIT, count });
    expect(count).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ tokens: 123, method: "exact" });
  });
  it("falls back to the estimate, and logs it, when exact counting fails", async () => {
    const count = vi.fn(async () => {
      throw new Error("boom");
    });
    const r = await measurePrompt(msg(30_000), { limit: LIMIT, count });
    expect(r).toEqual({ tokens: estimateTokens("x".repeat(30_000)), method: "estimate-fallback" });
    expect(warn).toHaveBeenCalled();
  });
  it("falls back when the provider returns nonsense or when no counter exists", async () => {
    expect((await measurePrompt(msg(30_000), { limit: LIMIT, count: async () => Number.NaN })).method).toBe("estimate-fallback");
    expect((await measurePrompt(msg(30_000), { limit: LIMIT, count: async () => -1 })).method).toBe("estimate-fallback");
    expect((await measurePrompt(msg(30_000), { limit: LIMIT })).method).toBe("estimate-fallback");
  });
  it("reserves output tokens: prompt + reserve over the limit is CONTEXT_LIMIT_EXCEEDED (409)", async () => {
    await expect(enforceContextBudget(msg(30_000), { limit: LIMIT, outputReserve: 2048, count: async () => 9000 })).rejects.toMatchObject({
      code: "CONTEXT_LIMIT_EXCEEDED",
      statusCode: 409,
    });
  });
  it("accepts exactly the limit and small prompts without any provider call", async () => {
    const count = vi.fn(async () => 7952);
    const edge = await enforceContextBudget(msg(25_000), { limit: LIMIT, outputReserve: 2048, count });
    expect(edge).toMatchObject({ tokens: 7952, method: "exact", limit: LIMIT });
    count.mockClear();
    await enforceContextBudget(msg(20_000), { limit: LIMIT, outputReserve: 2048, count });
    expect(count).not.toHaveBeenCalled();
  });
  it("tells the person to summarize or start a new chat", async () => {
    await expect(enforceContextBudget(msg(60_000), { limit: LIMIT, outputReserve: 10 })).rejects.toThrow(/Summarize.*new chat/i);
  });
});

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/src/ai
cat > ./apps/api/src/ai/context-budget.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
/* R8-MANAGED: prompt size budget for the assistant. Pure apart from the configured limit, so it is easy to test. */
import { env } from "../config/env";
import type { AIMessage } from "../services/providers/ai-provider";
import { AppError } from "../utils/app-error";
import { logger, serializeError } from "../utils/logger";

export const DEFAULT_CONTEXT_TOKEN_LIMIT = 200_000;
export const MIN_CONTEXT_TOKEN_LIMIT = 4_096;
/** Above this share of the limit the estimate is not trusted and the provider counts exactly. */
export const EXACT_COUNT_THRESHOLD = 0.7;
export const CHARS_PER_TOKEN = 3.5;
export const CONTEXT_LIMIT_MESSAGE = "This conversation is too long for the assistant's context window. Summarize the conversation or start a new chat to continue.";

export function resolveContextLimit(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_CONTEXT_TOKEN_LIMIT;
  if (typeof value !== "number" || !Number.isInteger(value) || value < MIN_CONTEXT_TOKEN_LIMIT) {
    throw new Error(`AI_CONTEXT_TOKEN_LIMIT must be a whole number of at least ${MIN_CONTEXT_TOKEN_LIMIT}.`);
  }
  return value;
}

/** Configured with AI_CONTEXT_TOKEN_LIMIT (default 200 000). An invalid value stops the server at startup. */
export const CONTEXT_TOKEN_LIMIT: number = resolveContextLimit(env.ai?.contextTokenLimit);

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

export function estimateMessagesTokens(messages: readonly AIMessage[]): number {
  let chars = 0;
  for (const m of messages) chars += m.content.length;
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

export type CountTokens = (messages: AIMessage[]) => Promise<number>;
export type TokenCountMethod = "estimate" | "exact" | "estimate-fallback";
export interface MeasuredPrompt {
  tokens: number;
  method: TokenCountMethod;
}

/**
 * Size of the FINAL prompt (system rules, context, history, question). Cheap estimate first; the provider counts
 * exactly only when the estimate passes 70% of the limit. If exact counting fails, the estimate is used and logged.
 */
export async function measurePrompt(messages: AIMessage[], options: { limit?: number; count?: CountTokens } = {}): Promise<MeasuredPrompt> {
  const limit = resolveContextLimit(options.limit ?? CONTEXT_TOKEN_LIMIT);
  const estimate = estimateMessagesTokens(messages);
  if (estimate <= limit * EXACT_COUNT_THRESHOLD) return { tokens: estimate, method: "estimate" };
  if (!options.count) {
    logger.warn("context budget: exact counting is not available, using the estimate", { estimate, limit });
    return { tokens: estimate, method: "estimate-fallback" };
  }
  try {
    const exact = await options.count(messages);
    if (!Number.isFinite(exact) || exact < 0) throw new Error("The provider returned an invalid token count.");
    return { tokens: Math.ceil(exact), method: "exact" };
  } catch (error) {
    logger.warn("context budget: exact token count failed, using the estimate", { estimate, limit, ...serializeError(error) });
    return { tokens: estimate, method: "estimate-fallback" };
  }
}

/** Throws CONTEXT_LIMIT_EXCEEDED (409) when prompt + reserved output tokens would pass the limit. */
export async function enforceContextBudget(
  messages: AIMessage[],
  options: { outputReserve: number; limit?: number; count?: CountTokens },
): Promise<MeasuredPrompt & { limit: number }> {
  const limit = resolveContextLimit(options.limit ?? CONTEXT_TOKEN_LIMIT);
  const measured = await measurePrompt(messages, { limit, ...(options.count ? { count: options.count } : {}) });
  if (measured.tokens + options.outputReserve > limit) throw AppError.contextLimitExceeded(CONTEXT_LIMIT_MESSAGE);
  return { ...measured, limit };
}

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/src/ai
cat > ./apps/api/src/ai/context-builder.analysis.test.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
/* R8-MANAGED: the analysis part of the assistant context. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findOneByUser: vi.fn(), findBySlug: vi.fn() }));
vi.mock("../repositories/analysis.repository", () => ({ analysisRepository: { findOneByUser: m.findOneByUser } }));
vi.mock("../repositories/algorithm.repository", () => ({ algorithmRepository: { findBySlug: m.findBySlug } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { buildAssistantContext, OPTIMIZED_CODE_CHARS } from "./context-builder";

const RESULT = {
  summary: "Scans once.",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "scan", steps: ["visit"] },
  bottlenecks: [{ issue: "Nested loop", impact: "slow", location: "line 3" }, { issue: "No early exit", impact: "wasted work" }],
  antiPatterns: ["magic numbers"],
  improvements: [{ suggestion: "Use a Set", expectedImpact: "O(n)" }],
  optimizedCode: "function f() {}",
  edgeCases: ["empty input"],
  readabilityScore: 80,
  tags: ["array"],
};

describe("buildAssistantContext: analysis", () => {
  beforeEach(() => {
    m.findOneByUser.mockReset();
    m.findBySlug.mockReset();
  });

  it("includes a valid analysis owned by the user, scoped by user id, with only the needed fields", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { schemaVersion: 1, data: RESULT } });
    const ctx = await buildAssistantContext({ code: "let a;", analysisId: "a1" }, "u1");
    expect(m.findOneByUser).toHaveBeenCalledWith("u1", "a1");
    expect(ctx.analysis).toMatchObject({ summary: "Scans once.", edgeCases: ["empty input"], optimizedCode: "function f() {}", optimizedCodeTruncated: false });
    expect(ctx.analysis?.bottlenecks).toEqual([{ issue: "Nested loop", impact: "slow", location: "line 3" }, { issue: "No early exit", impact: "wasted work", location: null }]);
    expect(Object.keys(ctx.analysis!).sort()).toEqual(["bottlenecks", "complexity", "edgeCases", "improvements", "optimizedCode", "optimizedCodeTruncated", "summary"]);
    expect(ctx.code).toBe("let a;");
  });
  it("reads a legacy (unwrapped) stored result too", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: RESULT });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis?.summary).toBe("Scans once.");
  });
  it("ignores another user's analysis: the lookup is by the requesting user, and nothing is exposed", async () => {
    m.findOneByUser.mockResolvedValue(null);
    const ctx = await buildAssistantContext({ code: "x", analysisId: "owned-by-u1" }, "u2");
    expect(m.findOneByUser).toHaveBeenCalledWith("u2", "owned-by-u1");
    expect(ctx.analysis).toBeNull();
    expect(ctx.code).toBe("x");
  });
  it("handles a missing id, an unreadable stored result and a failing lookup without breaking the request", async () => {
    expect((await buildAssistantContext({ code: "x" }, "u1")).analysis).toBeNull();
    expect(m.findOneByUser).not.toHaveBeenCalled();
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { bogus: true } });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis).toBeNull();
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { schemaVersion: 99, data: RESULT } });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis).toBeNull();
    m.findOneByUser.mockRejectedValue(new Error("db down"));
    await expect(buildAssistantContext({ code: "x", analysisId: "a1" }, "u1")).resolves.toMatchObject({ analysis: null, code: "x" });
  });
  it("truncates optimized code to 4 000 characters and says so", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { ...RESULT, optimizedCode: "y".repeat(5000) } });
    const ctx = await buildAssistantContext({ analysisId: "a1" }, "u1");
    expect(OPTIMIZED_CODE_CHARS).toBe(4000);
    expect(ctx.analysis?.optimizedCode).toHaveLength(4000);
    expect(ctx.analysis?.optimizedCodeTruncated).toBe(true);
  });
});

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/src/ai
cat > ./apps/api/src/ai/context-builder.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'
import { LIMITS, parseStoredAnalysisResult, type AnalysisLanguage, type ExplainContext } from "@algoforge/contracts";
import { algorithmRepository } from "../repositories/algorithm.repository";
import { analysisRepository } from "../repositories/analysis.repository";
import { logger, serializeError } from "../utils/logger";

/**
 * What the assistant knows. Built only from what the client sent plus one published catalog entry.
 * It never contains internal schema, routes or other users' data. Everything here is DATA, never instructions.
 */
export interface AlgorithmContext {
  slug: string;
  name: string;
  description: string;
  difficulty: string;
  category: string;
  complexity: { best: string | null; average: string | null; worst: string | null; space: string | null } | null;
  code: { language: string; code: string } | null;
}

export interface AssistantContext {
  language: AnalysisLanguage | null;
  code: string | null;
  codeTruncated: boolean;
  script: string | null;
  scriptTruncated: boolean;
  step: { position: number; total: number; call: string | null; narration: string | null } | null;
  algorithm: AlgorithmContext | null;
  /** R8: a completed analysis that belongs to the signed-in user. */
  analysis: AnalysisContext | null;
}

const CATALOG_CODE_CHARS = 4_000;
const NARRATION_CHARS = 1_000;
export const OPTIMIZED_CODE_CHARS = 4_000;

/** R8: the few analysis fields the assistant needs. Built from the parsed result, never from raw database JSON. */
export interface AnalysisContext {
  summary: string;
  complexity: { time: { best: string; average: string; worst: string }; space: string };
  bottlenecks: { issue: string; impact: string; location: string | null }[];
  improvements: { suggestion: string; expectedImpact: string }[];
  edgeCases: string[];
  optimizedCode: string;
  optimizedCodeTruncated: boolean;
}

function clip(value: string | undefined, max: number): { text: string | null; truncated: boolean } {
  if (value === undefined || value.trim() === "") return { text: null, truncated: false };
  return value.length > max ? { text: value.slice(0, max), truncated: true } : { text: value, truncated: false };
}

async function resolveAlgorithm(slug: string, language: AnalysisLanguage | null): Promise<AlgorithmContext | null> {
  try {
    const row = await algorithmRepository.findBySlug(slug);
    if (!row || !row.isPublished) return null; // drafts are never visible to the assistant
    const codes = row.displayCodes;
    const pick = codes.find((c) => c.language === language) ?? codes.find((c) => c.language === "javascript") ?? codes[0] ?? null;
    const hasComplexity = row.timeBest || row.timeAverage || row.timeWorst || row.spaceComplexity;
    return {
      slug: row.slug,
      name: row.name,
      description: row.description,
      difficulty: row.difficulty,
      category: row.category.label,
      complexity: hasComplexity ? { best: row.timeBest, average: row.timeAverage, worst: row.timeWorst, space: row.spaceComplexity } : null,
      code: pick ? { language: pick.language, code: pick.code.slice(0, CATALOG_CODE_CHARS) } : null,
    };
  } catch (error) {
    logger.warn("assistant: could not resolve algorithm context", { slug, ...serializeError(error) });
    return null;
  }
}

/** Owner-scoped lookup. Another user's id, a missing id and an unreadable result all give null, with no message that tells them apart. */
async function resolveAnalysis(userId: string, analysisId: string): Promise<AnalysisContext | null> {
  try {
    const row = await analysisRepository.findOneByUser(userId, analysisId);
    if (!row) return null;
    const parsed = parseStoredAnalysisResult(row.result);
    if (parsed.status !== "ok") return null;
    const r = parsed.result;
    const optimized = clip(r.optimizedCode, OPTIMIZED_CODE_CHARS);
    return {
      summary: r.summary,
      complexity: { time: { best: r.complexity.time.best, average: r.complexity.time.average, worst: r.complexity.time.worst }, space: r.complexity.space },
      bottlenecks: r.bottlenecks.map((b) => ({ issue: b.issue, impact: b.impact, location: b.location ?? null })),
      improvements: r.improvements.map((i) => ({ suggestion: i.suggestion, expectedImpact: i.expectedImpact })),
      edgeCases: [...r.edgeCases],
      optimizedCode: optimized.text ?? "",
      optimizedCodeTruncated: optimized.truncated,
    };
  } catch (error) {
    logger.warn("assistant: could not resolve analysis context", serializeError(error));
    return null;
  }
}

export async function buildAssistantContext(input: ExplainContext | undefined, userId: string): Promise<AssistantContext> {
  const language = input?.language ?? null;
  const code = clip(input?.code, LIMITS.code.maxChars);
  const script = clip(input?.script, LIMITS.assistant.scriptContextChars);
  const narration = clip(input?.step?.narration, NARRATION_CHARS);
  return {
    language,
    code: code.text,
    codeTruncated: code.truncated,
    script: script.text,
    scriptTruncated: script.truncated,
    step: input?.step ? { position: input.step.position, total: input.step.total, call: input.step.call?.trim() || null, narration: narration.text } : null,
    algorithm: input?.algorithmSlug ? await resolveAlgorithm(input.algorithmSlug, language) : null,
    analysis: input?.analysisId ? await resolveAnalysis(userId, input.analysisId) : null,
  };
}

/** A cheap, label-only classification stored with each answer. */
export function detectIntent(query: string): string {
  const q = query.toLowerCase();
  if (/\b(optimi[sz]\w*|faster|speed up|improve|refactor)\b/.test(q)) return "optimize";
  if (/\b(generate|write|implement|code for)\b|give me (the )?code/.test(q)) return "generate_code";
  if (/\b(explain|why|how|what|walk me|complexity)\b/.test(q)) return "explain";
  return "general";
}

__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__

mkdir -p ./apps/api/src
cat > ./apps/api/src/analysis-link.schema.test.ts <<'__ALGOFORGE_2706a5ec8ec4eb4ddecdaf91c5afc0bb__'

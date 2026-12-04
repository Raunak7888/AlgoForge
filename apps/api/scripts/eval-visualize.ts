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

/* R4-MANAGED: compile round trip. ForgeCode -> entries -> scriptFromEntries -> the existing analyzeScript. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../analyze";
import { runLocal } from "./run-local";
import { scriptFromEntries } from "./script";
import { entry, expectOk } from "./test-helpers";
import { validateForgeEntries } from "./validate-entries";

const BUBBLE = `
const arr = viz.array("A", inputs.arr);
viz.say("Bubble sort: compare neighbours and swap them when they are out of order.");
const a = inputs.arr.slice();
for (let i = 0; i < a.length - 1; i++) {
  for (let j = 0; j < a.length - 1 - i; j++) {
    viz.step();
    arr.highlight(j, "#FF430F");
    if (a[j] > a[j + 1]) {
      const t = a[j]; a[j] = a[j + 1]; a[j + 1] = t;
      arr.swap(j, j + 1);
    }
    arr.clearHighlight();
  }
}
`;

const FAMILIES = `
const A = viz.array("A", [3, 1, 2]);
const S = viz.stack("S", [1, 2]);
const Q = viz.queue("Q", [1, 2]);
const L = viz.list("L", [1, 2, 3]);
const T = viz.tree("T", [1, 2, 3]);
const B = viz.bst("B", [5, 3, 8]);
const M = viz.map("M", [["a", 1], ["b", 2]]);
const X = viz.set("X", [1, 2, 3]);
const G = viz.graph("G", { vertices: ["A", "B", "C"], edges: [[0, 1], [1, 2]] });
viz.say("Every family in one run.");
viz.step();
A.swap(0, 1);
S.push(9);
Q.enqueue(9);
L.append(4);
T.insertNode("n2", "left", 4);
B.insert(6);
M.set("c", 3);
X.add(4);
G.highlight("#17A34A", "v1");
`;

function roundTrip(code: string, inputs: Record<string, unknown> = {}) {
  const run = expectOk(runLocal(code, inputs));
  const script = scriptFromEntries(run.entries);
  const analysis = analyzeScript(script);
  const problems = analysis.diagnostics.filter((d) => d.severity !== "info").map((d) => `${d.line}:${d.column} ${d.message}`);
  return { run, script, analysis, problems };
}

describe("compile round trip", () => {
  it("bubble sort on [5, 3, 8, 1] compiles with zero rejected operations", () => {
    const { run, analysis, problems } = roundTrip(BUBBLE, { arr: [5, 3, 8, 1] });
    expect(analysis.ok, problems.join(" | ")).toBe(true);
    expect(analysis.rejectedOps, problems.join(" | ")).toBe(0);
    expect(analysis.stepCount).toBe(run.stepCount);
    expect(run.stepCount).toBe(7);
    expect(analysis.structures.map((s) => s.id)).toEqual(["A"]);
  });

  it("every supported family compiles with zero rejected operations", () => {
    const { run, analysis, problems } = roundTrip(FAMILIES);
    expect(analysis.ok, problems.join(" | ")).toBe(true);
    expect(analysis.rejectedOps, problems.join(" | ")).toBe(0);
    expect(analysis.stepCount).toBe(run.stepCount);
    expect(analysis.structures.map((s) => s.id).sort()).toEqual(["A", "B", "G", "L", "M", "Q", "S", "T", "X"]);
  });

  it("weighted and directed graphs compile (setProps first, then initialize)", () => {
    const { analysis, problems } = roundTrip(`const g = viz.graph("G", { vertices: ["A", "B", "C"], edges: [[0, 1, 4], [1, 2, 2]], weighted: true, directed: true }); viz.step(); g.addEdge("v1", "v3", 5);`);
    expect(analysis.ok, problems.join(" | ")).toBe(true);
    expect(analysis.rejectedOps, problems.join(" | ")).toBe(0);
  });

  it("message-only steps compile", () => {
    const { analysis, problems } = roundTrip(`viz.say("hello"); viz.step(); const a = viz.array("A", [1]); viz.step(); viz.say("the end");`);
    expect(analysis.ok, problems.join(" | ")).toBe(true);
    expect(analysis.stepCount).toBe(3);
  });

  it("the recorded entries pass the independent entry validation", () => {
    const run = expectOk(runLocal(BUBBLE, { arr: [5, 3, 8, 1] }));
    const checked = validateForgeEntries(run.entries);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.stepCount).toBe(run.stepCount);
  });
});

describe("scriptFromEntries", () => {
  it("is JSON.stringify(entries, null, 2)", () => {
    const run = expectOk(runLocal(`const a = viz.array("A", [1]); a.append(2);`));
    expect(scriptFromEntries(run.entries)).toBe(JSON.stringify(run.entries, null, 2));
    expect(JSON.parse(scriptFromEntries(run.entries))).toEqual(run.entries);
  });
  it("matches the exact shape the compiler documents: step, id, ds on first use, op, named arguments", () => {
    const run = expectOk(runLocal(`const a = viz.array("A", [1]); a.append(2);`));
    const [first, second] = run.entries.map(entry);
    expect(Object.keys(first)).toEqual(["step", "id", "ds", "op", "values"]);
    expect(Object.keys(second)).toEqual(["step", "id", "op", "value"]);
  });
});

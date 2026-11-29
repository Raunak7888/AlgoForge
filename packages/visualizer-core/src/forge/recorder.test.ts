/* R4-MANAGED: recorder API, operation table, positional-to-named mapping, step and say. */
import { describe, expect, it } from "vitest";
import { DS_TYPES, findDsType, opsOf } from "../core/registry";
import { buildOpTable, FORGE_REGISTRATIONS } from "./op-table";
import { RECORDER_RUNTIME_SOURCE } from "./recorder.runtime";
import { runLocal } from "./run-local";
import { entry, expectError, expectOk } from "./test-helpers";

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

describe("buildOpTable", () => {
  const table = buildOpTable();

  it("has one entry per canonical structure the recorder can register", () => {
    expect(Object.keys(table).sort()).toEqual(["array", "bst", "graph", "linkedlist", "map", "queue", "set", "stack", "tree"]);
  });

  it("resolves aliases through findDsType", () => {
    expect(FORGE_REGISTRATIONS.list).toBe("linkedlist");
    expect(findDsType("ll")?.name).toBe("linkedlist");
    expect(FORGE_REGISTRATIONS.map).toBe("map");
  });

  it("uses the engine's own argument order, without the structure reference", () => {
    expect(table.array.swap).toEqual(["indexA", "indexB"]);
    expect(table.array.pointArrow).toEqual(["index", "color"]);
    expect(table.array.pointArrowFromTo).toEqual(["index1", "index2", "color"]);
    expect(table.map.set).toEqual(["key", "value"]);
    expect(table.graph.addEdge).toEqual(["sourceId", "targetId", "weight"]);
    expect(table.linkedlist.insertAt).toEqual(["index", "value"]);
    expect(table.tree.insertNode).toEqual(["parentId", "side", "value"]);
  });

  it("matches the live registry for every operation (no second registry)", () => {
    for (const [name, ops] of Object.entries(table)) {
      const type = DS_TYPES.find((t) => t.name === name);
      expect(type, name).toBeDefined();
      for (const [op, meta] of Object.entries(opsOf(type!))) {
        expect(ops[op], `${name}.${op}`).toEqual(meta.args.filter((a) => !a.ref).map((a) => a.name));
      }
    }
  });

  it("does not offer operations that do not belong to a structure", () => {
    expect(table.stack.enqueue).toBeUndefined();
    expect(table.queue.push).toBeUndefined();
  });
});

describe("runtime source", () => {
  it("is plain JavaScript text that is safe to embed", () => {
    expect(typeof RECORDER_RUNTIME_SOURCE).toBe("string");
    expect(RECORDER_RUNTIME_SOURCE.toLowerCase()).not.toContain("</script");
    expect(RECORDER_RUNTIME_SOURCE).not.toContain("`");
    expect(RECORDER_RUNTIME_SOURCE).not.toMatch(/\b(require|process|window|document)\b/);
  });
});

describe("registration", () => {
  it("registers every supported family; only the first operation of an id carries ds", () => {
    const r = expectOk(runLocal(FAMILIES));
    const expected: Record<string, string> = { A: "array", S: "stack", Q: "queue", L: "linkedlist", T: "tree", B: "bst", M: "map", X: "set", G: "graph" };
    for (const [id, ds] of Object.entries(expected)) {
      const own = r.entries.map(entry).filter((e) => e.id === id);
      expect(own.length, id).toBeGreaterThanOrEqual(2);
      expect(own[0].ds, id).toBe(ds);
      expect(own[0].op, id).toBe("initialize");
      expect(own.slice(1).every((e) => e.ds === undefined), id).toBe(true);
    }
  });

  it("handles several structures in one run and keeps the order of operations", () => {
    const r = expectOk(runLocal(FAMILIES));
    const order = r.entries.map((e) => entry(e).id ?? "msg");
    expect(order.slice(0, 9)).toEqual(["A", "S", "Q", "L", "T", "B", "M", "X", "G"]);
    expect(order[9]).toBe("msg");
    expect(order.slice(10)).toEqual(["A", "S", "Q", "L", "T", "B", "M", "X", "G"]);
  });

  it("registers lazily: a structure that is never used records nothing", () => {
    const r = expectOk(runLocal(`viz.array("Unused"); const b = viz.array("B"); b.append(1);`));
    expect(r.entries.map(entry).map((e) => e.id)).toEqual(["B"]);
    expect(entry(r.entries[0]).ds).toBe("array");
  });

  it("emits setProps first for weighted and directed graphs, and strips the flags from initialize", () => {
    const r = expectOk(runLocal(`viz.graph("G", { vertices: ["A", "B"], edges: [[0, 1, 4]], weighted: true, directed: true });`));
    const [first, second] = r.entries.map(entry);
    expect(first).toMatchObject({ id: "G", ds: "graph", op: "setProps", props: { weighted: true, directed: true } });
    expect(second.ds).toBeUndefined();
    expect(second.op).toBe("initialize");
    expect(second.data).toEqual({ vertices: ["A", "B"], edges: [[0, 1, 4]] });
  });
});

describe("positional to named arguments", () => {
  it("maps every positional argument using the operation table", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1, 2, 3]); a.swap(0, 2); a.mark(1, "m"); a.pointArrow(1, "#0070F3"); a.append();`));
    const e = r.entries.map(entry);
    expect(e[0]).toEqual({ step: 1, id: "A", ds: "array", op: "initialize", values: [1, 2, 3] });
    expect(e[1]).toEqual({ step: 1, id: "A", op: "swap", indexA: 0, indexB: 2 });
    expect(e[2]).toEqual({ step: 1, id: "A", op: "mark", index: 1, name: "m" });
    expect(e[3]).toEqual({ step: 1, id: "A", op: "pointArrow", index: 1, color: "#0070F3" });
    expect(e[4]).toEqual({ step: 1, id: "A", op: "append" });
  });

  it("skips undefined optional arguments instead of recording them", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); a.insertAt(1);`));
    expect(entry(r.entries[1])).toEqual({ step: 1, id: "A", op: "insertAt", index: 1 });
  });

  it("maps map and graph operations", () => {
    const r = expectOk(runLocal(`const m = viz.map("M"); m.set("k", 7); const g = viz.graph("G", { vertices: ["A", "B"], edges: [] }); g.addEdge("v1", "v2");`));
    const e = r.entries.map(entry);
    expect(e[0]).toMatchObject({ id: "M", ds: "map", op: "set", key: "k", value: 7 });
    expect(e[2]).toMatchObject({ id: "G", op: "addEdge", sourceId: "v1", targetId: "v2" });
  });
});

describe("viz.step and viz.say", () => {
  it("opens a step with the next entry; repeated or leading calls collapse (no gaps, no empty steps)", () => {
    const r = expectOk(runLocal(`const a = viz.array("A"); viz.step(); viz.step(); a.append(1); viz.step(); viz.step(); viz.step(); a.append(2); viz.say("done");`));
    expect(r.entries).toEqual([
      { step: 1, id: "A", ds: "array", op: "append", value: 1 },
      { step: 2, id: "A", op: "append", value: 2 },
      { step: 2, message: "done" },
    ]);
    expect(r.stepCount).toBe(2);
  });

  it("records a message entry, also as a message-only step", () => {
    const r = expectOk(runLocal(`viz.say("hello"); viz.step(); const a = viz.array("A", [1]);`));
    expect(r.entries).toEqual([
      { step: 1, message: "hello" },
      { step: 2, id: "A", ds: "array", op: "initialize", values: [1] },
    ]);
  });

  it("viz.say needs text", () => {
    const e = expectError(runLocal(`viz.say(42);`));
    expect(e.code).toBe("operation");
    expect(e.message).toMatch(/needs text/);
  });
});

describe("unknown operations", () => {
  it("rejects an unknown method with a did-you-mean suggestion", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); a.swapp(0, 1);`));
    expect(e.code).toBe("operation");
    expect(e.message).toMatch(/has no operation "swapp"/);
    expect(e.message).toMatch(/Did you mean "swap"\?/);
  });

  it("suggests for viz methods too", () => {
    const e = expectError(runLocal(`viz.arrai("A");`));
    expect(e.message).toMatch(/Did you mean "array"\?/);
  });

  it("rejects property reads such as a.length instead of returning something silently", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); const n = a.length;`));
    expect(e.message).toMatch(/has no operation "length"/);
  });

  it("lists the available operations when nothing is close", () => {
    const e = expectError(runLocal(`viz.array("A").zzzzzzzzzz();`));
    expect(e.message).toMatch(/Available operations:/);
  });
});

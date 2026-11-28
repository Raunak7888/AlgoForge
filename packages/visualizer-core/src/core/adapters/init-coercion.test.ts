/* R3-MANAGED: initialize accepts the friendly input shapes of graph, tree and hash. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../../analyze";
import type { GraphState } from "../../graph/types";
import type { TableState } from "../../hash/types";
import { compileScript } from "../../script/compile";
import type { TreeState } from "../../tree/types";

const text = (entries: unknown[]) => JSON.stringify(entries);
const rejections = (entries: unknown[]) => analyzeScript(text(entries)).diagnostics.filter((d) => d.severity === "warning").map((d) => d.message);

function finalState<T>(entries: unknown[], id: string): T {
  const compiled = compileScript(text(entries));
  const last = compiled.frames[compiled.frames.length - 1];
  return last.snapshot[id] as T;
}
const clean = (entries: unknown[]) => {
  const a = analyzeScript(text(entries));
  expect(a.diagnostics.filter((d) => d.severity !== "info").map((d) => d.message)).toEqual([]);
  expect(a.ok).toBe(true);
  expect(a.rejectedOps).toBe(0);
};

const graph = (data: unknown) => [{ step: 1, id: "G", ds: "graph", op: "initialize", data }];
const tree = (ds: string, data: unknown) => [{ step: 1, id: "T", ds, op: "initialize", data }];
const hash = (ds: string, entries: unknown) => [{ step: 1, id: "H", ds, op: "initialize", entries }];
const size = (s: TableState) => s.buckets.flat().length;

describe("graph initialize", () => {
  it("accepts edges as [from, to] arrays", () => {
    const s = graph({ vertices: ["A", "B", "C"], edges: [[0, 1], [1, 2]] });
    clean(s);
    const g = finalState<GraphState>(s, "G");
    expect(Object.values(g.edges).map((e) => `${e.source}-${e.target}`)).toEqual(["v1-v2", "v2-v3"]);
  });
  it("accepts edges as { from, to } objects", () => {
    const s = graph({ vertices: ["A", "B", "C"], edges: [{ from: 0, to: 1 }, { from: 1, to: 2 }] });
    clean(s);
    expect(Object.keys(finalState<GraphState>(s, "G").edges)).toHaveLength(2);
  });
  it("accepts weights in both shapes once the graph is weighted", () => {
    const s = [{ step: 1, id: "G", ds: "graph", op: "setProps", props: { weighted: true } }, { step: 2, id: "G", op: "initialize", data: { vertices: ["A", "B", "C"], edges: [[0, 1, 5], { from: 1, to: 2, weight: 7 }] } }];
    clean(s);
    expect(Object.values(finalState<GraphState>(s, "G").edges).map((e) => e.weight)).toEqual([5, 7]);
  });
  it("rejects a malformed edge with the existing message, without throwing", () => {
    const s = graph({ vertices: ["A", "B"], edges: [[0]] });
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("edge 0 must be [from, to]");
  });
  it("keeps the engine's own rule: no weights in an unweighted graph", () => {
    const s = graph({ vertices: ["A", "B"], edges: [[0, 1, 3]] });
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("unweighted");
  });
  it("rejects null data and null props instead of throwing", () => {
    expect(analyzeScript(text(graph(null))).rejectedOps).toBe(1);
    const props = [{ step: 1, id: "G", ds: "graph", op: "setProps", props: null }];
    expect(analyzeScript(text(props)).rejectedOps).toBe(1);
    expect(rejections(props)[0]).toContain("props must be an object");
  });
});

describe("tree initialize", () => {
  it("turns an array into values (bst inserts them)", () => {
    const s = tree("bst", [10, 5, 15]);
    clean(s);
    const t = finalState<TreeState>(s, "T");
    expect(t.type).toBe("bst");
    expect(Object.keys(t.nodes)).toHaveLength(3);
    expect(t.nodes[t.root as string].value).toBe(10);
  });
  it("fills a binary tree level by level", () => {
    const s = tree("tree", [1, 2, 3]);
    clean(s);
    const t = finalState<TreeState>(s, "T");
    expect(t.nodes[t.root as string].value).toBe(1);
    expect(t.nodes[t.nodes[t.root as string].left as string].value).toBe(2);
  });
  it("turns { value, left, right } into a shape", () => {
    const s = tree("tree", { value: 10, left: { value: 5 } });
    clean(s);
    expect(Object.keys(finalState<TreeState>(s, "T").nodes)).toHaveLength(2);
  });
  it("still accepts the engine's own { kind } form", () => {
    clean(tree("bst", { kind: "values", values: [3, 1, 2] }));
  });
  it("rejects a shape that is neither, without throwing", () => {
    const s = tree("tree", "hello");
    expect(analyzeScript(text(s)).rejectedOps).toBe(1);
    expect(rejections(s)[0]).toContain("JSON array of values");
  });
});

describe("hash initialize", () => {
  it("map: [[key, value], ...]", () => {
    const s = hash("map", [["apple", 1], ["pear", 2]]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(2);
  });
  it("map: { key: value }", () => {
    const s = hash("map", { apple: 1, pear: 2 });
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(2);
  });
  it("map: the engine's own [{ key, value }] form is still accepted", () => {
    const s = hash("map", [{ key: "a", value: 1 }]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(1);
  });
  it("set: [key, ...] keeps 1 and \"1\" apart", () => {
    const s = hash("set", [1, "1", 10]);
    clean(s);
    expect(size(finalState<TableState>(s, "H"))).toBe(3);
  });
  it("rejects shapes of the wrong kind, without throwing", () => {
    const badMap = hash("map", [1, 2]);
    expect(analyzeScript(text(badMap)).rejectedOps).toBe(1);
    expect(rejections(badMap)[0]).toContain("[key, value] pair");
    const badSet = hash("set", { a: 1 });
    expect(analyzeScript(text(badSet)).rejectedOps).toBe(1);
    expect(rejections(badSet)[0]).toContain("needs a JSON array");
  });
});

/* R6-MANAGED: random values respect the spec; graph editing stays valid. */
import { describe, expect, it } from "vitest";
import { validateForgeFieldValue, type ForgeInputField } from "@algoforge/contracts";
import { addEdge, addVertex, parseIntList, parseWholeNumber, randomValue, removeVertex, setEdgeWeight, asGraph, type FieldOf } from "./fields";

const FIELDS: ForgeInputField[] = [
  { kind: "int", name: "t", label: "T", min: -5, max: 5, default: 0 },
  { kind: "int", name: "one", label: "One", min: 7, max: 7, default: 7 },
  { kind: "intArray", name: "a", label: "A", minLength: 2, maxLength: 9, min: -9, max: 9, default: [1, 2] },
  { kind: "intArray", name: "s", label: "S", minLength: 2, maxLength: 5, min: 0, max: 5, sorted: true, unique: true, default: [0, 1] },
  { kind: "intArray", name: "u", label: "U", minLength: 3, maxLength: 12, min: 1, max: 4, unique: true, default: [1, 2, 3] },
  { kind: "string", name: "w", label: "W", maxLength: 3, default: "ab" },
  { kind: "bool", name: "b", label: "B", default: true },
  { kind: "graph", name: "g", label: "G", maxVertices: 5, maxEdges: 4, default: { vertices: ["A", "B"], edges: [[0, 1]] } },
  { kind: "graph", name: "gd", label: "GD", maxVertices: 6, maxEdges: 10, directed: true, weighted: true, default: { vertices: ["A", "B"], edges: [[0, 1, 2]] } },
  { kind: "graph", name: "g1", label: "G1", maxVertices: 1, maxEdges: 0, default: { vertices: ["A"], edges: [] } },
];

describe("randomValue", () => {
  it.each(FIELDS.map((f) => [f.name, f] as const))("always satisfies the constraints of %s", (_name, field) => {
    for (let i = 0; i < 300; i++) expect(validateForgeFieldValue(field, randomValue(field))).toBeNull();
  });
  it("is deterministic for a fixed rng", () => {
    const rng = () => 0.5;
    const f = FIELDS[2];
    expect(randomValue(f, rng)).toEqual(randomValue(f, rng));
  });
  it("falls back to the default when the spec cannot be met", () => {
    const impossible: ForgeInputField = { kind: "intArray", name: "x", label: "X", minLength: 5, maxLength: 5, min: 0, max: 2, unique: true, default: [0, 1, 2, 0, 1] };
    expect(randomValue(impossible)).toEqual(impossible.default);
  });
});

describe("parsing", () => {
  it("parses whole numbers only", () => {
    expect(parseWholeNumber(" -12 ")).toBe(-12);
    for (const bad of ["", "1.5", "abc", "1e3", "--1"]) expect(parseWholeNumber(bad)).toBeNull();
  });
  it("parses comma/space separated lists and reports the bad item", () => {
    expect(parseIntList("5, 3 8,1")).toEqual({ ok: true, values: [5, 3, 8, 1] });
    expect(parseIntList("[1,2]")).toEqual({ ok: true, values: [1, 2] });
    expect(parseIntList("")).toEqual({ ok: true, values: [] });
    expect(parseIntList("1, x")).toMatchObject({ ok: false });
  });
});

describe("graph editing", () => {
  const field = FIELDS[7] as FieldOf<"graph">;
  const weighted = FIELDS[8] as FieldOf<"graph">;
  const valid = (f: FieldOf<"graph">, g: unknown) => validateForgeFieldValue(f, g);
  it("add and remove keep the graph valid and re-index edges", () => {
    let g = asGraph(field.default);
    g = addVertex(g, field)!;
    g = addEdge(g, field)!;
    expect(valid(field, g)).toBeNull();
    const removed = removeVertex(g, 0)!;
    expect(removed.vertices.length).toBe(2);
    expect(valid(field, removed)).toBeNull();
  });
  it("respects the limits and never removes the last vertex", () => {
    let g = asGraph(field.default);
    while (addVertex(g, field)) g = addVertex(g, field)!;
    expect(g.vertices.length).toBe(field.maxVertices);
    while (addEdge(g, field)) g = addEdge(g, field)!;
    expect(g.edges.length).toBe(field.maxEdges);
    expect(removeVertex({ vertices: ["A"], edges: [] }, 0)).toBeNull();
  });
  it("weighted edges carry a weight", () => {
    let g = addEdge(asGraph({ vertices: ["A", "B", "C"], edges: [] }), weighted)!;
    g = setEdgeWeight(g, 0, 7);
    expect(g.edges[0]).toEqual([0, 1, 7]);
    expect(valid(weighted, g)).toBeNull();
  });
});

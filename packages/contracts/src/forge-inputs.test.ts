/* R5-MANAGED: ForgeCode input validation across all five kinds, the spec schema and the request/response contracts. */
import { describe, expect, it } from "vitest";
import { ForgeInputSpecSchema, GenerateForgeRequestSchema, GenerateForgeResponseSchema, type ForgeInputField } from "./forge";
import { validateForgeInputs } from "./forge-inputs";

type Kind<K extends ForgeInputField["kind"]> = Extract<ForgeInputField, { kind: K }>;
const int = (o: Partial<Kind<"int">> = {}): ForgeInputField => ({ kind: "int", name: "target", label: "Target", min: 0, max: 9, default: 3, ...o });
const arr = (o: Partial<Kind<"intArray">> = {}): ForgeInputField => ({ kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 5, min: -9, max: 9, default: [3, 1, 2], ...o });
const str = (o: Partial<Kind<"string">> = {}): ForgeInputField => ({ kind: "string", name: "word", label: "Word", maxLength: 5, default: "abc", ...o });
const bool = (o: Partial<Kind<"bool">> = {}): ForgeInputField => ({ kind: "bool", name: "flag", label: "Flag", default: false, ...o });
const graph = (o: Partial<Kind<"graph">> = {}): ForgeInputField => ({
  kind: "graph", name: "g", label: "Graph", maxVertices: 4, maxEdges: 3, default: { vertices: ["A", "B", "C"], edges: [[0, 1], [1, 2]] }, ...o,
});

const problems = (field: ForgeInputField, value: unknown): string[] => {
  const r = validateForgeInputs([field], { [field.name]: value });
  return r.ok ? [] : r.errors.map((e) => `${e.field} ${e.message}`);
};

describe("validateForgeInputs", () => {
  it("accepts a valid value of every kind", () => {
    expect(problems(int(), 4)).toEqual([]);
    expect(problems(arr(), [1, 2, 3])).toEqual([]);
    expect(problems(str(), "hello")).toEqual([]);
    expect(problems(bool(), true)).toEqual([]);
    expect(problems(graph(), { vertices: ["A", "B"], edges: [[0, 1]] })).toEqual([]);
  });
  it("rejects what is not an object, unknown fields and missing fields", () => {
    expect(validateForgeInputs([int()], [] as unknown).ok).toBe(false);
    expect(validateForgeInputs([int()], null).ok).toBe(false);
    const unknown = validateForgeInputs([int()], { target: 1, extra: 2 });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.errors[0]).toMatchObject({ field: "extra" });
    const missing = validateForgeInputs([int()], {});
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors[0]).toMatchObject({ field: "target", message: "is required." });
  });
  it("int: whole numbers inside the range only, never coerced", () => {
    for (const bad of ["5", 5.5, Number.NaN, Infinity, null, undefined, 10, -1]) expect(problems(int(), bad).length).toBe(1);
  });
  it("intArray: length, element range, sorted and unique", () => {
    expect(problems(arr(), [1]).length).toBe(1);
    expect(problems(arr(), [1, 2, 3, 4, 5, 6]).length).toBe(1);
    expect(problems(arr(), [1, "2"]).length).toBe(1);
    expect(problems(arr(), [1, 99]).length).toBe(1);
    expect(problems(arr(), [1, 1.5]).length).toBe(1);
    expect(problems(arr(), "1,2")).toHaveLength(1);
    expect(problems(arr({ sorted: true }), [3, 1])).toEqual(["arr must be sorted in ascending order."]);
    expect(problems(arr({ sorted: true }), [1, 1, 3])).toEqual([]);
    expect(problems(arr({ unique: true }), [1, 1])).toEqual(["arr must not contain duplicates."]);
  });
  it("string and bool are strict", () => {
    expect(problems(str(), "toolong").length).toBe(1);
    expect(problems(str(), 5).length).toBe(1);
    expect(problems(bool(), "true").length).toBe(1);
    expect(problems(bool(), 1).length).toBe(1);
  });
  it("graph: vertices, edge bounds, weights and unknown properties", () => {
    const g = (v: unknown) => problems(graph(), v);
    expect(g({ vertices: [], edges: [] }).length).toBe(1);
    expect(g({ vertices: ["A", "B", "C", "D", "E"], edges: [] }).length).toBe(1);
    expect(g({ vertices: ["A", 1], edges: [] }).length).toBe(1);
    expect(g({ vertices: ["A", "B"], edges: [[0, 2]] }).length).toBe(1);
    expect(g({ vertices: ["A", "B"], edges: [[0, 1, 5]] }).length).toBe(1);
    expect(g({ vertices: ["A", "B"], edges: [[0, 1], [0, 1], [0, 1], [0, 1]] }).length).toBe(1);
    expect(g({ vertices: ["A", "B"], edges: [], extra: 1 }).length).toBe(1);
    expect(g("nope").length).toBe(1);
    const w = graph({ weighted: true });
    expect(problems(w, { vertices: ["A", "B"], edges: [[0, 1, 7]] })).toEqual([]);
    expect(problems(w, { vertices: ["A", "B"], edges: [[0, 1]] }).length).toBe(1);
    expect(problems(w, { vertices: ["A", "B"], edges: [[0, 1, 5000]] }).length).toBe(1);
  });
  it("reports every problem with its field name", () => {
    const r = validateForgeInputs([int(), bool()], { target: 99, flag: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.field)).toEqual(["target", "flag"]);
  });
});

describe("ForgeInputSpecSchema", () => {
  const ok = (v: unknown) => ForgeInputSpecSchema.safeParse(v).success;
  const named = (n: number): ForgeInputField[] => Array.from({ length: n }, (_, i) => int({ name: `n${i}` }));
  it("accepts up to 8 fields and an empty spec", () => {
    expect(ok([])).toBe(true);
    expect(ok(named(8))).toBe(true);
    expect(ok([int(), arr(), str(), bool(), graph()])).toBe(true);
  });
  it("rejects more than 8 fields and duplicate names", () => {
    expect(ok(named(9))).toBe(false);
    expect(ok([int(), int()])).toBe(false);
  });
  it("rejects inconsistent or malformed fields", () => {
    expect(ok([int({ default: 99 })])).toBe(false);
    expect(ok([int({ min: 5, max: 1, default: 3 })])).toBe(false);
    expect(ok([arr({ minLength: 4, maxLength: 2 })])).toBe(false);
    expect(ok([arr({ default: [1] })])).toBe(false);
    expect(ok([arr({ sorted: true, default: [3, 1, 2] })])).toBe(false);
    expect(ok([str({ default: "far too long" })])).toBe(false);
    expect(ok([graph({ default: { vertices: ["A"], edges: [[0, 3]] } })])).toBe(false);
    expect(ok([int({ name: "1bad" })])).toBe(false);
    expect(ok([int({ name: "constructor" })])).toBe(false);
    expect(ok([int({ label: "" })])).toBe(false);
    expect(ok([{ kind: "float", name: "x", label: "X", default: 1 }])).toBe(false);
    expect(ok("nope")).toBe(false);
  });
});

describe("GenerateForgeRequest / Response", () => {
  it("request follows the visualize contract", () => {
    expect(GenerateForgeRequestSchema.safeParse({ code: "let a = 1;", language: "javascript" }).success).toBe(true);
    expect(GenerateForgeRequestSchema.safeParse({ code: "   ", language: "javascript" }).success).toBe(false);
    expect(GenerateForgeRequestSchema.safeParse({ code: "a\n".repeat(150), language: "python" }).success).toBe(false);
    expect(GenerateForgeRequestSchema.safeParse({ code: "x", language: "ruby" }).success).toBe(false);
  });
  const response = { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: [arr()], inputs: { arr: [3, 1, 2] }, cached: false };
  it("response carries forgeCode, inputSpec, inputs and cached", () => {
    expect(GenerateForgeResponseSchema.safeParse(response).success).toBe(true);
    expect(GenerateForgeResponseSchema.safeParse({ ...response, cached: undefined }).success).toBe(false);
    expect(GenerateForgeResponseSchema.safeParse({ ...response, forgeCode: "" }).success).toBe(false);
    expect(GenerateForgeResponseSchema.safeParse({ ...response, forgeCode: "x".repeat(8001) }).success).toBe(false);
  });
  it("response rejects inputs that break their own spec", () => {
    expect(GenerateForgeResponseSchema.safeParse({ ...response, inputs: { arr: [99, 1] } }).success).toBe(false);
    expect(GenerateForgeResponseSchema.safeParse({ ...response, inputs: {} }).success).toBe(false);
    expect(GenerateForgeResponseSchema.safeParse({ ...response, inputs: { arr: [1, 2], z: 1 } }).success).toBe(false);
  });
});

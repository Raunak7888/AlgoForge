/* R9-MANAGED: structured algorithm content and the new algorithm fields. */
import { describe, expect, it } from "vitest";
import {
  AlgorithmContentSchema,
  AlgorithmDetailResponseSchema,
  CreateAlgorithmRequestSchema,
  UpdateAlgorithmRequestSchema,
} from "./algorithms";

const content = {
  overview: "What it does.",
  howItWorks: "1. Step one.\n2. Step two.",
  pseudocode: "procedure f(A)\n  return A",
  useCases: ["A real use."],
  pitfalls: ["A real mistake."],
  variants: [{ name: "Variant", note: "How it differs." }],
  prerequisites: ["linear-search"],
  relatedSlugs: ["binary-search"],
};
const spec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 5, min: 0, max: 9, default: [3, 1, 2] }];
const base = {
  slug: "x",
  name: "X",
  description: "d",
  categoryId: "sorting",
  complexity: { time: { best: "O(1)", average: "O(1)", worst: "O(1)" }, space: "O(1)" },
  displayCodes: [{ language: "javascript", code: "x" }],
};
const ok = (v: unknown) => AlgorithmContentSchema.safeParse(v).success;

describe("AlgorithmContentSchema", () => {
  it("accepts valid content", () => expect(ok(content)).toBe(true));
  it("accepts empty prerequisites, related slugs and variants", () => {
    expect(ok({ ...content, prerequisites: [], relatedSlugs: [], variants: [] })).toBe(true);
  });
  it("rejects a missing or empty required text", () => {
    expect(ok({ ...content, overview: "" })).toBe(false);
    expect(ok({ ...content, pseudocode: "   " })).toBe(false);
    const { howItWorks: _drop, ...rest } = content;
    expect(ok(rest)).toBe(false);
  });
  it("needs at least one use case and one pitfall", () => {
    expect(ok({ ...content, useCases: [] })).toBe(false);
    expect(ok({ ...content, pitfalls: [] })).toBe(false);
  });
  it("validates slug formats and refuses repeats", () => {
    expect(ok({ ...content, relatedSlugs: ["Not A Slug"] })).toBe(false);
    expect(ok({ ...content, prerequisites: ["a", "a"] })).toBe(false);
  });
  it("validates nested variants", () => {
    expect(ok({ ...content, variants: [{ name: "x" }] })).toBe(false);
    expect(ok({ ...content, variants: [{ name: "x", note: "y", extra: 1 }] })).toBe(false);
  });
  it("rejects unknown keys and over-long text", () => {
    expect(ok({ ...content, surprise: 1 })).toBe(false);
    expect(ok({ ...content, overview: "x".repeat(1501) })).toBe(false);
  });
});

describe("algorithm requests and responses", () => {
  it("create accepts content and a complete ForgeCode trio", () => {
    expect(CreateAlgorithmRequestSchema.safeParse({ ...base, content }).success).toBe(true);
    expect(CreateAlgorithmRequestSchema.safeParse({ ...base, content, forgeCode: 'viz.array("A", inputs.arr);', inputSpec: spec, defaultInputs: { arr: [3, 1, 2] } }).success).toBe(true);
  });
  it("create rejects a partial ForgeCode trio and inputs that break the spec", () => {
    expect(CreateAlgorithmRequestSchema.safeParse({ ...base, forgeCode: "x" }).success).toBe(false);
    expect(CreateAlgorithmRequestSchema.safeParse({ ...base, forgeCode: "x", inputSpec: spec, defaultInputs: { arr: [99, 1] } }).success).toBe(false);
  });
  it("create rejects malformed content", () => {
    expect(CreateAlgorithmRequestSchema.safeParse({ ...base, content: { ...content, useCases: [] } }).success).toBe(false);
  });
  it("update accepts null to clear and a new content", () => {
    expect(UpdateAlgorithmRequestSchema.safeParse({ content: null, forgeCode: null, inputSpec: null, defaultInputs: null }).success).toBe(true);
    expect(UpdateAlgorithmRequestSchema.safeParse({ content }).success).toBe(true);
    expect(UpdateAlgorithmRequestSchema.safeParse({ content: { overview: "x" } }).success).toBe(false);
  });
  it("detail accepts a row with content and an old row without", () => {
    const detail = {
      id: "i", slug: "s", name: "n", description: "d", difficulty: "beginner", categoryId: "c", categoryLabel: "C", isPublished: true,
      complexity: null, displayCode: null, displayCodes: [], tags: [], script: null, scriptVersion: 1,
    };
    expect(AlgorithmDetailResponseSchema.safeParse(detail).success).toBe(true);
    expect(AlgorithmDetailResponseSchema.safeParse({ ...detail, content, forgeCode: null, inputSpec: null, defaultInputs: null }).success).toBe(true);
    expect(AlgorithmDetailResponseSchema.safeParse({ ...detail, content: { overview: "x" } }).success).toBe(false);
  });
});

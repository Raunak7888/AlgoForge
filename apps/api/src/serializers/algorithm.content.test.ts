/* R9-MANAGED: the detail response carries structured content; old and damaged rows stay readable. */
import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { serializeAlgorithmDetail } from "./algorithm";

const content = {
  overview: "o", howItWorks: "h", pseudocode: "p", useCases: ["u"], pitfalls: ["p"], variants: [], prerequisites: [], relatedSlugs: [],
};
const spec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 5, min: 0, max: 9, default: [3, 1, 2] }];
const row = (extra: Record<string, unknown> = {}) =>
  ({
    id: "11111111-1111-1111-1111-111111111111", slug: "x", name: "X", description: "d", difficulty: "beginner", categoryId: "sorting",
    category: { label: "Sorting" }, isPublished: true, publishedAt: null, timeBest: "O(1)", timeAverage: "O(1)", timeWorst: "O(1)",
    spaceComplexity: "O(1)", script: "[]", scriptVersion: 1, content: null, forgeCode: null, inputSpec: null, defaultInputs: null,
    displayCodes: [{ language: "javascript", code: "x" }], tags: [], ...extra,
  }) as never;

describe("serializeAlgorithmDetail (R9)", () => {
  it("returns structured content", () => {
    expect(serializeAlgorithmDetail(row({ content })).content).toEqual(content);
  });
  it("an old row with null content is readable", () => {
    const d = serializeAlgorithmDetail(row());
    expect(d.content).toBeNull();
    expect(d.forgeCode).toBeNull();
  });
  it("stored content that no longer fits the contract is served as null, not as an error", () => {
    expect(serializeAlgorithmDetail(row({ content: { overview: 1 } })).content).toBeNull();
  });
  it("serves ForgeCode, spec and inputs together, or none of them", () => {
    const full = serializeAlgorithmDetail(row({ forgeCode: 'viz.array("A", inputs.arr);', inputSpec: spec, defaultInputs: { arr: [3, 1, 2] } }));
    expect(full.forgeCode).toBe('viz.array("A", inputs.arr);');
    expect(full.defaultInputs).toEqual({ arr: [3, 1, 2] });
    const partial = serializeAlgorithmDetail(row({ forgeCode: "x", inputSpec: null, defaultInputs: null }));
    expect(partial.forgeCode).toBeNull();
    expect(partial.inputSpec).toBeNull();
  });
});

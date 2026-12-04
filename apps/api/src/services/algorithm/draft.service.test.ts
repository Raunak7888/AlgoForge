/* R9-MANAGED: the draft service returns validated drafts, rejects bad AI output, and never saves or publishes. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../../test-fixtures/scripts";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  release: vi.fn(async () => undefined),
  reserve: vi.fn(),
  record: vi.fn(async () => undefined),
  findBySlugExists: vi.fn(),
  listSlugs: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  findCategory: vi.fn(),
}));
vi.mock("../../config/env", () => ({ env: { ai: { visualizeTimeoutMs: 1000, visualizeMaxOutputTokens: 1000 } } }));
vi.mock("../ai.service", () => ({ aiService: { generateTextWithUsage: mocks.generate } }));
vi.mock("../ai-usage.service", () => ({ aiUsageService: { record: mocks.record } }));
vi.mock("../quota.service", () => ({ quotaService: { reserve: mocks.reserve } }));
vi.mock("../../repositories/algorithm.repository", () => ({
  algorithmRepository: { findBySlugExists: mocks.findBySlugExists, listSlugs: mocks.listSlugs, create: mocks.create, update: mocks.update },
}));
vi.mock("../../repositories/category.repository", () => ({ categoryRepository: { findByIdentifier: mocks.findCategory } }));
vi.mock("../../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { algorithmDraftService, slugify } from "./draft.service";

const CONTENT = {
  overview: "o", howItWorks: "h", pseudocode: "p", useCases: ["u"], pitfalls: ["p"], variants: [], prerequisites: [], relatedSlugs: ["binary-search"],
};
const GOOD = {
  description: "d", difficulty: "beginner", tags: ["t"],
  complexity: { time: { best: "O(1)", average: "O(1)", worst: "O(1)" }, space: "O(1)" },
  javascript: "function f() {}", python: "def f(): pass", content: CONTENT, script: JSON.parse(CLEAN_SCRIPT),
};
const answer = (value: unknown) => ({ content: typeof value === "string" ? value : JSON.stringify(value), usage: { tokensIn: 2, tokensOut: 3 } });
const input = { name: "Heap Sort", categoryId: "sorting" };

describe("algorithmDraftService.draft", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.release.mockResolvedValue(undefined);
    mocks.reserve.mockResolvedValue({ snapshot: {}, release: mocks.release });
    mocks.record.mockResolvedValue(undefined);
    mocks.findCategory.mockResolvedValue({ id: "sorting", label: "Sorting" });
    mocks.findBySlugExists.mockResolvedValue(null);
    mocks.listSlugs.mockResolvedValue(["binary-search", "merge-sort"]);
  });

  it("slugifies names", () => {
    expect(slugify("Heap Sort!")).toBe("heap-sort");
    expect(slugify("  0/1 Knapsack ")).toBe("0-1-knapsack");
  });
  it("returns a validated draft that is not published, and never creates or updates an algorithm", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    const res = await algorithmDraftService.draft("u1", input);
    expect(res.isPublished).toBe(false);
    expect(res.draft.slug).toBe("heap-sort");
    expect(res.draft.displayCodes.map((c) => c.language)).toEqual(["javascript", "python"]);
    expect(typeof res.draft.script).toBe("string");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.reserve).toHaveBeenCalledWith("u1", "visualize");
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("rejects invalid AI output after one retry, saves nothing, and releases the quota", async () => {
    mocks.generate.mockResolvedValue(answer("this is not json"));
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT", details: [{ path: "answer" }] });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("rejects a script with rejected operations (strict gate), listing the problem", async () => {
    mocks.generate.mockResolvedValue(answer({ ...GOOD, script: JSON.parse(DIRTY_SCRIPT) }));
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(mocks.release).toHaveBeenCalled();
  });
  it("rejects invalid ForgeCode and unknown related slugs", async () => {
    const spec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 5, min: 0, max: 9, default: [3, 1, 2] }];
    mocks.generate.mockResolvedValue(answer({ ...GOOD, forgeCode: 'fetch("/x");', inputSpec: spec, defaultInputs: { arr: [3, 1, 2] } }));
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    mocks.generate.mockResolvedValue(answer({ ...GOOD, content: { ...CONTENT, relatedSlugs: ["made-up"] } }));
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
  });
  it("retries once with the problems and accepts a corrected answer", async () => {
    mocks.generate.mockResolvedValueOnce(answer("nope")).mockResolvedValueOnce(answer(GOOD));
    const res = await algorithmDraftService.draft("u1", input);
    expect(res.isPublished).toBe(false);
    const second = mocks.generate.mock.calls[1][0] as { role: string }[];
    expect(second.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(mocks.record).toHaveBeenCalledWith("u1", "visualize", { tokensIn: 4, tokensOut: 6 });
  });
  it("refuses an unknown category and a slug that already exists, without spending quota", async () => {
    mocks.findCategory.mockResolvedValue(null);
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ statusCode: 400 });
    mocks.findCategory.mockResolvedValue({ id: "sorting", label: "Sorting" });
    mocks.findBySlugExists.mockResolvedValue({ id: "x" });
    await expect(algorithmDraftService.draft("u1", input)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
  it("releases the quota when the provider fails", async () => {
    mocks.generate.mockRejectedValue(new Error("down"));
    await expect(algorithmDraftService.draft("u1", input)).rejects.toThrow("down");
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
});

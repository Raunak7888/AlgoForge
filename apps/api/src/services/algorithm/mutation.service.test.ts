/* R9-MANAGED: create and update persist the new fields and enforce the full publication gate. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateAlgorithmRequest } from "@algoforge/contracts";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../../test-fixtures/scripts";

vi.mock("@algoforge/db", () => ({
  Prisma: { DbNull: "DB_NULL" },
  Difficulty: { beginner: "beginner", intermediate: "intermediate", advanced: "advanced" },
}));
vi.mock("../../repositories/algorithm.repository", () => ({
  algorithmRepository: { findById: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), findBySlugExists: vi.fn() },
}));
vi.mock("../../repositories/category.repository", () => ({ categoryRepository: { findByIdentifier: vi.fn(async () => ({ id: "sorting" })) } }));
vi.mock("../../serializers/algorithm", () => ({ serializeAlgorithmDetail: (row: unknown) => row }));
vi.mock("../lib/cache-version", () => ({ bumpCacheVersion: vi.fn(async () => 1), getCacheVersion: vi.fn(async () => 1) }));
vi.mock("../lib/layered-cache", () => ({ layeredCache: { del: vi.fn(async () => undefined), get: vi.fn(), set: vi.fn() } }));

import { algorithmRepository } from "../../repositories/algorithm.repository";
import { createAlgorithm, updateAlgorithm } from "./mutation.service";

const CONTENT = {
  overview: "o", howItWorks: "h", pseudocode: "p", useCases: ["u"], pitfalls: ["p"], variants: [], prerequisites: [], relatedSlugs: [],
};
const SPEC = [{ kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 5, min: 0, max: 9, default: [3, 1, 2] }];
const GOOD_FORGE = 'const a = viz.array("A", inputs.arr);';

const base = {
  slug: "x",
  name: "X",
  description: "d",
  categoryId: "sorting",
  complexity: { time: { best: "O(1)", average: "O(1)", worst: "O(1)" }, space: "O(1)" },
  displayCodes: [{ language: "javascript", code: "x" }],
} as CreateAlgorithmRequest;
const publishable = { ...base, isPublished: true, script: CLEAN_SCRIPT, content: CONTENT } as CreateAlgorithmRequest;

const existing = (isPublished: boolean, script: string | null, extra: Record<string, unknown> = {}) =>
  vi.mocked(algorithmRepository.findById).mockResolvedValue({
    id: "a1", slug: "x", isPublished, script, content: CONTENT, forgeCode: null, inputSpec: null, defaultInputs: null, ...extra,
  } as never);

describe("createAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.create).mockResolvedValue({} as never);
    vi.mocked(algorithmRepository.findBySlugExists).mockResolvedValue({ id: "z" } as never);
  });
  it("refuses a published algorithm whose script has a rejected operation", async () => {
    await expect(createAlgorithm({ ...publishable, script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.create).not.toHaveBeenCalled();
  });
  it("allows a published algorithm with content and a clean script", async () => {
    await expect(createAlgorithm(publishable)).resolves.toBeDefined();
  });
  it("allows an unpublished draft whose script only has rejected operations", async () => {
    await expect(createAlgorithm({ ...base, isPublished: false, script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
  it("refuses to publish without content", async () => {
    const { content: _c, ...noContent } = publishable;
    await expect(createAlgorithm(noContent as CreateAlgorithmRequest)).rejects.toMatchObject({ statusCode: 400, details: [{ path: "content" }] });
  });
  it("refuses an unknown prerequisite slug and says which", async () => {
    vi.mocked(algorithmRepository.findBySlugExists).mockResolvedValue(null as never);
    const input = { ...publishable, content: { ...CONTENT, prerequisites: ["nope"] } } as CreateAlgorithmRequest;
    await expect(createAlgorithm(input)).rejects.toMatchObject({ statusCode: 400, details: [{ path: "content.prerequisites", message: expect.stringContaining("nope") }] });
  });
  it("refuses an unknown related slug", async () => {
    vi.mocked(algorithmRepository.findBySlugExists).mockResolvedValue(null as never);
    const input = { ...publishable, content: { ...CONTENT, relatedSlugs: ["nope"] } } as CreateAlgorithmRequest;
    await expect(createAlgorithm(input)).rejects.toMatchObject({ statusCode: 400, details: [{ path: "content.relatedSlugs" }] });
  });
  it("refuses invalid ForgeCode", async () => {
    const input = { ...publishable, forgeCode: 'fetch("/api");', inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } as unknown as CreateAlgorithmRequest;
    await expect(createAlgorithm(input)).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.create).not.toHaveBeenCalled();
  });
  it("persists content, forgeCode, inputSpec and defaultInputs", async () => {
    const input = { ...publishable, forgeCode: GOOD_FORGE, inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } as unknown as CreateAlgorithmRequest;
    await createAlgorithm(input);
    expect(algorithmRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ content: CONTENT, forgeCode: GOOD_FORGE, inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } }),
    );
  });
});

describe("updateAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.update).mockResolvedValue({} as never);
    vi.mocked(algorithmRepository.findBySlugExists).mockResolvedValue({ id: "z" } as never);
  });
  it("refuses publishing a draft that carries a dirty script", async () => {
    existing(false, DIRTY_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.update).not.toHaveBeenCalled();
  });
  it("refuses publishing a draft that has no content", async () => {
    existing(false, CLEAN_SCRIPT, { content: null });
    await expect(updateAlgorithm("a1", { isPublished: true })).rejects.toMatchObject({ statusCode: 400, details: [{ path: "content" }] });
  });
  it("refuses a dirty script for an already published algorithm", async () => {
    existing(true, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
  });
  it("allows a dirty script on a draft that stays a draft", async () => {
    existing(false, null, { content: null });
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
  it("allows publishing a complete draft", async () => {
    existing(false, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).resolves.toBeDefined();
  });
  it("does not re-check a published algorithm that is only renamed", async () => {
    existing(true, DIRTY_SCRIPT, { content: null });
    await expect(updateAlgorithm("a1", { name: "Renamed" })).resolves.toBeDefined();
  });
  it("persists new content and clears the JSON fields with SQL NULL", async () => {
    existing(false, null, { content: null });
    await updateAlgorithm("a1", { content: CONTENT, inputSpec: null, defaultInputs: null, forgeCode: null });
    expect(algorithmRepository.update).toHaveBeenCalledWith(
      "a1",
      expect.objectContaining({ content: CONTENT, inputSpec: "DB_NULL", defaultInputs: "DB_NULL", forgeCode: null }),
    );
  });
});

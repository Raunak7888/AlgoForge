/* R3-MANAGED: create and update enforce the strict gate only for published algorithms. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CreateAlgorithmRequest } from "@algoforge/contracts";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../../test-fixtures/scripts";

vi.mock("@algoforge/db", () => ({ Prisma: {}, Difficulty: { beginner: "beginner", intermediate: "intermediate", advanced: "advanced" } }));
vi.mock("../../repositories/algorithm.repository", () => ({
  algorithmRepository: { findById: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
}));
vi.mock("../../repositories/category.repository", () => ({ categoryRepository: { findByIdentifier: vi.fn(async () => ({ id: "sorting" })) } }));
vi.mock("../../serializers/algorithm", () => ({ serializeAlgorithmDetail: (row: unknown) => row }));
vi.mock("../lib/cache-version", () => ({ bumpCacheVersion: vi.fn(async () => 1), getCacheVersion: vi.fn(async () => 1) }));
vi.mock("../lib/layered-cache", () => ({ layeredCache: { del: vi.fn(async () => undefined), get: vi.fn(), set: vi.fn() } }));

import { algorithmRepository } from "../../repositories/algorithm.repository";
import { createAlgorithm, updateAlgorithm } from "./mutation.service";

const base = {
  slug: "x",
  name: "X",
  description: "d",
  categoryId: "sorting",
  complexity: { time: { best: "O(1)", average: "O(1)", worst: "O(1)" }, space: "O(1)" },
  displayCodes: [{ language: "javascript", code: "x" }],
} as CreateAlgorithmRequest;

const existing = (isPublished: boolean, script: string | null) => vi.mocked(algorithmRepository.findById).mockResolvedValue({ id: "a1", isPublished, script } as never);

describe("createAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.create).mockResolvedValue({} as never);
  });
  it("refuses a published algorithm whose script has a rejected operation", async () => {
    await expect(createAlgorithm({ ...base, isPublished: true, script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.create).not.toHaveBeenCalled();
  });
  it("allows a published algorithm with a clean script", async () => {
    await expect(createAlgorithm({ ...base, isPublished: true, script: CLEAN_SCRIPT })).resolves.toBeDefined();
  });
  it("allows an unpublished draft whose script only has rejected operations", async () => {
    await expect(createAlgorithm({ ...base, isPublished: false, script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
});

describe("updateAlgorithm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(algorithmRepository.update).mockResolvedValue({} as never);
  });
  it("refuses publishing a draft that carries a dirty script", async () => {
    existing(false, DIRTY_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).rejects.toMatchObject({ statusCode: 400 });
    expect(algorithmRepository.update).not.toHaveBeenCalled();
  });
  it("refuses a dirty script for an already published algorithm", async () => {
    existing(true, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).rejects.toMatchObject({ statusCode: 400 });
  });
  it("allows a dirty script on a draft that stays a draft", async () => {
    existing(false, null);
    await expect(updateAlgorithm("a1", { script: DIRTY_SCRIPT })).resolves.toBeDefined();
  });
  it("allows publishing a draft with a clean script", async () => {
    existing(false, CLEAN_SCRIPT);
    await expect(updateAlgorithm("a1", { isPublished: true })).resolves.toBeDefined();
  });
  it("does not re-check a published algorithm that is only renamed", async () => {
    existing(true, DIRTY_SCRIPT);
    await expect(updateAlgorithm("a1", { name: "Renamed" })).resolves.toBeDefined();
  });
});

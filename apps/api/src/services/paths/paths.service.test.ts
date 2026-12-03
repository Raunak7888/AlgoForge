/* R10-MANAGED: published paths come back in position order, unknown paths are 404, results are cached. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findPublished: vi.fn(), findPublishedBySlug: vi.fn(), store: new Map<string, unknown>() }));
vi.mock("../../repositories/paths.repository", () => ({ pathsRepository: { findPublished: m.findPublished, findPublishedBySlug: m.findPublishedBySlug } }));
vi.mock("../lib/cache-version", () => ({ getCacheVersion: vi.fn(async () => 3), bumpCacheVersion: vi.fn() }));
vi.mock("../lib/layered-cache", () => ({
  layeredCache: {
    get: vi.fn(async (k: string) => (m.store.has(k) ? JSON.parse(JSON.stringify(m.store.get(k))) : null)),
    set: vi.fn(async (k: string, v: unknown) => void m.store.set(k, v)),
  },
}));
vi.mock("../../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { pathsService } from "./paths.service";

const algo = (slug: string, position: number, categoryId = "sorting") => ({
  position,
  note: null,
  algorithm: {
    id: `id-${slug}`, slug, name: slug, description: "d", categoryId, category: { label: categoryId }, difficulty: "beginner",
    timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", spaceComplexity: "O(1)", tags: [{ tag: { id: "t", label: "t" } }],
  },
});
const row = (slug: string, items: ReturnType<typeof algo>[]) => ({ id: `p-${slug}`, slug, title: slug, description: "D", updatedAt: new Date("2026-12-01T00:00:00Z"), items });

describe("pathsService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.store.clear();
  });

  it("lists published paths, hides empty ones and counts algorithms", async () => {
    m.findPublished.mockResolvedValue([row("a", [algo("x", 1), algo("y", 2, "searching")]), row("empty", [])]);
    const list = await pathsService.list();
    expect(list.map((p) => p.slug)).toEqual(["a"]);
    expect(list[0].algorithmCount).toBe(2);
    expect(list[0].categories.map((c) => c.id)).toEqual(["sorting", "searching"]);
  });
  it("returns items in position order whatever the row order", async () => {
    m.findPublishedBySlug.mockResolvedValue(row("a", [algo("c", 3), algo("a", 1), algo("b", 2)]));
    const detail = await pathsService.getBySlug("a");
    expect(detail.items.map((i) => [i.position, i.slug])).toEqual([[1, "a"], [2, "b"], [3, "c"]]);
  });
  it("answers 404 for an unknown or unpublished path", async () => {
    m.findPublishedBySlug.mockResolvedValue(null);
    await expect(pathsService.getBySlug("nope")).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
  });
  it("caches: the second call does not reach the repository", async () => {
    m.findPublishedBySlug.mockResolvedValue(row("a", [algo("x", 1)]));
    await pathsService.getBySlug("a");
    await pathsService.getBySlug("a");
    expect(m.findPublishedBySlug).toHaveBeenCalledTimes(1);
    m.findPublished.mockResolvedValue([row("a", [algo("x", 1)])]);
    await pathsService.list();
    await pathsService.list();
    expect(m.findPublished).toHaveBeenCalledTimes(1);
    expect([...m.store.keys()].every((k) => k.startsWith("paths:v3:"))).toBe(true);
  });
});

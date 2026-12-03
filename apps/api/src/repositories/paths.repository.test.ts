/* R10-MANAGED: the queries can only ever return published paths and published algorithms, in position order. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  findMany: vi.fn(async (..._args: unknown[]) => []),
  findFirst: vi.fn(async (..._args: unknown[]) => null),
}));
vi.mock("@algoforge/db", () => ({ prisma: { learningPath: { findMany: m.findMany, findFirst: m.findFirst } } }));

import { pathsRepository } from "./paths.repository";

describe("pathsRepository", () => {
  beforeEach(() => vi.clearAllMocks());
  it("lists only published paths with a deterministic order", async () => {
    await pathsRepository.findPublished();
    const args = m.findMany.mock.calls[0][0] as { where: unknown; orderBy: unknown; select: { items: { where: unknown; orderBy: unknown } } };
    expect(args.where).toEqual({ isPublished: true });
    expect(args.orderBy).toEqual([{ sortOrder: "asc" }, { slug: "asc" }]);
    expect(args.select.items.where).toEqual({ algorithm: { isPublished: true } });
    expect(args.select.items.orderBy).toEqual({ position: "asc" });
  });
  it("looks a path up by slug only among published paths", async () => {
    await pathsRepository.findPublishedBySlug("x");
    const args = m.findFirst.mock.calls[0][0] as { where: unknown };
    expect(args.where).toEqual({ slug: "x", isPublished: true });
  });
});

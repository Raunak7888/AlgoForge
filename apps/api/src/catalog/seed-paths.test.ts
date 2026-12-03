/* R10-MANAGED: the paths reference real catalog algorithms, and seeding twice makes the same writes. */
import { describe, expect, it } from "vitest";
import { CATALOG } from "../../../../packages/db/prisma/catalog";
import { PATHS } from "../../../../packages/db/prisma/catalog/paths";
import { seedPaths } from "../../../../packages/db/prisma/catalog/seed-paths";

function fakeDb(calls: string[], knownSlugs: readonly string[]) {
  return {
    algorithm: { findUnique: async (a: { where: { slug: string } }) => (knownSlugs.includes(a.where.slug) ? { id: `id-${a.where.slug}` } : null) },
    learningPath: { upsert: async (a: { where: unknown }) => (calls.push(`path.upsert ${JSON.stringify(a.where)}`), { id: "pid" }) },
    learningPathItem: {
      deleteMany: (a: unknown) => `delete ${JSON.stringify(a)}`,
      createMany: (a: { data: { position: number; algorithmId: string }[] }) => `create ${a.data.map((d) => `${d.position}:${d.algorithmId}`).join(",")}`,
    },
    $transaction: async (ops: string[]) => void calls.push(...ops),
  } as unknown as Parameters<typeof seedPaths>[0];
}

describe("catalog paths", () => {
  it("only list algorithms that exist, once each, with unique slugs and ids", () => {
    const slugs = new Set(CATALOG.map((e) => e.slug));
    expect(new Set(PATHS.map((p) => p.slug)).size).toBe(PATHS.length);
    expect(new Set(PATHS.map((p) => p.id)).size).toBe(PATHS.length);
    for (const p of PATHS) {
      expect(p.items.length).toBeGreaterThan(0);
      expect(new Set(p.items.map((i) => i.slug)).size).toBe(p.items.length);
      for (const i of p.items) expect(slugs.has(i.slug), `${p.slug} lists ${i.slug}`).toBe(true);
    }
  });
  it("seeding twice issues identical writes", async () => {
    const a: string[] = [];
    const b: string[] = [];
    const all = CATALOG.map((e) => e.slug);
    await seedPaths(fakeDb(a, all), PATHS, () => undefined);
    await seedPaths(fakeDb(b, all), PATHS, () => undefined);
    expect(b).toEqual(a);
    expect(a.filter((c) => c.startsWith("path.upsert")).length).toBe(PATHS.length);
  });
  it("skips a path whose algorithm is missing and warns", async () => {
    const calls: string[] = [];
    const warnings: string[] = [];
    const result = await seedPaths(fakeDb(calls, ["bubble-sort"]), PATHS, (m) => warnings.push(m));
    expect(result.seeded).toBe(0);
    expect(result.skipped.length).toBe(PATHS.length);
    expect(calls).toEqual([]);
    expect(warnings.length).toBe(PATHS.length);
  });
});

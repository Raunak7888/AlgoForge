/* R9-MANAGED: seeding twice issues the same upserts and never a plain create, so it cannot duplicate rows. */
import { describe, expect, it } from "vitest";
import { CATALOG, CATEGORIES } from "../../../../packages/db/prisma/catalog";
import { seedCatalog } from "../../../../packages/db/prisma/catalog/seed-catalog";

type Args = { where?: Record<string, unknown>; create?: Record<string, unknown> };

function fakeClient(calls: string[], algorithmArgs: Args[]) {
  const note = (name: string, a: Args) => calls.push(`${name} ${JSON.stringify(a.where ?? null)}`);
  return {
    category: { upsert: async (a: Args) => (note("category.upsert", a), {}) },
    algorithm: {
      upsert: async (a: Args) => {
        note("algorithm.upsert", a);
        algorithmArgs.push(a);
        return { id: `row-${String(a.where?.slug)}` };
      },
      updateMany: async (a: Args) => (note("algorithm.updateMany", a), { count: 0 }),
    },
    displayCode: { upsert: async (a: Args) => (note("displayCode.upsert", a), {}) },
    tag: { upsert: async (a: Args) => (note("tag.upsert", a), { id: `tag-${String(a.where?.label)}` }) },
    algorithmTag: { upsert: async (a: Args) => (note("algorithmTag.upsert", a), {}), deleteMany: async (a: Args) => (note("algorithmTag.deleteMany", a), { count: 0 }) },
  } as unknown as Parameters<typeof seedCatalog>[0];
}

describe("seedCatalog", () => {
  it("is idempotent: two runs make identical upserts, and no create call exists to call", async () => {
    const first: string[] = [];
    const second: string[] = [];
    const args: Args[] = [];
    await seedCatalog(fakeClient(first, args), CATEGORIES, CATALOG, "admin");
    await seedCatalog(fakeClient(second, []), CATEGORIES, CATALOG, "admin");
    expect(second).toEqual(first);
    expect(first.filter((c) => c.startsWith("algorithm.upsert")).length).toBe(CATALOG.length);
    expect(first.filter((c) => c.startsWith("category.upsert")).length).toBe(CATEGORIES.length);
  });
  it("upserts by slug and creates new rows with the catalog's stable id", async () => {
    const args: Args[] = [];
    await seedCatalog(fakeClient([], args), CATEGORIES, CATALOG, null);
    for (const [i, entry] of CATALOG.entries()) {
      expect(args[i].where).toEqual({ slug: entry.slug });
      expect(args[i].create?.id).toBe(entry.id);
    }
  });
  it("stable ids are UUID-shaped and unique", () => {
    const ids = CATALOG.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

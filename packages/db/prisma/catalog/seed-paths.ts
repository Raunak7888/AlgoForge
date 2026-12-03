/* R10-MANAGED: writes learning paths idempotently. A path is seeded only when every algorithm it lists exists. */
import type { PrismaClient } from "@prisma/client";
import type { CatalogPath } from "./paths";

export interface SeedPathsResult {
  seeded: number;
  skipped: string[];
}

export async function seedPaths(db: PrismaClient, paths: readonly CatalogPath[], warn: (message: string) => void = console.warn): Promise<SeedPathsResult> {
  const skipped: string[] = [];
  let seeded = 0;
  for (const p of paths) {
    const ids: string[] = [];
    const missing: string[] = [];
    for (const item of p.items) {
      const row = await db.algorithm.findUnique({ where: { slug: item.slug }, select: { id: true } });
      if (row) ids.push(row.id);
      else missing.push(item.slug);
    }
    if (missing.length > 0) {
      warn(`learning path "${p.slug}" skipped: no algorithm for ${missing.join(", ")}.`);
      skipped.push(p.slug);
      continue;
    }
    const fields = { title: p.title, description: p.description, sortOrder: p.sortOrder, isPublished: true };
    const path = await db.learningPath.upsert({
      where: { slug: p.slug },
      update: fields,
      create: { id: p.id, slug: p.slug, ...fields },
      select: { id: true },
    });
    // Replace the items in one transaction: the final state is the same however many times this runs,
    // and a reordered path can never trip the (path, algorithm) uniqueness half-way.
    await db.$transaction([
      db.learningPathItem.deleteMany({ where: { pathId: path.id } }),
      db.learningPathItem.createMany({
        data: p.items.map((item, i) => ({ id: `${p.id}_${i + 1}`, pathId: path.id, algorithmId: ids[i], position: i + 1, note: item.note ?? null })),
      }),
    ]);
    seeded += 1;
  }
  console.log(`PATHS seeded=${seeded} skipped=${skipped.length}`);
  return { seeded, skipped };
}

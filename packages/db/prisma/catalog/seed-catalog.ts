/* R9-MANAGED: writes the catalog to the database with idempotent upserts. Nothing here creates a duplicate row. */
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { SCRIPT_SCHEMA_VERSION } from "@algoforge/visualizer-core";
import type { CatalogCategory } from "./categories";
import type { CatalogEntry } from "./types";

const asJson = (value: unknown) => value as Prisma.InputJsonValue;
const jsonOrNull = (value: unknown) => (value === undefined || value === null ? Prisma.DbNull : asJson(value));

export interface SeedCatalogResult {
  categories: number;
  algorithms: number;
}

/**
 * Upserts categories and algorithms (by slug, so an existing row keeps its id), then their display code and tags.
 * Algorithms that are not in the catalog are left alone.
 */
export async function seedCatalog(
  db: PrismaClient,
  categories: readonly CatalogCategory[],
  entries: readonly CatalogEntry[],
  createdById: string | null,
): Promise<SeedCatalogResult> {
  for (const c of categories) {
    await db.category.upsert({
      where: { id: c.id },
      create: { ...c, slug: c.id },
      update: { label: c.label, description: c.description, iconName: c.iconName, sortOrder: c.sortOrder },
    });
  }

  let order = 0;
  for (const e of entries) {
    order += 1;
    const fields = {
      name: e.name,
      description: e.description,
      categoryId: e.categoryId,
      difficulty: e.difficulty,
      isPublished: true,
      timeBest: e.complexity.time.best,
      timeAverage: e.complexity.time.average,
      timeWorst: e.complexity.time.worst,
      spaceComplexity: e.complexity.space,
      sortOrder: order,
      script: e.script,
      scriptVersion: SCRIPT_SCHEMA_VERSION,
      content: asJson(e.content),
      forgeCode: e.forgeCode ?? null,
      inputSpec: jsonOrNull(e.inputSpec),
      defaultInputs: jsonOrNull(e.defaultInputs),
    };
    const row = await db.algorithm.upsert({
      where: { slug: e.slug },
      update: fields,
      create: { id: e.id, slug: e.slug, ...fields, publishedAt: new Date(), createdById },
      select: { id: true },
    });
    await db.algorithm.updateMany({ where: { id: row.id, publishedAt: null }, data: { publishedAt: new Date() } });

    for (const [language, code] of [["javascript", e.javascript], ["python", e.python]] as const) {
      await db.displayCode.upsert({
        where: { algorithmId_language: { algorithmId: row.id, language } },
        create: { algorithmId: row.id, language, code },
        update: { code },
      });
    }

    for (const label of e.tags) {
      const tag = await db.tag.upsert({ where: { label }, create: { label }, update: {}, select: { id: true } });
      await db.algorithmTag.upsert({
        where: { algorithmId_tagId: { algorithmId: row.id, tagId: tag.id } },
        create: { algorithmId: row.id, tagId: tag.id },
        update: {},
      });
    }
    await db.algorithmTag.deleteMany({ where: { algorithmId: row.id, tag: { label: { notIn: [...e.tags] } } } });
  }
  return { categories: categories.length, algorithms: entries.length };
}

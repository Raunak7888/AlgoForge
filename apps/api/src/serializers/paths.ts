/* R10-MANAGED */
import { PathDetailSchema, PathSummarySchema, type PathDetail, type PathSummary } from "@algoforge/contracts";
import type { PathRow } from "../repositories/paths.repository";
import { serializeAlgorithmSummary } from "./algorithm";

/** Items always come out in position order, whatever order the rows arrive in. */
function orderedItems(row: PathRow) {
  return [...row.items].sort((a, b) => a.position - b.position);
}

export function serializePathSummary(row: PathRow): PathSummary {
  const items = orderedItems(row);
  const categories = new Map<string, string>();
  for (const item of items) if (!categories.has(item.algorithm.categoryId)) categories.set(item.algorithm.categoryId, item.algorithm.category.label);
  return PathSummarySchema.parse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    algorithmCount: items.length,
    categories: [...categories].map(([id, label]) => ({ id, label })),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export function serializePathDetail(row: PathRow): PathDetail {
  return PathDetailSchema.parse({
    ...serializePathSummary(row),
    items: orderedItems(row).map((item) => ({ ...serializeAlgorithmSummary(item.algorithm), position: item.position, note: item.note })),
  });
}

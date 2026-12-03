/* R10-MANAGED */
import { describe, expect, it } from "vitest";
import { PathDetailSchema, PathListResponseSchema, PathSlugSchema } from "./paths";

const item = {
  id: "a1", slug: "binary-search", name: "Binary Search", description: "d", categoryId: "searching", categoryLabel: "Searching",
  difficulty: "beginner", complexity: null, tags: [], position: 1, note: null,
};
const detail = { id: "p1", slug: "x", title: "T", description: "D", algorithmCount: 1, categories: [{ id: "searching", label: "Searching" }], updatedAt: "2026-12-02T00:00:00.000Z", items: [item] };

describe("learning path contracts", () => {
  it("accepts a valid detail and a list of summaries", () => {
    expect(PathDetailSchema.safeParse(detail).success).toBe(true);
    const { items: _items, ...summary } = detail;
    expect(PathListResponseSchema.safeParse({ data: [summary] }).success).toBe(true);
  });
  it("rejects a bad slug, a position below 1 and a bad date", () => {
    expect(PathSlugSchema.safeParse("Not A Slug").success).toBe(false);
    expect(PathDetailSchema.safeParse({ ...detail, items: [{ ...item, position: 0 }] }).success).toBe(false);
    expect(PathDetailSchema.safeParse({ ...detail, updatedAt: "yesterday" }).success).toBe(false);
  });
});

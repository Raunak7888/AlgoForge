/* R9-MANAGED: every catalog algorithm has a clean script. (The seed now iterates the catalog, so this reads it directly.) */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "@algoforge/visualizer-core";
import { CATALOG } from "../../../packages/db/prisma/catalog";

describe("catalog scripts", () => {
  it("has algorithms", () => {
    expect(CATALOG.length).toBeGreaterThanOrEqual(6);
  });
  it("gives every catalog algorithm a clean script", () => {
    for (const entry of CATALOG) {
      const a = analyzeScript(entry.script);
      expect(a.ok && a.rejectedOps === 0, `${entry.slug} is not clean`).toBe(true);
    }
  });
});

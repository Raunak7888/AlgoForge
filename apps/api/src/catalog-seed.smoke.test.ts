/* R3-MANAGED: every algorithm slug in the dev seed has a catalog script. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeScript } from "@algoforge/visualizer-core";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";

const cwd = process.cwd();
const ROOT = existsSync(join(cwd, "packages", "db")) ? cwd : join(cwd, "..", "..");
const seed = readFileSync(join(ROOT, "packages", "db", "prisma", "seed.ts"), "utf8");
const slugs = [...seed.matchAll(/^\s*\{ slug: "([a-z0-9-]+)"/gm)].map((m) => m[1]);

describe("seeded algorithms and catalog scripts", () => {
  it("finds the seeded slugs", () => {
    expect(slugs.length).toBeGreaterThanOrEqual(6);
  });
  it("gives every seeded slug a clean script", () => {
    for (const slug of slugs) {
      const script = CATALOG_SCRIPTS[slug];
      expect(script, `no catalog script for ${slug}`).toBeDefined();
      const a = analyzeScript(script);
      expect(a.ok && a.rejectedOps === 0, `${slug} is not clean`).toBe(true);
    }
  });
});

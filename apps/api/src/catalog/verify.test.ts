/* R9-MANAGED: the catalog verifier finds what it must find, and the command exits with 1 on failure. */
import { describe, expect, it } from "vitest";
import { CATALOG, CATEGORIES } from "../../../../packages/db/prisma/catalog";
import { runCli } from "../../../../packages/db/prisma/catalog/cli";
import { verifyCatalog } from "../../../../packages/db/prisma/catalog/verify";
import type { CatalogEntry } from "../../../../packages/db/prisma/catalog/types";

const good = CATALOG[0];
const messages = (entry: CatalogEntry, others: CatalogEntry[] = []) => {
  const report = verifyCatalog([entry, ...others], CATEGORIES);
  return report.failed.flatMap((f) => f.problems.map((p) => `${p.check}: ${p.message}`));
};

describe("verifyCatalog", () => {
  it("passes the real catalog", () => {
    const report = verifyCatalog(CATALOG, CATEGORIES);
    expect(report.failed.map((f) => `${f.slug}: ${f.problems.map((p) => p.message).join(" | ")}`)).toEqual([]);
    expect(report.global).toEqual([]);
    expect(report.ok).toBe(true);
  });
  it("detects missing JavaScript or Python code", () => {
    expect(messages({ ...good, javascript: "" }).join("\n")).toContain("javascript display code is missing");
    expect(messages({ ...good, python: "   " }).join("\n")).toContain("python display code is missing");
  });
  it("detects invalid complexity", () => {
    const bad = { ...good, complexity: { time: { best: "fast", average: "O(n)", worst: "" }, space: "O(1)" } };
    const text = messages(bad).join("\n");
    expect(text).toContain("complexity.time.best");
    expect(text).toContain("complexity.time.worst");
  });
  it("detects invalid relationships", () => {
    const bad = { ...good, content: { ...good.content, relatedSlugs: ["nope"], prerequisites: [good.slug] } };
    const text = messages(bad).join("\n");
    expect(text).toContain('"nope" is not in the catalog');
    expect(text).toContain("lists the algorithm itself");
  });
  it("detects bad content, an unknown category, duplicate slugs and rejected script operations", () => {
    expect(messages({ ...good, content: { ...good.content, overview: "" } }).join("\n")).toContain("content.overview");
    expect(messages({ ...good, categoryId: "nowhere" }).join("\n")).toContain("category");
    const dup = verifyCatalog([good, { ...good, id: "other" }], CATEGORIES);
    expect(dup.global.map((p) => p.message).join("\n")).toContain("is used 2 times");
    const dirty = JSON.stringify([
      { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B"], edges: [[0, 1]] } },
      { step: 2, id: "G", op: "addEdge", sourceId: "v1", targetId: "v9" },
    ]);
    expect(messages({ ...good, script: dirty }).join("\n")).toContain("rejected operation");
  });
  it("checks ForgeCode: all or none, and the static check", () => {
    expect(messages({ ...good, forgeCode: "const a = 1;" }).join("\n")).toContain("must be set together");
    const spec = [{ kind: "intArray" as const, name: "arr", label: "Array", minLength: 2, maxLength: 5, min: 0, max: 9, default: [3, 1, 2] }];
    const text = messages({ ...good, forgeCode: 'fetch("/x");', inputSpec: spec as never, defaultInputs: { arr: [3, 1, 2] } }).join("\n");
    expect(text).toContain("forgeCode");
  });
  it("enforces a minimum count", () => {
    expect(verifyCatalog(CATALOG, CATEGORIES, { min: 999 }).ok).toBe(false);
  });
});

describe("runCli", () => {
  it("returns 0 for the real catalog and prints the totals", () => {
    const lines: string[] = [];
    expect(runCli([], CATALOG, CATEGORIES, (l) => lines.push(l))).toBe(0);
    expect(lines.join("\n")).toContain(`Algorithms checked: ${CATALOG.length}`);
    expect(lines.join("\n")).toContain("RESULT: OK");
  });
  it("returns 1 and lists failed slugs and diagnostics when an entry fails", () => {
    const lines: string[] = [];
    const code = runCli([], [{ ...good, javascript: "" }], CATEGORIES, (l) => lines.push(l));
    expect(code).toBe(1);
    expect(lines.join("\n")).toContain(`Failed slugs: ${good.slug}`);
    expect(lines.join("\n")).toContain("RESULT: FAILED");
  });
  it("returns 1 when --min is not met, and for a bad --min", () => {
    expect(runCli(["--min", "999"], CATALOG, CATEGORIES, () => undefined)).toBe(1);
    expect(runCli(["--min", "abc"], CATALOG, CATEGORIES, () => undefined)).toBe(1);
  });
});

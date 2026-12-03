/* R10-MANAGED: metadata is unique and correct; JSON-LD matches the page and is escaped. */
import { describe, expect, it } from "vitest";
import { algorithmJsonLd, algorithmMetadata, serializeJsonLd } from "./seo";

const base = { slug: "binary-search", name: "Binary Search", description: "Halves a sorted array.", difficulty: "beginner" as const, tags: [{ id: "t", label: "searching" }], script: "[]", complexity: { timeBest: "O(1)", timeAverage: "O(log n)", timeWorst: "O(log n)", space: "O(1)" } };
const other = { ...base, slug: "bubble-sort", name: "Bubble Sort", description: "Swaps neighbours.", complexity: { timeBest: "O(n)", timeAverage: "O(n^2)", timeWorst: "O(n^2)", space: "O(1)" } };
const field = (m: ReturnType<typeof algorithmMetadata>, key: "title" | "description") => String(m[key]);

describe("algorithmMetadata", () => {
  it("is different for every algorithm and never empty", () => {
    const a = algorithmMetadata(base);
    const b = algorithmMetadata(other);
    expect(field(a, "title")).not.toBe(field(b, "title"));
    expect(field(a, "description")).not.toBe(field(b, "description"));
    expect(field(a, "title")).toContain("Binary Search");
    expect(field(a, "description")).toContain("O(log n)");
  });
  it("has a canonical path, Open Graph and Twitter data", () => {
    const m = algorithmMetadata(base);
    expect((m.alternates as { canonical: string }).canonical).toBe("/algos/binary-search");
    expect((m.openGraph as { type: string; title: string }).type).toBe("article");
    expect((m.openGraph as { title: string }).title).toBe(field(m, "title"));
    expect((m.twitter as { card: string }).card).toBe("summary");
  });
  it("falls back to the plain description without complexity", () => {
    expect(field(algorithmMetadata({ ...base, complexity: null }), "description")).toBe(base.description);
  });
});

describe("algorithmJsonLd", () => {
  it("is a LearningResource whose fields match the page", () => {
    const ld = algorithmJsonLd(base);
    expect(ld).toMatchObject({ "@type": "LearningResource", name: "Binary Search", description: base.description, educationalLevel: "Beginner", keywords: "searching" });
    expect(String(ld.url)).toMatch(/\/algos\/binary-search$/);
    expect(ld.learningResourceType).toBe("Interactive visualization");
  });
  it("does not claim a visualization the page does not have, and invents no keywords", () => {
    const ld = algorithmJsonLd({ ...base, script: null, tags: [] });
    expect(ld.learningResourceType).toBe("Algorithm explanation");
    expect("keywords" in ld).toBe(false);
  });
  it("escapes everything that could close the script element", () => {
    const text = serializeJsonLd({ name: "</script><script>alert(1)</script>\u2028" });
    expect(text).not.toContain("<");
    expect(text).not.toContain("\u2028");
    expect(JSON.parse(text).name).toContain("</script>");
  });
});

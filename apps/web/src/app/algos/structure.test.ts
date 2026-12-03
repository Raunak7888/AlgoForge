/* R10-MANAGED: structural guarantees that are easy to break by accident: which pages are server components,
 * what is loaded dynamically, and what the SEO files contain. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, "..");
const src = join(app, "..");
const read = (...parts: string[]) => readFileSync(join(...parts), "utf8");
const firstCode = (text: string) => text.split("\n").map((l) => l.trim()).find((l) => l !== "" && !l.startsWith("/*") && !l.startsWith("*") && !l.startsWith("//")) ?? "";

describe("server-rendered pages", () => {
  const pages = {
    "algos/page.tsx": read(here, "page.tsx"),
    "algos/[slug]/page.tsx": read(here, "[slug]", "page.tsx"),
    "algos/compare/page.tsx": read(here, "compare", "page.tsx"),
    "learn/page.tsx": read(app, "learn", "page.tsx"),
    "learn/[slug]/page.tsx": read(app, "learn", "[slug]", "page.tsx"),
  };
  it.each(Object.entries(pages))("%s is a server component", (_name, text) => {
    expect(firstCode(text)).not.toMatch(/^["']use client["']/);
  });
  it("the library page prefetches on the server and hydrates the existing query cache", () => {
    const p = pages["algos/page.tsx"];
    expect(p).toContain("HydrationBoundary");
    expect(p).toContain("dehydrate(");
    expect(p).toContain("queryKeys.algorithmCatalog");
    expect(p).toContain("export const revalidate = 300");
  });
  it("the detail page has metadata, static params and 300 s revalidation, and never imports the dashboard module", () => {
    const p = pages["algos/[slug]/page.tsx"];
    expect(p).toContain("export async function generateMetadata");
    expect(p).toContain("export async function generateStaticParams");
    expect(p).toContain("export const revalidate = 300");
    expect(p).not.toContain("DashBoard/Analysis");
    expect(p).toContain("application/ld+json");
  });
  it("the compare page is not indexed", () => {
    expect(pages["algos/compare/page.tsx"]).toMatch(/robots:\s*\{\s*index:\s*false/);
  });
});

describe("lazy loading", () => {
  it("the chart and the player are loaded with next/dynamic", () => {
    const charts = read(src, "components", "algos", "ComplexityCharts.tsx");
    expect(charts).toContain("dynamic(");
    expect(charts).toContain("ComplexityChartsInner");
    expect(charts).not.toContain("DashBoard/Analysis");
    expect(read(src, "components", "algos", "LazyEmbeddedPlayer.tsx")).toContain("dynamic(");
    expect(read(src, "components", "algos", "LazyEmbeddedPlayer.tsx")).toContain("IntersectionObserver");
  });
  it("only the inner chart file touches the dashboard module", () => {
    expect(read(src, "components", "algos", "ComplexityChartsInner.tsx")).toContain("DashBoard/Analysis");
  });
  it("no public library component imports Monaco or the script editor", () => {
    for (const f of ["EmbeddedPlayer.tsx", "AlgorithmActions.tsx", "AlgorithmContent.tsx"]) {
      const text = read(src, "components", "algos", f);
      expect(text, f).not.toMatch(/monaco|ScriptEditor|ScriptDrawer/i);
    }
  });
});

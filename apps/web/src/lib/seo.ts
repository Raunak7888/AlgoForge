/* R10-MANAGED: metadata and structured data for algorithm pages. Everything here comes from the algorithm record
 * and matches what the page shows; no educational metadata is invented. */
import type { Metadata } from "next";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { SITE_URL } from "./siteUrl";

const LEVEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" } as const;

export const algorithmPath = (slug: string): string => `/algos/${encodeURIComponent(slug)}`;
export const absoluteUrl = (path: string): string => `${SITE_URL}${path}`;

type Seo = Pick<AlgorithmDetailResponse, "slug" | "name" | "description" | "difficulty" | "complexity" | "tags" | "script">;

/** The description plus the complexity facts the page also shows, so it is different for every algorithm. */
export function algorithmDescription(a: Pick<Seo, "description" | "complexity">): string {
  const facts = [a.complexity?.timeAverage ? `average time ${a.complexity.timeAverage}` : null, a.complexity?.space ? `space ${a.complexity.space}` : null].filter((x): x is string => x !== null);
  return facts.length > 0 ? `${a.description} Complexity: ${facts.join(", ")}.` : a.description;
}

export function algorithmMetadata(a: Seo): Metadata {
  const title = `${a.name}: step-by-step visualization · AlgoForge`;
  const description = algorithmDescription(a);
  const path = algorithmPath(a.slug);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, type: "article", url: path },
    twitter: { card: "summary", title, description },
  };
}

export function algorithmJsonLd(a: Seo): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: a.name,
    description: a.description,
    url: absoluteUrl(algorithmPath(a.slug)),
    learningResourceType: a.script ? "Interactive visualization" : "Algorithm explanation",
    educationalLevel: LEVEL[a.difficulty],
    inLanguage: "en",
    ...(a.tags.length > 0 ? { keywords: a.tags.map((t) => t.label).join(", ") } : {}),
  };
}

/** JSON for a <script type="application/ld+json"> element: "<" and line separators are escaped. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

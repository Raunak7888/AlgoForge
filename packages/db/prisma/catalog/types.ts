/* R9-MANAGED: the typed shape of one catalog algorithm. One file per algorithm; index.ts lists them. */
import { createHash } from "node:crypto";
import type { AlgorithmContent, ForgeInputSpec, ForgeInputs } from "@algoforge/contracts";

export interface CatalogEntry {
  /** Stable id. Derived from the slug, so every machine seeds the same id. */
  id: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  tags: string[];
  complexity: { time: { best: string; average: string; worst: string }; space: string };
  /** Display code shown on the library page. */
  javascript: string;
  python: string;
  content: AlgorithmContent;
  /** The visualizer script (JSON text). For ForgeCode algorithms this is the recording of the default inputs. */
  script: string;
  forgeCode?: string;
  inputSpec?: ForgeInputSpec;
  defaultInputs?: ForgeInputs;
}

/** A UUID-shaped id from the slug (the API accepts any UUID-shaped id). */
export function stableAlgorithmId(slug: string): string {
  const h = createHash("sha1").update(`algoforge:algorithm:${slug}`).digest("hex");
  const variant = ((parseInt(h.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const defineAlgorithm = (entry: Omit<CatalogEntry, "id">): CatalogEntry => ({ id: stableAlgorithmId(entry.slug), ...entry });

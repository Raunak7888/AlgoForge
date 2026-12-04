/* R9-MANAGED: serializers for algorithms. Stored JSON is data, not trusted: anything unreadable becomes null. */
import {
  AlgorithmContentSchema,
  AlgorithmDetailResponseSchema,
  AlgorithmSummarySchema,
  ForgeInputSpecSchema,
  ForgeInputsSchema,
  type AlgorithmContent,
  type AlgorithmDetailResponse,
  type AlgorithmSummary,
} from "@algoforge/contracts";
import type { AlgorithmDetailRow, AlgorithmListRow } from "../repositories/algorithm.repository";
import { logger } from "../utils/logger";

interface ComplexityFields {
  timeBest: string | null;
  timeAverage: string | null;
  timeWorst: string | null;
  spaceComplexity: string | null;
}

function complexityOf(row: ComplexityFields) {
  return row.timeBest || row.timeAverage || row.timeWorst || row.spaceComplexity
    ? { timeBest: row.timeBest, timeAverage: row.timeAverage, timeWorst: row.timeWorst, space: row.spaceComplexity }
    : null;
}

export function serializeAlgorithmSummary(row: AlgorithmListRow): AlgorithmSummary {
  return AlgorithmSummarySchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    categoryId: row.categoryId,
    categoryLabel: row.category.label,
    difficulty: row.difficulty,
    complexity: complexityOf(row),
    tags: row.tags.map((t) => t.tag),
  });
}

/**
 * Display code priority: requested language, then javascript, then the first one.
 * `displayCodes` always lists every language so the page can offer a switch.
 */
function pickDisplayCode(codes: { language: string; code: string }[], lang?: string) {
  if (!codes.length) return null;
  const preferred = lang ?? "javascript";
  return codes.find((c) => c.language === preferred) ?? codes.find((c) => c.language === "javascript") ?? codes[0];
}

/** Old rows have no content (null). A row whose stored content no longer fits the contract is served as null, never as a 500. */
function readContent(slug: string, value: unknown): AlgorithmContent | null {
  if (value === null || value === undefined) return null;
  const parsed = AlgorithmContentSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  logger.warn("algorithm: stored content does not match the contract and was left out", { slug });
  return null;
}

/** ForgeCode, its input spec and its default inputs are served together or not at all. */
function readForge(slug: string, row: { forgeCode: string | null; inputSpec: unknown; defaultInputs: unknown }) {
  const none = { forgeCode: null, inputSpec: null, defaultInputs: null };
  if (row.forgeCode === null && row.inputSpec == null && row.defaultInputs == null) return none;
  const spec = ForgeInputSpecSchema.safeParse(row.inputSpec);
  const inputs = ForgeInputsSchema.safeParse(row.defaultInputs);
  if (row.forgeCode && spec.success && inputs.success) return { forgeCode: row.forgeCode, inputSpec: spec.data, defaultInputs: inputs.data };
  logger.warn("algorithm: stored ForgeCode fields are incomplete or invalid and were left out", { slug });
  return none;
}

export function serializeAlgorithmDetail(row: NonNullable<AlgorithmDetailRow>, lang?: string): AlgorithmDetailResponse {
  return AlgorithmDetailResponseSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    difficulty: row.difficulty,
    categoryId: row.categoryId,
    categoryLabel: row.category.label,
    isPublished: row.isPublished,
    complexity: complexityOf(row),
    displayCode: pickDisplayCode(row.displayCodes, lang),
    displayCodes: row.displayCodes,
    tags: row.tags.map((t) => t.tag),
    script: row.script,
    scriptVersion: row.scriptVersion,
    content: readContent(row.slug, row.content),
    ...readForge(row.slug, row),
  });
}

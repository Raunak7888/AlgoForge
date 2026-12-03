/* R9-MANAGED: create, update and delete. Publishing runs the full publication gate (see publish-validation.ts). */
import { Prisma, Difficulty } from "@algoforge/db";
import type { AlgorithmDetailResponse, CreateAlgorithmRequest, UpdateAlgorithmRequest } from "@algoforge/contracts";
import { SCRIPT_SCHEMA_VERSION } from "@algoforge/visualizer-core";
import { algorithmRepository } from "../../repositories/algorithm.repository";
import { categoryRepository } from "../../repositories/category.repository";
import { serializeAlgorithmDetail } from "../../serializers/algorithm";
import { ALGO_CACHE_NAMESPACE } from "./cache-keys";
import { PATHS_CACHE_NAMESPACE } from "../paths/cache-keys";
import { AppError } from "../../utils/app-error";
import { bumpCacheVersion } from "../lib/cache-version";
import { layeredCache } from "../lib/layered-cache";
import { assertValidScript } from "../script.service";
import { assertPublishable } from "./publish-validation";

const json = (v: unknown) => v as unknown as Prisma.InputJsonValue;

export async function createAlgorithm(input: CreateAlgorithmRequest, actorId?: string): Promise<AlgorithmDetailResponse> {
  const script = input.script ?? null;
  const isPublished = input.isPublished ?? false;
  if (isPublished) {
    await assertPublishable({
      slug: input.slug,
      script,
      content: input.content ?? null,
      forgeCode: input.forgeCode ?? null,
      inputSpec: input.inputSpec ?? null,
      defaultInputs: input.defaultInputs ?? null,
    });
  } else if (script !== null) {
    // A draft only needs a script that compiles; rejected operations are warnings until it is published.
    assertValidScript(script);
  }

  const category = await resolveCategory(input.categoryId);
  const created = await algorithmRepository.create({
    ...toCreateData(input, category.id, script),
    publishedAt: isPublished ? new Date() : null,
    createdById: actorId ?? null,
  });
  await bustCache();
  return serializeAlgorithmDetail(created);
}

const CONTENT_KEYS = ["slug", "script", "content", "forgeCode", "inputSpec", "defaultInputs"] as const;

export async function updateAlgorithm(id: string, input: UpdateAlgorithmRequest): Promise<AlgorithmDetailResponse> {
  const existing = await algorithmRepository.findById(id);
  if (!existing) throw AppError.notFound("Algorithm not found.");

  const pick = <K extends (typeof CONTENT_KEYS)[number]>(key: K) => (input[key] !== undefined ? input[key] : existing[key]);
  const merged = {
    slug: (input.slug ?? existing.slug) as string,
    script: pick("script") as string | null,
    content: pick("content") as unknown,
    forgeCode: pick("forgeCode") as string | null,
    inputSpec: pick("inputSpec") as unknown,
    defaultInputs: pick("defaultInputs") as unknown,
  };
  const willBePublished = input.isPublished ?? existing.isPublished;
  const becomesPublished = input.isPublished === true && !existing.isPublished;
  // The publication gate runs when this update publishes the algorithm, or changes what a published one shows.
  // A published algorithm that is only renamed is not re-checked.
  const touchesContent = CONTENT_KEYS.some((key) => input[key] !== undefined);
  const gated = willBePublished && (becomesPublished || touchesContent);

  if (gated) await assertPublishable(merged);
  else if (typeof input.script === "string") assertValidScript(input.script);

  const categoryId = input.categoryId ? (await resolveCategory(input.categoryId)).id : undefined;

  const updated = await algorithmRepository.update(id, {
    ...toUpdateData(input, null, categoryId),
    // First publication time: set when a draft becomes published, never rewritten afterwards.
    ...(becomesPublished ? { publishedAt: new Date() } : {}),
  });
  await bustCache();
  return serializeAlgorithmDetail(updated);
}

export async function deleteAlgorithm(id: string): Promise<void> {
  const existing = await algorithmRepository.findById(id);
  if (!existing) throw AppError.notFound("Algorithm not found.");

  await algorithmRepository.delete(id);
  await bustCache();
}

/**
 * Invalidates every cached algorithm view on every instance by bumping the namespace version.
 * `meta:slugs` (used by the AI query processor) is a plain key and is deleted explicitly.
 */
async function bustCache(): Promise<void> {
  await bumpCacheVersion(ALGO_CACHE_NAMESPACE);
  await bumpCacheVersion(PATHS_CACHE_NAMESPACE); // learning paths only list published algorithms
  await layeredCache.del("meta:slugs");
}

function toCreateData(input: CreateAlgorithmRequest, categoryId: string, script: string | null) {
  return {
    slug: input.slug,
    name: input.name,
    description: input.description,
    categoryId,
    difficulty: (input.difficulty ?? "beginner") as Difficulty,
    isPublished: input.isPublished ?? false,
    timeBest: input.complexity.time.best,
    timeAverage: input.complexity.time.average,
    timeWorst: input.complexity.time.worst,
    spaceComplexity: input.complexity.space,
    displayCodes: input.displayCodes,
    script,
    scriptVersion: SCRIPT_SCHEMA_VERSION,
    content: input.content === undefined ? null : json(input.content),
    forgeCode: input.forgeCode ?? null,
    inputSpec: input.inputSpec === undefined ? null : json(input.inputSpec),
    defaultInputs: input.defaultInputs === undefined ? null : json(input.defaultInputs),
    tags: input.tags ?? [],
  };
}

/**
 * Only fields the caller actually sent are written. A partial `complexity` update
 * (e.g. only time.best) must never null out the other complexity columns.
 */
function complexityPatch(c: NonNullable<UpdateAlgorithmRequest["complexity"]>) {
  return {
    ...(c.time?.best !== undefined ? { timeBest: c.time.best } : {}),
    ...(c.time?.average !== undefined ? { timeAverage: c.time.average } : {}),
    ...(c.time?.worst !== undefined ? { timeWorst: c.time.worst } : {}),
    ...(c.space !== undefined ? { spaceComplexity: c.space } : {}),
  };
}

/** JSON columns: undefined = leave alone, null = clear (SQL NULL), anything else = store. */
const jsonPatch = (value: unknown) => (value === null ? Prisma.DbNull : json(value));

/** The second argument is kept only so older call sites keep compiling; it is ignored. */
export function toUpdateData(
  input: UpdateAlgorithmRequest,
  _legacy?: unknown,
  categoryId?: string,
): Prisma.AlgorithmUpdateInput & {
  displayCodes?: { language: string; code: string }[];
  tags?: string[];
} {
  return {
    ...(input.slug && { slug: input.slug }),
    ...(input.name && { name: input.name }),
    ...(input.description && { description: input.description }),
    // Relation connect, not the unchecked scalar: Prisma rejects mixing checked
    // (nested relation writes) and unchecked (scalar foreign key) update input.
    ...(categoryId ? { category: { connect: { id: categoryId } } } : {}),
    ...(input.difficulty && { difficulty: input.difficulty as Difficulty }),
    ...(input.isPublished !== undefined && { isPublished: input.isPublished }),
    ...(input.complexity ? complexityPatch(input.complexity) : {}),
    ...(input.displayCodes && { displayCodes: input.displayCodes }),
    ...(input.tags && { tags: input.tags }),
    ...(input.script !== undefined ? { script: input.script, scriptVersion: SCRIPT_SCHEMA_VERSION } : {}),
    ...(input.content !== undefined ? { content: jsonPatch(input.content) } : {}),
    ...(input.forgeCode !== undefined ? { forgeCode: input.forgeCode } : {}),
    ...(input.inputSpec !== undefined ? { inputSpec: jsonPatch(input.inputSpec) } : {}),
    ...(input.defaultInputs !== undefined ? { defaultInputs: jsonPatch(input.defaultInputs) } : {}),
  };
}

async function resolveCategory(categoryIdOrLabel: string) {
  const category = await categoryRepository.findByIdentifier(categoryIdOrLabel);
  if (!category) {
    throw AppError.badRequest(`Category "${categoryIdOrLabel}" does not exist.`);
  }
  return category;
}

// R10-MANAGED: paths cache invalidation.

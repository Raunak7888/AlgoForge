/* R9-MANAGED: algorithm contracts, now with structured lesson content, ForgeCode and its inputs. */
import { z } from "zod";
import { CursorSchema, paginatedResponse } from "./common";
import { ErrorDetailSchema } from "./errors";
import { ForgeInputSpecSchema, ForgeInputsSchema } from "./forge";
import { validateForgeInputs } from "./forge-inputs";
import { LIMITS } from "./limits";

const A = LIMITS.algorithm;

export const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);

export const ComplexitySummarySchema = z.object({
  timeBest: z.string().nullable(),
  timeAverage: z.string().nullable(),
  timeWorst: z.string().nullable(),
  space: z.string().nullable(),
});

export const TagSchema = z.object({ id: z.string(), label: z.string() });
export const DisplayCodeSchema = z.object({ language: z.string(), code: z.string() });

/** Kebab-case slug. Used for the algorithm itself and for every slug reference inside its content. */
export const AlgorithmSlugSchema = z.string().min(1).max(A.slugMaxChars).regex(/^[a-z0-9-]+$/);

const ListItemSchema = z.string().trim().min(1).max(A.listItemMaxChars);
const hasDuplicates = (list: readonly string[]): boolean => new Set(list).size !== list.length;

/** The lesson text of one algorithm. The one schema for every place content is accepted or returned. */
export const AlgorithmContentSchema = z
  .strictObject({
    overview: z.string().trim().min(1).max(A.overviewMaxChars),
    howItWorks: z.string().trim().min(1).max(A.howItWorksMaxChars).describe("Markdown."),
    pseudocode: z.string().trim().min(1).max(A.pseudocodeMaxChars),
    useCases: z.array(ListItemSchema).min(1).max(A.maxUseCases),
    pitfalls: z.array(ListItemSchema).min(1).max(A.maxPitfalls),
    variants: z
      .array(z.strictObject({ name: z.string().trim().min(1).max(A.variantNameMaxChars), note: z.string().trim().min(1).max(A.variantNoteMaxChars) }))
      .max(A.maxVariants),
    prerequisites: z.array(AlgorithmSlugSchema).max(A.maxSlugRefs),
    relatedSlugs: z.array(AlgorithmSlugSchema).max(A.maxSlugRefs),
  })
  .superRefine((content, ctx) => {
    if (hasDuplicates(content.prerequisites)) ctx.addIssue({ code: "custom", message: "prerequisites must not repeat a slug.", path: ["prerequisites"] });
    if (hasDuplicates(content.relatedSlugs)) ctx.addIssue({ code: "custom", message: "relatedSlugs must not repeat a slug.", path: ["relatedSlugs"] });
  });
export type AlgorithmContent = z.infer<typeof AlgorithmContentSchema>;

export const AlgorithmSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  categoryId: z.string(),
  categoryLabel: z.string(),
  difficulty: DifficultySchema,
  complexity: ComplexitySummarySchema.nullable(),
  tags: z.array(TagSchema),
});

/**
 * `script` is the visualizer script (JSON text). R9 adds the lesson `content` and, for algorithms that have them,
 * the ForgeCode with its input fields and default inputs. All four are null for older rows.
 */
export const AlgorithmDetailResponseSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  difficulty: DifficultySchema,
  categoryId: z.string(),
  categoryLabel: z.string(),
  isPublished: z.boolean(),
  complexity: ComplexitySummarySchema.nullable(),
  displayCode: DisplayCodeSchema.nullable(),
  displayCodes: z.array(DisplayCodeSchema),
  tags: z.array(TagSchema),
  script: z.string().nullable(),
  scriptVersion: z.number().int().min(1),
  content: AlgorithmContentSchema.nullable().optional(),
  forgeCode: z.string().nullable().optional(),
  inputSpec: ForgeInputSpecSchema.nullable().optional(),
  defaultInputs: ForgeInputsSchema.nullable().optional(),
});

export const AlgorithmListResponseSchema = paginatedResponse(AlgorithmSummarySchema);

export const AlgorithmExecutionResponseSchema = z.object({
  algorithmId: z.string(),
  name: z.string(),
  script: z.string(),
  scriptVersion: z.number().int().min(1),
});

export const AlgorithmListQuerySchema = z.object({
  q: z.string().max(LIMITS.search.maxQueryChars).optional().describe("Search name, description and tags."),
  search: z.string().max(LIMITS.search.maxQueryChars).optional().describe("Deprecated alias of q."),
  categoryId: z.string().optional(),
  difficulty: DifficultySchema.optional(),
  tag: z.string().max(50).optional(),
  isPublished: z.enum(["true", "false"]).optional().describe("Honoured for admins only; everyone else sees published algorithms."),
  limit: z.number().int().min(1).max(LIMITS.pagination.algorithms.maxSize).optional().describe(`Page size. Default ${LIMITS.pagination.algorithms.defaultSize}.`),
  cursor: CursorSchema.optional().describe("Opaque cursor: meta.nextCursor of the previous page."),
});
export const AlgorithmLangQuerySchema = z.object({ lang: z.string().optional() });

export const ComplexityInputSchema = z.object({
  time: z.object({ best: z.string().min(1), average: z.string().min(1), worst: z.string().min(1) }),
  space: z.string().min(1),
});
const ScriptSchema = z.string().min(1).max(LIMITS.script.maxChars);
const ForgeCodeSchema = z.string().min(1).max(LIMITS.forge.codeMaxChars);

type ForgeFields = { forgeCode?: string | null; inputSpec?: z.infer<typeof ForgeInputSpecSchema> | null; defaultInputs?: Record<string, unknown> | null };
const present = (v: unknown) => v !== undefined && v !== null;

/** forgeCode, inputSpec and defaultInputs travel together, and the inputs must satisfy the spec. */
function forgeIssues(v: ForgeFields, requireAll: boolean): { message: string; path: string[] }[] {
  const issues: { message: string; path: string[] }[] = [];
  const given = [v.forgeCode, v.inputSpec, v.defaultInputs].filter(present).length;
  if (requireAll && given !== 0 && given !== 3) issues.push({ message: "forgeCode, inputSpec and defaultInputs must be provided together.", path: ["forgeCode"] });
  if (present(v.inputSpec) && present(v.defaultInputs)) {
    const checked = validateForgeInputs(v.inputSpec!, v.defaultInputs);
    if (!checked.ok) for (const e of checked.errors) issues.push({ message: `${e.field} ${e.message}`.trim(), path: ["defaultInputs"] });
  }
  return issues;
}

export const CreateAlgorithmRequestSchema = z
  .object({
    slug: AlgorithmSlugSchema,
    name: z.string().min(1).max(200),
    description: z.string().min(1).max(2000),
    categoryId: z.string().min(1),
    difficulty: DifficultySchema.optional(),
    isPublished: z.boolean().optional(),
    complexity: ComplexityInputSchema,
    displayCodes: z.array(DisplayCodeSchema).min(1),
    script: ScriptSchema.optional().describe("Visualizer script. Required before an algorithm can be published."),
    tags: z.array(z.string().min(1)).optional(),
    content: AlgorithmContentSchema.optional().describe("Lesson content. Required before an algorithm can be published."),
    forgeCode: ForgeCodeSchema.optional(),
    inputSpec: ForgeInputSpecSchema.optional(),
    defaultInputs: ForgeInputsSchema.optional(),
  })
  .superRefine((value, ctx) => {
    for (const issue of forgeIssues(value, true)) ctx.addIssue({ code: "custom", ...issue });
  });

export const UpdateAlgorithmRequestSchema = z
  .object({
    slug: AlgorithmSlugSchema.optional(),
    name: z.string().min(1).max(200).optional(),
    description: z.string().min(1).max(2000).optional(),
    categoryId: z.string().min(1).optional(),
    difficulty: DifficultySchema.optional(),
    isPublished: z.boolean().optional(),
    complexity: z
      .object({
        time: z.object({ best: z.string().min(1).optional(), average: z.string().min(1).optional(), worst: z.string().min(1).optional() }).optional(),
        space: z.string().min(1).optional(),
      })
      .optional(),
    displayCodes: z.array(DisplayCodeSchema).min(1).optional(),
    script: ScriptSchema.nullable().optional(),
    tags: z.array(z.string().min(1)).optional(),
    content: AlgorithmContentSchema.nullable().optional(),
    forgeCode: ForgeCodeSchema.nullable().optional(),
    inputSpec: ForgeInputSpecSchema.nullable().optional(),
    defaultInputs: ForgeInputsSchema.nullable().optional(),
  })
  .superRefine((value, ctx) => {
    for (const issue of forgeIssues(value, false)) ctx.addIssue({ code: "custom", ...issue });
  });

/* ── R9-T10: AI-assisted drafting. A draft is for human review; it is never saved or published. ── */
export const DraftAlgorithmRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  categoryId: z.string().trim().min(1).max(50),
});

/** What the AI must produce. The script is a JSON array here; the server turns it into script text. */
export const AlgorithmDraftOutputSchema = z
  .object({
    description: z.string().trim().min(1).max(2000),
    difficulty: DifficultySchema,
    tags: z.array(z.string().trim().min(1).max(50)).max(8),
    complexity: ComplexityInputSchema,
    javascript: z.string().min(1).max(LIMITS.code.maxChars),
    python: z.string().min(1).max(LIMITS.code.maxChars),
    content: AlgorithmContentSchema,
    script: z.array(z.record(z.string(), z.unknown())).min(1).max(5_000),
    forgeCode: ForgeCodeSchema.optional(),
    inputSpec: ForgeInputSpecSchema.optional(),
    defaultInputs: ForgeInputsSchema.optional(),
  })
  .superRefine((value, ctx) => {
    for (const issue of forgeIssues(value, true)) ctx.addIssue({ code: "custom", ...issue });
  });

export const AlgorithmDraftSchema = z.object({
  slug: AlgorithmSlugSchema,
  name: z.string().min(1).max(200),
  categoryId: z.string().min(1),
  description: z.string().min(1).max(2000),
  difficulty: DifficultySchema,
  tags: z.array(z.string()),
  complexity: ComplexityInputSchema,
  displayCodes: z.array(DisplayCodeSchema).min(2),
  content: AlgorithmContentSchema,
  script: ScriptSchema,
  forgeCode: z.string().nullable(),
  inputSpec: ForgeInputSpecSchema.nullable(),
  defaultInputs: ForgeInputsSchema.nullable(),
});

export const AlgorithmDraftResponseSchema = z.object({
  draft: AlgorithmDraftSchema,
  /** Always false: a draft is never published by this endpoint. */
  isPublished: z.literal(false),
  warnings: z.array(ErrorDetailSchema),
});

export type AlgorithmSummary = z.infer<typeof AlgorithmSummarySchema>;
export type AlgorithmDetailResponse = z.infer<typeof AlgorithmDetailResponseSchema>;
export type AlgorithmListResponse = z.infer<typeof AlgorithmListResponseSchema>;
export type AlgorithmExecutionResponse = z.infer<typeof AlgorithmExecutionResponseSchema>;
export type AlgorithmListQuery = z.input<typeof AlgorithmListQuerySchema>;
export type CreateAlgorithmRequest = z.infer<typeof CreateAlgorithmRequestSchema>;
export type UpdateAlgorithmRequest = z.infer<typeof UpdateAlgorithmRequestSchema>;
export type DraftAlgorithmRequest = z.infer<typeof DraftAlgorithmRequestSchema>;
export type AlgorithmDraftOutput = z.infer<typeof AlgorithmDraftOutputSchema>;
export type AlgorithmDraft = z.infer<typeof AlgorithmDraftSchema>;
export type AlgorithmDraftResponse = z.infer<typeof AlgorithmDraftResponseSchema>;

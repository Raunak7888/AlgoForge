import { z } from "zod";
import { AnalysisLanguageSchema } from "@algoforge/analysis";
import { IsoDateTimeSchema, pageQuerySchema, paginatedResponse } from "./common";
import { ForgeInputSpecSchema, ForgeInputsSchema } from "./forge";
import { validateForgeInputs } from "./forge-inputs";
import { checkRunnableCode, LIMITS } from "./limits";

export const DiagnosticSchema = z.object({
  severity: z.enum(["error", "warning", "info"]),
  message: z.string(),
  line: z.number().int().min(1),
  column: z.number().int().min(1),
  endLine: z.number().int().min(1),
  endColumn: z.number().int().min(1),
  fix: z.object({ label: z.string(), replacement: z.string() }).optional(),
});
export const VisualizationStructureSchema = z.object({ id: z.string(), ds: z.string(), label: z.string() });

export const VisualizationSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  script: z.string(),
  code: z.string().nullable(),
  language: AnalysisLanguageSchema.nullable(),
  /** R5: the ForgeCode behind the script, its input fields and the last inputs. All three are set, or all are null. */
  forgeCode: z.string().nullable().optional(),
  inputSpec: ForgeInputSpecSchema.nullable().optional(),
  inputs: ForgeInputsSchema.nullable().optional(),
  /** R7: the analysis this visualization's code came from. Owner views only: public shares never carry it. */
  analysisId: z.string().nullable().optional(),
  structures: z.array(VisualizationStructureSchema),
  stepCount: z.number().int().min(0),
  schemaVersion: z.number().int().min(1),
  forkedFromId: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export const VisualizationSummarySchema = VisualizationSchema.omit({ script: true, code: true, forgeCode: true, inputSpec: true, inputs: true, analysisId: true });
export const VisualizationListResponseSchema = paginatedResponse(VisualizationSummarySchema);
export const VisualizationListQuerySchema = pageQuerySchema(LIMITS.pagination.visualizations);

const ScriptSchema = z.string().min(1).max(LIMITS.script.maxChars);
/** R7: ids of analyses are cuid-like. */
const AnalysisIdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

export const CreateVisualizationRequestSchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.title.maxChars),
  description: z.string().max(2000).optional(),
  script: ScriptSchema,
  code: z.string().max(LIMITS.code.maxChars).optional(),
  language: AnalysisLanguageSchema.optional(),
  forgeCode: z.string().min(1).max(LIMITS.forge.codeMaxChars).optional(),
  inputSpec: ForgeInputSpecSchema.optional(),
  inputs: ForgeInputsSchema.optional(),
  /** R7: the analysis whose code this is. Needs `code`; the server checks that the code really is the analyzed code. */
  analysisId: AnalysisIdSchema.optional(),
}).superRefine((value, ctx) => {
  if (value.analysisId !== undefined && value.code === undefined) {
    ctx.addIssue({ code: "custom", message: "code must be provided to link an analysis.", path: ["analysisId"] });
  }
  const given = [value.forgeCode, value.inputSpec, value.inputs].filter((v) => v !== undefined).length;
  if (given !== 0 && given !== 3) {
    ctx.addIssue({ code: "custom", message: "forgeCode, inputSpec and inputs must be provided together.", path: ["forgeCode"] });
  } else if (value.inputSpec !== undefined && value.inputs !== undefined) {
    const checked = validateForgeInputs(value.inputSpec, value.inputs);
    if (!checked.ok) for (const e of checked.errors) ctx.addIssue({ code: "custom", message: (e.field + " " + e.message).trim(), path: ["inputs"] });
  }
});
/** Every field is optional; null clears description, code or language. Setting forgeCode, inputSpec and inputs to null together removes the ForgeCode. */
export const UpdateVisualizationRequestSchema = z.object({
  title: z.string().trim().min(1).max(LIMITS.title.maxChars).optional(),
  description: z.string().max(2000).nullable().optional(),
  script: ScriptSchema.optional(),
  code: z.string().max(LIMITS.code.maxChars).nullable().optional(),
  language: AnalysisLanguageSchema.nullable().optional(),
  forgeCode: z.string().min(1).max(LIMITS.forge.codeMaxChars).nullable().optional(),
  inputSpec: ForgeInputSpecSchema.nullable().optional(),
  inputs: ForgeInputsSchema.nullable().optional(),
  /** R7: link to an analysis (checked against the code), or null to unlink. */
  analysisId: AnalysisIdSchema.nullable().optional(),
});
export const ValidateScriptRequestSchema = z.object({ script: ScriptSchema });
export const ValidateScriptResponseSchema = z.object({
  ok: z.boolean(),
  stepCount: z.number().int().min(0),
  structures: z.array(VisualizationStructureSchema),
  diagnostics: z.array(DiagnosticSchema),
  /** Operations an engine rejected (each is also a warning). Optional so older servers still parse. */
  rejectedOps: z.number().int().min(0).optional(),
});

export type Visualization = z.infer<typeof VisualizationSchema>;
export type VisualizationSummary = z.infer<typeof VisualizationSummarySchema>;
export type VisualizationListResponse = z.infer<typeof VisualizationListResponseSchema>;
export type CreateVisualizationRequest = z.infer<typeof CreateVisualizationRequestSchema>;
export type UpdateVisualizationRequest = z.infer<typeof UpdateVisualizationRequestSchema>;
export type ValidateScriptResponse = z.infer<typeof ValidateScriptResponseSchema>;

/** POST /api/visualizations/generate: AI turns the code into a visualizer script. Same size gate as analysis. */
export const GenerateVisualizationRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Code must be a non-empty string.")
    .max(LIMITS.code.maxChars, "Code payload is too large.")
    .superRefine((code, ctx) => {
      if (code.length > LIMITS.code.maxChars) return;
      const check = checkRunnableCode(code);
      if (!check.ok) ctx.addIssue({ code: "custom", message: check.message });
    }),
  language: AnalysisLanguageSchema,
});
export const GenerateVisualizationResponseSchema = z.object({
  script: z.string(),
  stepCount: z.number().int().min(0),
  structures: z.array(VisualizationStructureSchema),
  cached: z.boolean(),
  /** Number of operations the compiler rejected in `script` (0 = a clean script). Missing in an older response counts as 0. */
  warnings: z.number().int().min(0).default(0),
});
export type GenerateVisualizationRequest = z.infer<typeof GenerateVisualizationRequestSchema>;
export type GenerateVisualizationResponse = z.infer<typeof GenerateVisualizationResponseSchema>;

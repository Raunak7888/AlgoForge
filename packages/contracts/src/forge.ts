/* R5-MANAGED: ForgeCode generation contracts (input fields, input spec, request, response). */
import { z } from "zod";
import { AnalysisLanguageSchema } from "@algoforge/analysis";
import { checkRunnableCode, LIMITS } from "./limits";
import { validateForgeFieldValue, validateForgeInputs } from "./forge-inputs";

/** Bounds of the input specification (the code limit lives in LIMITS.forge). */
export const FORGE_INPUT_LIMITS = {
  maxFields: 8,
  maxArrayLength: 64,
  maxStringChars: 200,
  maxVertices: 12,
  maxEdges: 40,
  intBound: 1_000_000,
  labelChars: 60,
  descriptionChars: 200,
} as const;
const L = FORGE_INPUT_LIMITS;

const RESERVED_NAMES: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype", "hasOwnProperty", "toString", "valueOf"]);
const NameSchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,31}$/, "A name starts with a letter or _ and uses letters, digits and _ (at most 32 characters).")
  .refine((n) => !RESERVED_NAMES.has(n), "This name is reserved.");
const base = {
  name: NameSchema,
  label: z.string().trim().min(1).max(L.labelChars),
  description: z.string().max(L.descriptionChars).optional(),
};
const IntSchema = z.number().int().min(-L.intBound).max(L.intBound);

const IntFieldSchema = z.object({ kind: z.literal("int"), ...base, min: IntSchema, max: IntSchema, default: IntSchema });
const IntArrayFieldSchema = z.object({
  kind: z.literal("intArray"),
  ...base,
  minLength: z.number().int().min(0).max(L.maxArrayLength),
  maxLength: z.number().int().min(1).max(L.maxArrayLength),
  min: IntSchema,
  max: IntSchema,
  sorted: z.boolean().optional(),
  unique: z.boolean().optional(),
  default: z.array(IntSchema).max(L.maxArrayLength),
});
const StringFieldSchema = z.object({
  kind: z.literal("string"),
  ...base,
  maxLength: z.number().int().min(1).max(L.maxStringChars),
  default: z.string().max(L.maxStringChars),
});
const BoolFieldSchema = z.object({ kind: z.literal("bool"), ...base, default: z.boolean() });
const GraphFieldSchema = z.object({
  kind: z.literal("graph"),
  ...base,
  maxVertices: z.number().int().min(1).max(L.maxVertices),
  maxEdges: z.number().int().min(0).max(L.maxEdges),
  directed: z.boolean().optional(),
  weighted: z.boolean().optional(),
  default: z.object({ vertices: z.array(z.string().max(20)).max(L.maxVertices), edges: z.array(z.array(IntSchema).min(2).max(3)).max(L.maxEdges) }),
});

const ForgeInputFieldUnion = z.discriminatedUnion("kind", [IntFieldSchema, IntArrayFieldSchema, StringFieldSchema, BoolFieldSchema, GraphFieldSchema]);
export type ForgeInputField = z.infer<typeof ForgeInputFieldUnion>;
export type ForgeInputKind = ForgeInputField["kind"];

function consistencyProblem(field: ForgeInputField): { path: string; message: string } | null {
  if (field.kind === "int" && field.min > field.max) return { path: "min", message: "min must not be greater than max." };
  if (field.kind === "intArray") {
    if (field.minLength > field.maxLength) return { path: "minLength", message: "minLength must not be greater than maxLength." };
    if (field.min > field.max) return { path: "min", message: "min must not be greater than max." };
  }
  const bad = validateForgeFieldValue(field, field.default);
  return bad ? { path: "default", message: `The default ${bad}` } : null;
}

/** One input field. The default must satisfy the field's own constraints. */
export const ForgeInputFieldSchema = ForgeInputFieldUnion.superRefine((field, ctx) => {
  const problem = consistencyProblem(field);
  if (problem) ctx.addIssue({ code: "custom", message: problem.message, path: [problem.path] });
});

/** At most 8 fields, unique names. */
export const ForgeInputSpecSchema = z.array(ForgeInputFieldSchema).max(L.maxFields).superRefine((spec, ctx) => {
  const seen = new Set<string>();
  spec.forEach((field, i) => {
    if (seen.has(field.name)) ctx.addIssue({ code: "custom", message: `Duplicate input name "${field.name}".`, path: [i, "name"] });
    seen.add(field.name);
  });
});
export type ForgeInputSpec = z.infer<typeof ForgeInputSpecSchema>;

export const ForgeInputsSchema = z.record(z.string(), z.unknown());
export type ForgeInputs = z.infer<typeof ForgeInputsSchema>;

/** R6: the ForgeCode that failed to run and why. Sent only by the explicit "Fix with AI" action. */
export const FORGE_ERROR_MAX_CHARS = 1_000;
export const ForgePreviousSchema = z.object({
  forgeCode: z.string().min(1).max(LIMITS.forge.codeMaxChars),
  error: z.string().min(1).max(FORGE_ERROR_MAX_CHARS),
});
export type ForgePrevious = z.infer<typeof ForgePreviousSchema>;

/** Same size gate as the other code-to-visualization requests. */
export const GenerateForgeRequestSchema = z.object({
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
  previous: ForgePreviousSchema.optional(),
});

const generatedShape = {
  forgeCode: z.string().min(1).max(LIMITS.forge.codeMaxChars),
  inputSpec: ForgeInputSpecSchema,
  inputs: ForgeInputsSchema,
};

/** What the AI must produce (the server adds `cached`). Inputs are cross-checked by the service with validateForgeInputs. */
export const GenerateForgeOutputSchema = z.object(generatedShape);
export type GenerateForgeOutput = z.infer<typeof GenerateForgeOutputSchema>;

/** The wire response: the output plus `cached`, with the inputs checked against the spec. */
export const GenerateForgeResponseSchema = z.object({ ...generatedShape, cached: z.boolean() }).superRefine((value, ctx) => {
  const checked = validateForgeInputs(value.inputSpec, value.inputs);
  if (checked.ok) return;
  for (const e of checked.errors) ctx.addIssue({ code: "custom", message: `${e.field} ${e.message}`.trim(), path: e.field ? ["inputs", e.field] : ["inputs"] });
});

export type GenerateForgeRequest = z.infer<typeof GenerateForgeRequestSchema>;
export type GenerateForgeResponse = z.infer<typeof GenerateForgeResponseSchema>;

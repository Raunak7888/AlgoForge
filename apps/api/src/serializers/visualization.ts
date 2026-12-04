import { z } from "zod";
import {
  AnalysisLanguageSchema,
  ForgeInputSpecSchema,
  VisualizationStructureSchema,
  validateForgeInputs,
  type ForgeInputSpec,
  type Visualization,
  type VisualizationSummary,
} from "@algoforge/contracts";
import { toIso } from "./dates";

const StructuresSchema = z.array(VisualizationStructureSchema);

export interface VisualizationSummaryRow {
  id: string;
  title: string;
  description: string | null;
  language: string | null;
  structures: unknown;
  stepCount: number;
  schemaVersion: number;
  forkedFromId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}
export interface VisualizationRow extends VisualizationSummaryRow {
  script: string;
  code: string | null;
  /** R5. Optional so rows from before the forge columns (and test fixtures) still serialize. */
  forgeCode?: string | null;
  inputSpec?: unknown;
  inputs?: unknown;
  /** R7. Owner views only. */
  analysisId?: string | null;
}

/** Stored JSON is data, not trusted: anything unreadable degrades to an empty list or null. */
export function serializeVisualizationSummary(row: VisualizationSummaryRow): VisualizationSummary {
  const structures = StructuresSchema.safeParse(row.structures);
  const language = AnalysisLanguageSchema.safeParse(row.language);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    language: language.success ? language.data : null,
    structures: structures.success ? structures.data : [],
    stepCount: row.stepCount,
    schemaVersion: row.schemaVersion,
    forkedFromId: row.forkedFromId,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

/** Never includes userId. */
/** Stored JSON is data, not trusted: forge data is returned only when all of it is readable and consistent. */
function forgeOf(row: VisualizationRow): { forgeCode: string | null; inputSpec: ForgeInputSpec | null; inputs: Record<string, unknown> | null } {
  const none = { forgeCode: null, inputSpec: null, inputs: null };
  if (typeof row.forgeCode !== "string" || row.forgeCode === "") return none;
  const spec = ForgeInputSpecSchema.safeParse(row.inputSpec);
  if (!spec.success) return none;
  const inputs = row.inputs;
  if (typeof inputs !== "object" || inputs === null || Array.isArray(inputs)) return none;
  if (!validateForgeInputs(spec.data, inputs).ok) return none;
  return { forgeCode: row.forgeCode, inputSpec: spec.data, inputs: inputs as Record<string, unknown> };
}

/** Never includes userId. The forge fields are for the owner only: public shares use their own whitelist. */
export function serializeVisualization(row: VisualizationRow): Visualization {
  return { ...serializeVisualizationSummary(row), script: row.script, code: row.code, ...forgeOf(row), analysisId: row.analysisId ?? null };
}

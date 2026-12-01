import { ForgeInputSpecSchema, LIMITS, validateForgeInputs, type CreateVisualizationRequest, type ForgeInputSpec, type UpdateVisualizationRequest } from "@algoforge/contracts";
import type { Prisma } from "@algoforge/db";
import { SCRIPT_SCHEMA_VERSION } from "@algoforge/visualizer-core";
import { visualizationRepository, type VisualizationWrite } from "../repositories/visualization.repository";
import { AppError } from "../utils/app-error";
import { paginate } from "../utils/pagination";
import { checkForgeCode } from "./forge/static-check";
import { assertValidScript } from "./script.service";
import { analysisRepository } from "../repositories/analysis.repository";
import { normalizeCodeForCache } from "../utils/ai-cache-keys";

const asJson = (value: unknown) => value as unknown as Prisma.InputJsonValue;

/** R7: a visualization may point at the analysis its code came from, but only when its code really is the analyzed code. */
async function assertLinkable(userId: string, analysisId: string, code: string | null | undefined): Promise<void> {
  const analysis = await analysisRepository.findOneByUser(userId, analysisId);
  if (!analysis) throw AppError.notFound("Analysis not found.");
  if (typeof code !== "string" || normalizeCodeForCache(code) !== normalizeCodeForCache(analysis.code)) {
    throw AppError.badRequest("The code of this visualization is not the code that was analyzed, so it cannot be linked to that analysis.", [
      { path: "analysisId", message: "The code does not match the analysis." },
    ]);
  }
}

async function stillMatches(userId: string, analysisId: string, code: string | null): Promise<boolean> {
  const analysis = await analysisRepository.findOneByUser(userId, analysisId);
  return analysis !== null && code !== null && normalizeCodeForCache(code) === normalizeCodeForCache(analysis.code);
}

interface ForgeBundle {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  inputs: Record<string, unknown>;
}

/** Defence in depth: stored ForgeCode must pass the static check and its inputs must match its specification. */
function assertValidForge(bundle: ForgeBundle): void {
  const code = checkForgeCode(bundle.forgeCode);
  if (!code.ok) {
    throw AppError.badRequest("Invalid ForgeCode: " + code.diagnostics[0].message, code.diagnostics.slice(0, 20).map((d) => ({ path: "forgeCode:" + d.line + ":" + d.column, message: d.message })));
  }
  const inputs = validateForgeInputs(bundle.inputSpec, bundle.inputs);
  if (!inputs.ok) {
    const first = inputs.errors[0];
    throw AppError.badRequest("Invalid inputs: " + (first.field + " " + first.message).trim(), inputs.errors.slice(0, 20).map((e) => ({ path: "inputs." + e.field, message: e.message })));
  }
}

/**
 * Ownership-safe data access for saved visualizations.
 * Every method takes the acting user's id and passes it into the query, so another
 * person's row is simply "not found". Scripts are compiled with the shared compiler before they are stored.
 */
class VisualizationService {
  create(userId: string, data: VisualizationWrite) {
    return visualizationRepository.create(userId, data);
  }

  async get(userId: string, id: string) {
    const row = await visualizationRepository.findOneByUser(id, userId);
    if (!row) throw AppError.notFound("Visualization not found.");
    return row;
  }

  async list(userId: string, query: { limit: number; cursor?: string }) {
    const rows = await visualizationRepository.findPageByUser(userId, { take: query.limit + 1, cursor: query.cursor });
    return paginate(rows, query.limit, (row) => row.id);
  }

  async update(userId: string, id: string, patch: Partial<VisualizationWrite>) {
    const result = await visualizationRepository.updateByUser(id, userId, patch);
    if (result.count === 0) throw AppError.notFound("Visualization not found.");
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await visualizationRepository.deleteByUser(id, userId);
    if (result.count === 0) throw AppError.notFound("Visualization not found.");
  }

  /** Validate the script, enforce the per-user cap, then store it with the derived structures and step count. */
  async createFromRequest(userId: string, input: CreateVisualizationRequest) {
    const analysis = assertValidScript(input.script);
    const forge =
      input.forgeCode !== undefined && input.inputSpec !== undefined && input.inputs !== undefined
        ? { forgeCode: input.forgeCode, inputSpec: input.inputSpec, inputs: input.inputs }
        : null;
    if (forge) assertValidForge(forge);
    // R7: link to the analysis only when the code really is the analyzed code.
    const analysisId = input.analysisId ?? null;
    if (analysisId !== null) await assertLinkable(userId, analysisId, input.code);
    const count = await visualizationRepository.countByUser(userId);
    if (count >= LIMITS.visualization.maxPerUser) {
      throw AppError.conflict(`You have reached the limit of ${LIMITS.visualization.maxPerUser} saved visualizations. Delete one first.`);
    }
    return this.create(userId, {
      title: input.title,
      description: input.description ?? null,
      script: input.script,
      code: input.code ?? null,
      language: input.language ?? null,
      structures: asJson(analysis.structures),
      stepCount: analysis.stepCount,
      schemaVersion: SCRIPT_SCHEMA_VERSION,
      ...(forge ? { forgeCode: forge.forgeCode, inputSpec: asJson(forge.inputSpec), inputs: asJson(forge.inputs) } : {}),
      ...(analysisId !== null ? { analysisId } : {}),
    });
  }

  async updateFromRequest(userId: string, id: string, input: UpdateVisualizationRequest) {
    const patch: Partial<VisualizationWrite> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.code !== undefined) patch.code = input.code;
    if (input.language !== undefined) patch.language = input.language;
    // R7: a link is set only against the code being saved; new code that no longer matches drops an existing link.
    if (input.analysisId !== undefined) {
      if (input.analysisId === null) {
        patch.analysisId = null;
      } else {
        const code = input.code !== undefined ? input.code : (await this.get(userId, id)).code;
        await assertLinkable(userId, input.analysisId, code);
        patch.analysisId = input.analysisId;
      }
    } else if (input.code !== undefined) {
      const row = await this.get(userId, id);
      if (row.analysisId && !(await stillMatches(userId, row.analysisId, input.code))) patch.analysisId = null;
    }
    if (input.script !== undefined) {
      const analysis = assertValidScript(input.script);
      patch.script = input.script;
      patch.structures = asJson(analysis.structures);
      patch.stepCount = analysis.stepCount;
      patch.schemaVersion = SCRIPT_SCHEMA_VERSION;
    }
    if (input.forgeCode !== undefined || input.inputSpec !== undefined || input.inputs !== undefined) {
      const given = [input.forgeCode, input.inputSpec, input.inputs];
      if (given.some((v) => v === null)) {
        if (given.some((v) => v !== null && v !== undefined)) {
          throw AppError.badRequest("To remove ForgeCode, set forgeCode, inputSpec and inputs to null together.");
        }
        patch.forgeCode = null;
        patch.inputSpec = null;
        patch.inputs = null;
      } else {
        const row = await this.get(userId, id);
        const storedSpec = ForgeInputSpecSchema.safeParse(row.inputSpec);
        const storedInputs = row.inputs !== null && typeof row.inputs === "object" && !Array.isArray(row.inputs) ? (row.inputs as Record<string, unknown>) : null;
        const forgeCode = input.forgeCode ?? row.forgeCode ?? null;
        const inputSpec = input.inputSpec ?? (storedSpec.success ? storedSpec.data : null);
        const inputs = input.inputs ?? storedInputs;
        if (forgeCode === null || inputSpec === null || inputs === null) {
          throw AppError.badRequest("ForgeCode, its input specification and its inputs must be saved together.");
        }
        assertValidForge({ forgeCode, inputSpec, inputs });
        patch.forgeCode = forgeCode;
        patch.inputSpec = asJson(inputSpec);
        patch.inputs = asJson(inputs);
      }
    }
    return this.update(userId, id, patch);
  }
}

export const visualizationService = new VisualizationService();

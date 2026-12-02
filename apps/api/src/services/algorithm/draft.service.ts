/* R9-MANAGED: AI-assisted drafting. Same shape as the other AI services: reserve quota, generate, validate,
 * one retry, record usage, release the reservation on EVERY failure. It never creates or updates an algorithm. */
import { AppError } from "../../utils/app-error";
import type { AlgorithmDraftResponse, DraftAlgorithmRequest } from "@algoforge/contracts";
import { env } from "../../config/env";
import { ALGORITHM_DRAFT_PROMPT_VERSION, buildAlgorithmDraftMessages } from "../../prompts/algorithm-draft.prompt";
import { algorithmRepository } from "../../repositories/algorithm.repository";
import { categoryRepository } from "../../repositories/category.repository";
import { logger, serializeError } from "../../utils/logger";
import { aiService } from "../ai.service";
import { aiUsageService } from "../ai-usage.service";
import { quotaService } from "../quota.service";
import { evaluateDraftAnswer, type DraftEvaluation } from "./draft-evaluate";

const ATTEMPTS = 2;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/g, "");
}

class AlgorithmDraftService {
  async draft(userId: string, input: DraftAlgorithmRequest, signal?: AbortSignal): Promise<AlgorithmDraftResponse> {
    const category = await categoryRepository.findByIdentifier(input.categoryId);
    if (!category) throw AppError.badRequest(`Category "${input.categoryId}" does not exist.`);
    const slug = slugify(input.name);
    if (!slug) throw AppError.badRequest("The name must contain letters or digits.");
    if (await algorithmRepository.findBySlugExists(slug)) throw AppError.conflict(`An algorithm with the slug "${slug}" already exists.`);

    const knownSlugs = await algorithmRepository.listSlugs();
    const known = new Set(knownSlugs);

    const reservation = await quotaService.reserve(userId, "visualize");
    try {
      let previous: { raw: string; problems: string[] } | undefined;
      let accepted: Extract<DraftEvaluation, { ok: true }> | null = null;
      let lastProblems: { path: string; message: string }[] = [];
      let usage = { tokensIn: 0, tokensOut: 0 };

      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const generated = await aiService.generateTextWithUsage(
          buildAlgorithmDraftMessages({ name: input.name, slug, category: { id: category.id, label: category.label }, knownSlugs, previous }),
          {
            timeoutMs: env.ai.visualizeTimeoutMs,
            maxOutputTokens: env.ai.visualizeMaxOutputTokens,
            responseFormat: "json",
            ...(signal ? { signal } : {}),
          },
        );
        usage = { tokensIn: usage.tokensIn + generated.usage.tokensIn, tokensOut: usage.tokensOut + generated.usage.tokensOut };
        const result = evaluateDraftAnswer(generated.content, { slug, knownSlugs: known });
        if (result.ok) {
          accepted = result;
          break;
        }
        logger.warn("algorithm draft: answer needs fixes", { attempt, problems: result.problems.length, prompt: ALGORITHM_DRAFT_PROMPT_VERSION });
        lastProblems = result.problems;
        previous = { raw: result.echo, problems: result.problems.map((p) => `${p.path}: ${p.message}`) };
      }

      if (!accepted) {
        throw new AppError(502, "The AI could not produce a valid draft. Nothing was saved.", "AI_INVALID_OUTPUT", lastProblems);
      }

      try {
        await aiUsageService.record(userId, "visualize", usage);
      } catch (error) {
        logger.warn("ai usage could not be recorded", { userId, ...serializeError(error) });
      }

      const o = accepted.output;
      return {
        draft: {
          slug,
          name: input.name.trim(),
          categoryId: category.id,
          description: o.description,
          difficulty: o.difficulty,
          tags: o.tags,
          complexity: o.complexity,
          displayCodes: [
            { language: "javascript", code: o.javascript },
            { language: "python", code: o.python },
          ],
          content: o.content,
          script: accepted.scriptText,
          forgeCode: o.forgeCode ?? null,
          inputSpec: o.inputSpec ?? null,
          defaultInputs: o.defaultInputs ?? null,
        },
        isPublished: false,
        warnings: [],
      };
    } catch (error) {
      await reservation.release();
      throw error;
    }
  }
}

export const algorithmDraftService = new AlgorithmDraftService();

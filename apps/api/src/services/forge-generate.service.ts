/* R5-MANAGED: code -> ForgeCode + input spec + default inputs. Same shape as visualization-generate.service:
 * cache first (no quota), reserve, generate, validate, one retry, cache, record usage; release on EVERY failure. */
import type { AnalysisLanguage, ForgePrevious, GenerateForgeOutput, GenerateForgeResponse } from "@algoforge/contracts";
import { env } from "../config/env";
import { FORGE_PROMPT_VERSION, buildForgeMessages } from "../prompts/forge.prompt";
import { AppError } from "../utils/app-error";
import { hashNormalizedCode, normalizeCodeForCache } from "../utils/ai-cache-keys";
import { logger, serializeError } from "../utils/logger";
import { aiService } from "./ai.service";
import { aiUsageService } from "./ai-usage.service";
import { evaluateForgeAnswer, evaluateForgeValue } from "./forge/evaluate";
import { layeredCache } from "./lib/layered-cache";
import { quotaService } from "./quota.service";

const ATTEMPTS = 2;

/** The key holds the prompt version, the language and the hash of the normalized code. */
export const forgeCacheKey = (language: AnalysisLanguage, code: string): string =>
  `ai:forge:${FORGE_PROMPT_VERSION}:${language}:${hashNormalizedCode(code).slice(0, 32)}`;

class ForgeGenerateService {
  async generate(userId: string, input: { code: string; language: AnalysisLanguage; previous?: ForgePrevious }, signal?: AbortSignal): Promise<GenerateForgeResponse> {
    const code = normalizeCodeForCache(input.code);
    const key = forgeCacheKey(input.language, code);

    // A cached answer is checked again (static check, inputs) before it is trusted. A hit never uses quota.
    // R6: a repair never reads the cache (it would return the very code that failed).
    const hit = input.previous ? null : await layeredCache.get<unknown>(key);
    if (hit) {
      const cached = evaluateForgeValue(hit);
      if (cached.ok && cached.output) return { ...cached.output, cached: true };
    }

    const reservation = await quotaService.reserve(userId, "visualize");
    try {
      let previous: { raw: string; problems: string[] } | undefined;
      let output: GenerateForgeOutput | null = null;
      let usage = { tokensIn: 0, tokensOut: 0 };

      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const generated = await aiService.generateTextWithUsage(buildForgeMessages({ code, language: input.language, previous, repair: input.previous }), {
          timeoutMs: env.ai.visualizeTimeoutMs,
          maxOutputTokens: env.ai.visualizeMaxOutputTokens,
          responseFormat: "json",
          ...(signal ? { signal } : {}),
        });
        usage = { tokensIn: usage.tokensIn + generated.usage.tokensIn, tokensOut: usage.tokensOut + generated.usage.tokensOut };
        const result = evaluateForgeAnswer(generated.content);
        if (result.ok && result.output) {
          output = result.output;
          break;
        }
        logger.warn("forge: answer needs fixes", { attempt, stage: result.stage, problems: result.problems.length });
        previous = { raw: result.echo, problems: result.problems };
      }

      if (!output) throw AppError.aiInvalidOutput("The AI could not turn this code into runnable ForgeCode. Try a shorter or simpler piece of code.");

      try {
        // R6: a repair is never cached. Its input includes caller-supplied text, and the cache is shared by everyone who submits this code.
        if (!input.previous) await layeredCache.set(key, output);
      } catch (error) {
        logger.warn("forge: result could not be cached", serializeError(error));
      }
      try {
        await aiUsageService.record(userId, "visualize", usage);
      } catch (error) {
        logger.warn("ai usage could not be recorded", { userId, ...serializeError(error) });
      }
      return { ...output, cached: false };
    } catch (error) {
      await reservation.release();
      throw error;
    }
  }
}

export const forgeGenerateService = new ForgeGenerateService();

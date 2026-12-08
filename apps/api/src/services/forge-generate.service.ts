/* R5-MANAGED: code -> ForgeCode + input spec + default inputs.
 * Lookup order (none of these uses quota): memory / Redis -> published catalog algorithm with the same code ->
 * forge_cache table (SHA-256 of the normalized code) -> the AI. Everything read back is validated again before it is trusted.
 * New AI results are written to forge_cache, so they survive a restart and are shared by everyone who submits this code. */
import type { AnalysisLanguage, ForgePrevious, GenerateForgeOutput, GenerateForgeResponse } from "@algoforge/contracts";
import { env } from "../config/env";
import { FORGE_PROMPT_VERSION, buildForgeMessages } from "../prompts/forge.prompt";
import { forgeCacheRepository, type StoredForge } from "../repositories/forge-cache.repository";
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

const accept = (stored: StoredForge | unknown): GenerateForgeOutput | null => {
  const checked = evaluateForgeValue(stored);
  return checked.ok && checked.output ? checked.output : null;
};

class ForgeGenerateService {
  /** A stored answer for this code, or null. Never throws: a broken store only means "ask the AI". */
  private async lookup(language: AnalysisLanguage, code: string, key: string): Promise<GenerateForgeOutput | null> {
    try {
      const fast = accept(await layeredCache.get<unknown>(key));
      if (fast) return fast;

      const hash = hashNormalizedCode(code);
      const found = accept(await forgeCacheRepository.findInCatalog(language, hash)) ?? accept(await forgeCacheRepository.findByHash(language, hash, FORGE_PROMPT_VERSION));
      if (found) await layeredCache.set(key, found);
      return found;
    } catch (error) {
      logger.warn("forge: stored lookup failed, generating instead", serializeError(error));
      return null;
    }
  }

  async generate(userId: string, input: { code: string; language: AnalysisLanguage; previous?: ForgePrevious }, signal?: AbortSignal): Promise<GenerateForgeResponse> {
    const code = normalizeCodeForCache(input.code);
    const key = forgeCacheKey(input.language, code);

    // R6: a repair never reads the stores (it would return the very code that failed).
    if (!input.previous) {
      const stored = await this.lookup(input.language, code, key);
      if (stored) return { ...stored, cached: true };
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

      // R6: a repair is never stored. Its input includes caller-supplied text, and the stores are shared by everyone who submits this code.
      if (!input.previous) {
        try {
          await layeredCache.set(key, output);
        } catch (error) {
          logger.warn("forge: result could not be cached", serializeError(error));
        }
        try {
          await forgeCacheRepository.save(input.language, hashNormalizedCode(code), output, FORGE_PROMPT_VERSION);
        } catch (error) {
          logger.warn("forge: result could not be stored", serializeError(error));
        }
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

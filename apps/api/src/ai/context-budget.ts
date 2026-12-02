/* R8-MANAGED: prompt size budget for the assistant. Pure apart from the configured limit, so it is easy to test. */
import { env } from "../config/env";
import type { AIMessage } from "../services/providers/ai-provider";
import { AppError } from "../utils/app-error";
import { logger, serializeError } from "../utils/logger";

export const DEFAULT_CONTEXT_TOKEN_LIMIT = 200_000;
export const MIN_CONTEXT_TOKEN_LIMIT = 4_096;
/** Above this share of the limit the estimate is not trusted and the provider counts exactly. */
export const EXACT_COUNT_THRESHOLD = 0.7;
export const CHARS_PER_TOKEN = 3.5;
export const CONTEXT_LIMIT_MESSAGE = "This conversation is too long for the assistant's context window. Summarize the conversation or start a new chat to continue.";

export function resolveContextLimit(value: unknown): number {
  if (value === undefined || value === null) return DEFAULT_CONTEXT_TOKEN_LIMIT;
  if (typeof value !== "number" || !Number.isInteger(value) || value < MIN_CONTEXT_TOKEN_LIMIT) {
    throw new Error(`AI_CONTEXT_TOKEN_LIMIT must be a whole number of at least ${MIN_CONTEXT_TOKEN_LIMIT}.`);
  }
  return value;
}

/** Configured with AI_CONTEXT_TOKEN_LIMIT (default 200 000). An invalid value stops the server at startup. */
export const CONTEXT_TOKEN_LIMIT: number = resolveContextLimit(env.ai?.contextTokenLimit);

export const estimateTokens = (text: string): number => Math.ceil(text.length / CHARS_PER_TOKEN);

export function estimateMessagesTokens(messages: readonly AIMessage[]): number {
  let chars = 0;
  for (const m of messages) chars += m.content.length;
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

export type CountTokens = (messages: AIMessage[]) => Promise<number>;
export type TokenCountMethod = "estimate" | "exact" | "estimate-fallback";
export interface MeasuredPrompt {
  tokens: number;
  method: TokenCountMethod;
}

/**
 * Size of the FINAL prompt (system rules, context, history, question). Cheap estimate first; the provider counts
 * exactly only when the estimate passes 70% of the limit. If exact counting fails, the estimate is used and logged.
 */
export async function measurePrompt(messages: AIMessage[], options: { limit?: number; count?: CountTokens } = {}): Promise<MeasuredPrompt> {
  const limit = resolveContextLimit(options.limit ?? CONTEXT_TOKEN_LIMIT);
  const estimate = estimateMessagesTokens(messages);
  if (estimate <= limit * EXACT_COUNT_THRESHOLD) return { tokens: estimate, method: "estimate" };
  if (!options.count) {
    logger.warn("context budget: exact counting is not available, using the estimate", { estimate, limit });
    return { tokens: estimate, method: "estimate-fallback" };
  }
  try {
    const exact = await options.count(messages);
    if (!Number.isFinite(exact) || exact < 0) throw new Error("The provider returned an invalid token count.");
    return { tokens: Math.ceil(exact), method: "exact" };
  } catch (error) {
    logger.warn("context budget: exact token count failed, using the estimate", { estimate, limit, ...serializeError(error) });
    return { tokens: estimate, method: "estimate-fallback" };
  }
}

/** Throws CONTEXT_LIMIT_EXCEEDED (409) when prompt + reserved output tokens would pass the limit. */
export async function enforceContextBudget(
  messages: AIMessage[],
  options: { outputReserve: number; limit?: number; count?: CountTokens },
): Promise<MeasuredPrompt & { limit: number }> {
  const limit = resolveContextLimit(options.limit ?? CONTEXT_TOKEN_LIMIT);
  const measured = await measurePrompt(messages, { limit, ...(options.count ? { count: options.count } : {}) });
  if (measured.tokens + options.outputReserve > limit) throw AppError.contextLimitExceeded(CONTEXT_LIMIT_MESSAGE);
  return { ...measured, limit };
}

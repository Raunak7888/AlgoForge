/* R8-MANAGED: assistant sessions. Full-history prompts under a token budget, summaries, new chats from a summary, streaming. */
import { LIMITS, type CreateExplainSessionRequest, type SendMessageRequest } from "@algoforge/contracts";
import { buildAssistantContext, detectIntent } from "../ai/context-builder";
import { CONTEXT_TOKEN_LIMIT, enforceContextBudget, estimateMessagesTokens, estimateTokens } from "../ai/context-budget";
import { env } from "../config/env";
import { buildAssistantMessages } from "../prompts/assistant.prompt";
import { buildSummaryMessages } from "../prompts/summary.prompt";
import { explanationMessageRepository } from "../repositories/explanation-message.repository";
import { explanationSessionRepository, toMessageRow, type MessageRow } from "../repositories/explanation-session.repository";
import { AppError } from "../utils/app-error";
import { logger, serializeError } from "../utils/logger";
import { paginate } from "../utils/pagination";
import { encodeSessionCursor, type ListMessagesQuery, type ListSessionsQuery } from "../validation/explanation-session";
import { aiService } from "./ai.service";
import type { AIMessage, AIUsage } from "./providers/ai-provider";
import { aiUsageService } from "./ai-usage.service";
import { layeredCache } from "./lib/layered-cache";
import { quotaService } from "./quota.service";
import { publicShareCacheKey } from "./lib/share-cache";
import { shareService } from "./share.service";

/** Kept as an export for existing imports and tests; it is now the unified key. */
export const publicCacheKey = publicShareCacheKey;

/** Summarizing reads the whole transcript; above this estimate one summary call is refused. */
const SUMMARY_MAX_INPUT_TOKENS = 800_000;

export interface SessionContextInfo {
  contextTokens: number;
  hasSummary: boolean;
  summaryUptoSeq: number;
  contextLimit: number;
}
export interface ExchangeResult {
  userMessage: MessageRow;
  assistantMessage: MessageRow;
  usage: { used: number; limit: number };
}
export interface OpenedStream {
  /** Generates and persists. Safe to call more than once: the exchange is saved at most once. */
  run(onDelta: (text: string) => void): Promise<ExchangeResult>;
  /** Gives the quota back when run() was never started or did not finish. A no-op after success. */
  cancel(): Promise<void>;
}
interface Prepared {
  messages: AIMessage[];
  promptTokens: number;
}

const contextInfo = (s: { summary: string | null; summaryUptoSeq: number; contextTokens: number }): SessionContextInfo => ({
  contextTokens: s.contextTokens,
  hasSummary: s.summary !== null && s.summary.trim() !== "",
  summaryUptoSeq: s.summaryUptoSeq,
  contextLimit: CONTEXT_TOKEN_LIMIT,
});

/** What the meter shows: the provider's own count of this call, or, if it reported none, our best estimate. */
const measuredTokens = (usage: AIUsage, promptTokens: number, answer: string): number => {
  const reported = usage.tokensIn + usage.tokensOut;
  return reported > 0 ? reported : promptTokens + estimateTokens(answer);
};

/**
 * Private reads always go to the database with the owner in the query, so there is no private cache to leak
 * and no cached-vs-fresh shape difference. Only the public share view is cached.
 */
class ExplanationSessionService {
  async createSession(userId: string, input: CreateExplainSessionRequest): Promise<{ session: Awaited<ReturnType<typeof explanationSessionRepository.create>>; context: SessionContextInfo }> {
    if (input.fromSessionId) {
      // Owner-scoped: someone else's chat and a missing chat are the same 404.
      const source = await explanationSessionRepository.findContextState(input.fromSessionId, userId);
      if (!source) throw AppError.notFound("Session not found.");
      const summary = source.summary?.trim() ?? "";
      if (summary === "") throw AppError.conflict("Summarize that chat first, then start a new chat from its summary.");
      const title = (input.title ?? `Continued: ${source.title ?? "earlier chat"}`).slice(0, LIMITS.title.maxChars);
      const contextTokens = estimateTokens(summary);
      const session = await explanationSessionRepository.createFromSummary(userId, { title, summary, contextTokens });
      return { session, context: contextInfo({ summary, summaryUptoSeq: 0, contextTokens }) };
    }
    const session = await explanationSessionRepository.create(userId, input.title);
    return { session, context: contextInfo({ summary: null, summaryUptoSeq: 0, contextTokens: 0 }) };
  }

  async listSessions(userId: string, query: ListSessionsQuery) {
    const rows = await explanationSessionRepository.findManyByUser(userId, {
      take: query.limit + 1, cursorUpdatedAt: query.cursorUpdatedAt, cursorId: query.cursorId,
    });
    const page = paginate(rows, query.limit, (row) => encodeSessionCursor({ updatedAt: row.updatedAt.toISOString(), id: row.id }));
    return { ...page, items: await shareService.withShareState(userId, "explain", page.items) };
  }

  async getSession(userId: string, id: string) {
    const found = await explanationSessionRepository.findOwned(id, userId);
    if (!found) throw AppError.notFound("Session not found.");
    const state = await explanationSessionRepository.findContextState(id, userId);
    const [session] = await shareService.withShareState(userId, "explain", [found]);
    const rows = await explanationMessageRepository.listBySession(id, userId, { take: LIMITS.assistant.maxMessagesPerSession });
    const context = contextInfo(state ?? { summary: null, summaryUptoSeq: 0, contextTokens: 0 });
    return { session, messages: rows.map(toMessageRow), context };
  }

  async listMessages(userId: string, id: string, query: ListMessagesQuery) {
    const session = await explanationSessionRepository.findOwned(id, userId);
    if (!session) throw AppError.notFound("Session not found.");
    const rows = await explanationMessageRepository.listBySession(id, userId, { take: query.limit + 1, afterSeq: query.afterSeq });
    return paginate(rows.map(toMessageRow), query.limit, (row) => String(row.seq));
  }

  async renameSession(userId: string, id: string, title: string) {
    const result = await explanationSessionRepository.rename(id, userId, title);
    if (result.count === 0) throw AppError.notFound("Session not found.");
    const found = await explanationSessionRepository.findOwned(id, userId);
    if (!found) throw AppError.notFound("Session not found.");
    const [session] = await shareService.withShareState(userId, "explain", [found]);
    return session;
  }

  /**
   * Everything that can be refused cheaply happens here, before quota is reserved and before any byte is streamed:
   * ownership, chat capacity, the summary, the messages after it, the workspace context and the token budget.
   */
  private async prepare(userId: string, sessionId: string, input: SendMessageRequest, signal?: AbortSignal): Promise<Prepared> {
    const state = await explanationSessionRepository.findContextState(sessionId, userId);
    if (!state) throw AppError.notFound("Session not found.");

    const max = LIMITS.assistant.maxMessagesPerSession;
    const count = await explanationMessageRepository.countBySession(sessionId, userId);
    if (count + 2 > max) throw AppError.conflict(`This chat is full (${max} messages). Start a new chat to continue.`);

    // The summary plus every message after it. Recent messages are never silently dropped to make a request fit.
    const history = await explanationSessionRepository.listMessagesAfterSeq(sessionId, userId, state.summaryUptoSeq, max);
    const context = await buildAssistantContext(input.context, userId);
    const messages = buildAssistantMessages({ context, history, summary: state.summary, query: input.query });
    const budget = await enforceContextBudget(messages, {
      outputReserve: env.ai.assistantMaxOutputTokens,
      count: (m) => aiService.countTokens(m, signal),
    });
    return { messages, promptTokens: budget.tokens };
  }

  private async recordUsage(userId: string, usage: AIUsage): Promise<void> {
    try {
      await aiUsageService.record(userId, "session", usage);
    } catch (error) {
      logger.warn("ai usage could not be recorded", { userId, ...serializeError(error) });
    }
  }

  private async commit(userId: string, sessionId: string, input: SendMessageRequest, prepared: Prepared, answer: string, usage: AIUsage): Promise<ExchangeResult> {
    const contextTokens = measuredTokens(usage, prepared.promptTokens, answer);
    const exchange = await explanationSessionRepository.appendExchange(sessionId, userId, {
      query: input.query,
      answer,
      intent: detectIntent(input.query),
      title: input.query.replace(/\s+/g, " ").trim().slice(0, 80),
      maxMessages: LIMITS.assistant.maxMessagesPerSession,
      contextTokens,
    });
    return { ...exchange, usage: { used: contextTokens, limit: CONTEXT_TOKEN_LIMIT } };
  }

  /** Order: validate and budget (cheap), reserve quota right before the paid call, release it on failure, write the exchange in one transaction. */
  async sendMessage(userId: string, sessionId: string, input: SendMessageRequest, signal?: AbortSignal): Promise<ExchangeResult> {
    const prepared = await this.prepare(userId, sessionId, input, signal);
    const reservation = await quotaService.reserve(userId, "session");
    let answer: string;
    let usage: AIUsage = { tokensIn: 0, tokensOut: 0 };
    try {
      const generated = await aiService.generateTextWithUsage(prepared.messages, {
        timeoutMs: env.ai.assistantTimeoutMs,
        maxOutputTokens: env.ai.assistantMaxOutputTokens,
        ...(signal ? { signal } : {}),
      });
      answer = generated.content.trim();
      usage = generated.usage;
      if (answer === "") throw AppError.aiInvalidOutput();
    } catch (error) {
      await reservation.release();
      throw error;
    }
    await this.recordUsage(userId, usage);
    return this.commit(userId, sessionId, input, prepared, answer, usage);
  }

  /**
   * Streaming. Everything that can fail with a normal HTTP error (404, 409 budget, 429 quota) happens here, before the
   * caller writes the first SSE byte. run() then streams; the exchange is saved only after a complete, non-aborted answer.
   */
  async openStream(userId: string, sessionId: string, input: SendMessageRequest, signal?: AbortSignal): Promise<OpenedStream> {
    const prepared = await this.prepare(userId, sessionId, input, signal);
    const reservation = await quotaService.reserve(userId, "session");
    let released = false;
    let consumed = false;
    let running: Promise<ExchangeResult> | null = null;

    const cancel = async (): Promise<void> => {
      if (released || consumed) return;
      released = true;
      await reservation.release();
    };

    const execute = async (onDelta: (text: string) => void): Promise<ExchangeResult> => {
      let answer: string;
      let usage: AIUsage;
      try {
        const generated = await aiService.streamTextWithUsage(
          prepared.messages,
          { timeoutMs: env.ai.assistantTimeoutMs, maxOutputTokens: env.ai.assistantMaxOutputTokens, ...(signal ? { signal } : {}) },
          onDelta,
        );
        if (signal?.aborted) throw AppError.badRequest("The request was cancelled.");
        answer = generated.content.trim();
        usage = generated.usage;
        if (answer === "") throw AppError.aiInvalidOutput();
      } catch (error) {
        await cancel(); // quota back, nothing saved, no usage recorded
        throw error;
      }
      consumed = true; // from here on the provider call is complete and the quota stays used
      await this.recordUsage(userId, usage);
      return this.commit(userId, sessionId, input, prepared, answer, usage);
    };

    return { run: (onDelta) => (running ??= execute(onDelta)), cancel };
  }

  /**
   * Summarizes everything after summaryUptoSeq (merged with the previous summary). The provider call runs with no
   * lock held; the write is a compare-and-set, so a concurrent summary or a stale snapshot fails with 409 and the
   * quota is released. summaryUptoSeq is the last message that was actually read, never more.
   */
  async summarizeSession(userId: string, sessionId: string, signal?: AbortSignal) {
    const state = await explanationSessionRepository.findContextState(sessionId, userId);
    if (!state) throw AppError.notFound("Session not found.");
    const rows = await explanationSessionRepository.listMessagesAfterSeq(sessionId, userId, state.summaryUptoSeq, LIMITS.assistant.maxMessagesPerSession);
    if (rows.length === 0) throw AppError.badRequest("There are no new messages to summarize.");
    const uptoSeq = rows[rows.length - 1].seq;

    const messages = buildSummaryMessages({ previousSummary: state.summary, messages: rows });
    if (estimateMessagesTokens(messages) > SUMMARY_MAX_INPUT_TOKENS) {
      throw AppError.conflict("This chat is too long to summarize in one step. Start a new chat instead.");
    }

    const reservation = await quotaService.reserve(userId, "session");
    let usage: AIUsage;
    let committed: { summaryUptoSeq: number; contextTokens: number };
    try {
      const generated = await aiService.generateTextWithUsage(messages, {
        timeoutMs: env.ai.summaryTimeoutMs,
        maxOutputTokens: env.ai.summaryMaxOutputTokens,
        ...(signal ? { signal } : {}),
      });
      const summary = generated.content.trim();
      usage = generated.usage;
      if (summary === "") throw AppError.aiInvalidOutput();
      // After a summary the next prompt is the summary (plus whatever arrives later); the meter restarts from it.
      committed = await explanationSessionRepository.commitSummary(sessionId, userId, {
        summary,
        uptoSeq,
        expectedUptoSeq: state.summaryUptoSeq,
        contextTokens: estimateTokens(summary),
      });
    } catch (error) {
      await reservation.release();
      throw error;
    }
    await this.recordUsage(userId, usage);
    return {
      hasSummary: true,
      summaryUptoSeq: committed.summaryUptoSeq,
      contextTokens: committed.contextTokens,
      usage: { used: committed.contextTokens, limit: CONTEXT_TOKEN_LIMIT },
    };
  }

  async deleteSession(userId: string, id: string): Promise<void> {
    const session = await explanationSessionRepository.findOwned(id, userId);
    if (!session) throw AppError.notFound("Session not found.");
    const shareId = (await shareService.activeShareMap(userId, "explain", [id])).get(id);
    const result = await explanationSessionRepository.delete(id, userId); // also deletes the shares row
    if (result.count === 0) throw AppError.notFound("Session not found.");
    if (shareId) await layeredCache.del(publicShareCacheKey(shareId));
  }

  async shareSession(userId: string, id: string) {
    const share = await shareService.create(userId, "explain", id);
    return { shareUrl: shareService.urlFor(share.shareId) };
  }
}

export const explanationSessionService = new ExplanationSessionService();

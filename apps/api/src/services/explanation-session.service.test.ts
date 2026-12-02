/* R8-MANAGED: history, budget, summaries, new chats and streaming. Fake repositories and providers only; no database, no network. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../utils/app-error";

const m = vi.hoisted(() => ({
  findContextState: vi.fn(), listMessagesAfterSeq: vi.fn(), appendExchange: vi.fn(), commitSummary: vi.fn(), createFromSummary: vi.fn(), create: vi.fn(),
  rename: vi.fn(), remove: vi.fn(), countBySession: vi.fn(), generate: vi.fn(), stream: vi.fn(), countTokens: vi.fn(), record: vi.fn(), reserve: vi.fn(), release: vi.fn(),
}));
vi.mock("../config/env", () => ({ env: { ai: { contextTokenLimit: 10_000, assistantTimeoutMs: 1000, assistantMaxOutputTokens: 1000, summaryTimeoutMs: 1000, summaryMaxOutputTokens: 500 } } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));
vi.mock("../ai/context-builder", () => ({
  buildAssistantContext: async () => ({ language: null, code: null, codeTruncated: false, script: null, scriptTruncated: false, step: null, algorithm: null, analysis: null }),
  detectIntent: () => "general",
}));
vi.mock("../repositories/explanation-session.repository", () => ({
  toMessageRow: (r: unknown) => r,
  explanationSessionRepository: {
    findContextState: m.findContextState, listMessagesAfterSeq: m.listMessagesAfterSeq, appendExchange: m.appendExchange, commitSummary: m.commitSummary,
    createFromSummary: m.createFromSummary, create: m.create, rename: m.rename, delete: m.remove, findOwned: vi.fn(),
  },
}));
vi.mock("../repositories/explanation-message.repository", () => ({ explanationMessageRepository: { countBySession: m.countBySession, listBySession: vi.fn() } }));
vi.mock("./ai.service", () => ({ aiService: { generateTextWithUsage: m.generate, streamTextWithUsage: m.stream, countTokens: m.countTokens } }));
vi.mock("./ai-usage.service", () => ({ aiUsageService: { record: m.record } }));
vi.mock("./quota.service", () => ({ quotaService: { reserve: m.reserve } }));
vi.mock("./lib/layered-cache", () => ({ layeredCache: { del: vi.fn() } }));
vi.mock("./lib/share-cache", () => ({ publicShareCacheKey: (id: string) => `share:${id}` }));
vi.mock("./share.service", () => ({ shareService: { withShareState: vi.fn(async (_u: string, _t: string, rows: unknown[]) => rows), activeShareMap: vi.fn(async () => new Map()), create: vi.fn(), urlFor: vi.fn() } }));

import { explanationSessionService as svc } from "./explanation-session.service";

const row = (seq: number, role: "user" | "assistant", content: string) => ({ id: `m${seq}`, seq, role, content, intent: null, createdAt: new Date() });
const state = (o: Record<string, unknown> = {}) => ({ id: "s1", title: "T", summary: null, summaryUptoSeq: 0, contextTokens: 0, ...o });
const input = { query: "what now?" };
const promptText = () => JSON.stringify(m.generate.mock.calls[0][0]);

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.release.mockResolvedValue(undefined);
  m.reserve.mockResolvedValue({ snapshot: {}, release: m.release });
  m.countBySession.mockResolvedValue(0);
  m.countTokens.mockRejectedValue(new Error("no exact counting in tests"));
  m.record.mockResolvedValue(undefined);
  m.findContextState.mockResolvedValue(state());
  m.listMessagesAfterSeq.mockResolvedValue([]);
  m.generate.mockResolvedValue({ content: "answer", usage: { tokensIn: 100, tokensOut: 20 } });
  m.appendExchange.mockImplementation(async (_s: string, _u: string, i: { query: string; answer: string }) => ({ userMessage: row(1, "user", i.query), assistantMessage: row(2, "assistant", i.answer) }));
});

describe("history", () => {
  it("sends every message of the chat (not the last 10) when it fits the budget", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(i + 1, i % 2 === 0 ? "user" : "assistant", `msg-${i + 1}`));
    m.listMessagesAfterSeq.mockResolvedValue(rows);
    await svc.sendMessage("u1", "s1", input);
    expect(m.listMessagesAfterSeq).toHaveBeenCalledWith("s1", "u1", 0, 200);
    const text = promptText();
    for (let i = 1; i <= 12; i++) expect(text).toContain(`msg-${i}`);
  });
  it("sends the summary plus only the messages after summaryUptoSeq, never the summarized ones", async () => {
    m.findContextState.mockResolvedValue(state({ summary: "EARLIER-SUMMARY", summaryUptoSeq: 4 }));
    m.listMessagesAfterSeq.mockResolvedValue([row(5, "user", "m5"), row(6, "assistant", "m6")]);
    await svc.sendMessage("u1", "s1", input);
    expect(m.listMessagesAfterSeq).toHaveBeenCalledWith("s1", "u1", 4, 200);
    const text = promptText();
    expect(text).toContain("EARLIER-SUMMARY");
    expect(text).toContain("m5");
    expect(text).toContain("m6");
    expect(text).not.toContain("m1");
    expect(text.split("EARLIER-SUMMARY").length).toBe(2);
  });
  it("rejects with CONTEXT_LIMIT_EXCEEDED before reserving quota or calling the provider", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([row(1, "user", "x".repeat(40_000))]);
    await expect(svc.sendMessage("u1", "s1", input)).rejects.toMatchObject({ code: "CONTEXT_LIMIT_EXCEEDED", statusCode: 409 });
    expect(m.reserve).not.toHaveBeenCalled();
    expect(m.generate).not.toHaveBeenCalled();
    expect(m.appendExchange).not.toHaveBeenCalled();
  });
  it("persists tokensIn + tokensOut as the context size and returns usage", async () => {
    const res = await svc.sendMessage("u1", "s1", input);
    expect(m.appendExchange.mock.calls[0][2]).toMatchObject({ contextTokens: 120, query: "what now?", answer: "answer" });
    expect(res.usage).toEqual({ used: 120, limit: 10_000 });
  });
  it("releases the quota and saves nothing when the provider fails", async () => {
    m.generate.mockRejectedValue(new Error("provider down"));
    await expect(svc.sendMessage("u1", "s1", input)).rejects.toThrow("provider down");
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.appendExchange).not.toHaveBeenCalled();
    expect(m.record).not.toHaveBeenCalled();
  });
  it("keeps the ownership check: an unknown or foreign session is a 404", async () => {
    m.findContextState.mockResolvedValue(null);
    await expect(svc.sendMessage("u2", "s1", input)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(m.findContextState).toHaveBeenCalledWith("s1", "u2");
  });
  it("keeps the 200-message cap", async () => {
    m.countBySession.mockResolvedValue(199);
    await expect(svc.sendMessage("u1", "s1", input)).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("summarize", () => {
  it("persists the summary with summaryUptoSeq = the last message read, and records usage", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([1, 2, 3, 4].map((n) => row(n, n % 2 ? "user" : "assistant", `t${n}`)));
    m.generate.mockResolvedValue({ content: "SUMMARY TEXT", usage: { tokensIn: 50, tokensOut: 10 } });
    m.commitSummary.mockResolvedValue({ summaryUptoSeq: 4, contextTokens: 4 });
    const res = await svc.summarizeSession("u1", "s1");
    expect(m.commitSummary).toHaveBeenCalledWith("s1", "u1", expect.objectContaining({ summary: "SUMMARY TEXT", uptoSeq: 4, expectedUptoSeq: 0 }));
    expect(res).toMatchObject({ hasSummary: true, summaryUptoSeq: 4, usage: { limit: 10_000 } });
    expect(m.reserve).toHaveBeenCalledWith("u1", "session");
    expect(m.record).toHaveBeenCalledWith("u1", "session", { tokensIn: 50, tokensOut: 10 });
    expect(m.release).not.toHaveBeenCalled();
  });
  it("a second summary merges the previous one with only the newer messages", async () => {
    m.findContextState.mockResolvedValue(state({ summary: "OLD SUMMARY", summaryUptoSeq: 4 }));
    m.listMessagesAfterSeq.mockResolvedValue([row(5, "user", "new5"), row(6, "assistant", "new6")]);
    m.generate.mockResolvedValue({ content: "NEW SUMMARY", usage: { tokensIn: 1, tokensOut: 1 } });
    m.commitSummary.mockResolvedValue({ summaryUptoSeq: 6, contextTokens: 3 });
    await svc.summarizeSession("u1", "s1");
    expect(m.listMessagesAfterSeq).toHaveBeenCalledWith("s1", "u1", 4, 200);
    const text = JSON.stringify(m.generate.mock.calls[0][0]);
    expect(text).toContain("OLD SUMMARY");
    expect(text).toContain("new5");
    expect(m.commitSummary.mock.calls[0][2]).toMatchObject({ uptoSeq: 6, expectedUptoSeq: 4 });
  });
  it("releases the quota and writes nothing when the provider fails", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([row(1, "user", "a"), row(2, "assistant", "b")]);
    m.generate.mockRejectedValue(new Error("down"));
    await expect(svc.summarizeSession("u1", "s1")).rejects.toThrow("down");
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.commitSummary).not.toHaveBeenCalled();
    expect(m.record).not.toHaveBeenCalled();
  });
  it("an empty summary releases the quota", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([row(1, "user", "a"), row(2, "assistant", "b")]);
    m.generate.mockResolvedValue({ content: "   ", usage: { tokensIn: 1, tokensOut: 0 } });
    await expect(svc.summarizeSession("u1", "s1")).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(m.release).toHaveBeenCalledTimes(1);
  });
  it("a failed write (stale snapshot) releases the quota and records no usage", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([row(1, "user", "a"), row(2, "assistant", "b")]);
    m.commitSummary.mockRejectedValue(AppError.conflict("summarized by another request"));
    await expect(svc.summarizeSession("u1", "s1")).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.record).not.toHaveBeenCalled();
  });
  it("two concurrent summaries cannot corrupt state: one wins, one gets 409 and its quota back", async () => {
    let upto = 0;
    m.findContextState.mockImplementation(async () => state({ summaryUptoSeq: upto }));
    m.listMessagesAfterSeq.mockImplementation(async () => (upto === 0 ? [1, 2, 3, 4].map((n) => row(n, n % 2 ? "user" : "assistant", `t${n}`)) : []));
    m.commitSummary.mockImplementation(async (_s: string, _u: string, i: { uptoSeq: number; expectedUptoSeq: number; contextTokens: number }) => {
      await new Promise((r) => setTimeout(r, 5));
      if (i.expectedUptoSeq !== upto) throw AppError.conflict("summarized by another request");
      upto = i.uptoSeq;
      return { summaryUptoSeq: upto, contextTokens: i.contextTokens };
    });
    const [a, b] = await Promise.allSettled([svc.summarizeSession("u1", "s1"), svc.summarizeSession("u1", "s1")]);
    expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect(upto).toBe(4);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.record).toHaveBeenCalledTimes(1);
  });
  it("refuses when there is nothing new, without reserving quota", async () => {
    await expect(svc.summarizeSession("u1", "s1")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.reserve).not.toHaveBeenCalled();
  });
});

describe("new chat from a summary", () => {
  it("copies the summary, starts at baseline 0, copies no messages and leaves the source alone", async () => {
    m.findContextState.mockResolvedValue(state({ summary: "SRC SUMMARY", summaryUptoSeq: 8, title: "Sorting" }));
    m.createFromSummary.mockResolvedValue({ id: "n1", title: "Continued: Sorting" });
    const res = await svc.createSession("u1", { fromSessionId: "src" });
    expect(m.createFromSummary).toHaveBeenCalledWith("u1", { title: "Continued: Sorting", summary: "SRC SUMMARY", contextTokens: expect.any(Number) });
    expect(res.context).toMatchObject({ hasSummary: true, summaryUptoSeq: 0 });
    expect(m.listMessagesAfterSeq).not.toHaveBeenCalled();
    expect(m.rename).not.toHaveBeenCalled();
    expect(m.remove).not.toHaveBeenCalled();
  });
  it("another user's source chat is a plain 404 and nothing is created", async () => {
    m.findContextState.mockResolvedValue(null);
    await expect(svc.createSession("u2", { fromSessionId: "src" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(m.findContextState).toHaveBeenCalledWith("src", "u2");
    expect(m.createFromSummary).not.toHaveBeenCalled();
  });
  it("a source without a summary is refused", async () => {
    await expect(svc.createSession("u1", { fromSessionId: "src" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(m.createFromSummary).not.toHaveBeenCalled();
  });
  it("a plain create is unchanged", async () => {
    m.create.mockResolvedValue({ id: "n2" });
    const res = await svc.createSession("u1", {});
    expect(m.create).toHaveBeenCalledWith("u1", undefined);
    expect(res.context).toMatchObject({ hasSummary: false, summaryUptoSeq: 0, contextTokens: 0 });
  });
});

describe("streaming", () => {
  const streamOk = async (_msgs: unknown, _opts: unknown, onDelta: (t: string) => void) => {
    for (const piece of ["a", "b", "c"]) onDelta(piece);
    return { content: "abc", model: "x", usage: { tokensIn: 30, tokensOut: 5 } };
  };

  it("delivers deltas in order, saves exactly one exchange and reports the final usage", async () => {
    m.stream.mockImplementation(streamOk);
    const opened = await svc.openStream("u1", "s1", input);
    const seen: string[] = [];
    const res = await opened.run((t) => seen.push(t));
    expect(seen).toEqual(["a", "b", "c"]);
    expect(m.appendExchange).toHaveBeenCalledTimes(1);
    expect(m.appendExchange.mock.calls[0][2]).toMatchObject({ answer: "abc", contextTokens: 35 });
    expect(res.usage).toEqual({ used: 35, limit: 10_000 });
    expect(m.release).not.toHaveBeenCalled();
  });
  it("running twice never saves twice", async () => {
    m.stream.mockImplementation(streamOk);
    const opened = await svc.openStream("u1", "s1", input);
    await Promise.all([opened.run(() => undefined), opened.run(() => undefined)]);
    await opened.run(() => undefined);
    expect(m.stream).toHaveBeenCalledTimes(1);
    expect(m.appendExchange).toHaveBeenCalledTimes(1);
  });
  it("a provider error rejects, gives the quota back and saves nothing", async () => {
    m.stream.mockRejectedValue(AppError.aiUnavailable("down"));
    const opened = await svc.openStream("u1", "s1", input);
    await expect(opened.run(() => undefined)).rejects.toMatchObject({ code: "AI_PROVIDER_UNAVAILABLE" });
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.appendExchange).not.toHaveBeenCalled();
    expect(m.record).not.toHaveBeenCalled();
  });
  it("a client abort releases the quota and never saves a partial exchange", async () => {
    const ctl = new AbortController();
    m.stream.mockImplementation(async (_m: unknown, _o: unknown, onDelta: (t: string) => void) => {
      onDelta("partial");
      ctl.abort();
      return { content: "partial", model: "x", usage: { tokensIn: 5, tokensOut: 1 } };
    });
    const opened = await svc.openStream("u1", "s1", input, ctl.signal);
    await expect(opened.run(() => undefined)).rejects.toBeInstanceOf(AppError);
    expect(m.release).toHaveBeenCalledTimes(1);
    expect(m.appendExchange).not.toHaveBeenCalled();
    expect(m.record).not.toHaveBeenCalled();
  });
  it("cancel() before run gives the quota back once; after a successful run it does nothing", async () => {
    const unused = await svc.openStream("u1", "s1", input);
    await unused.cancel();
    await unused.cancel();
    expect(m.release).toHaveBeenCalledTimes(1);
    m.release.mockClear();
    m.stream.mockImplementation(streamOk);
    const used = await svc.openStream("u1", "s1", input);
    await used.run(() => undefined);
    await used.cancel();
    expect(m.release).not.toHaveBeenCalled();
  });
  it("enforces the same budget as the non-streaming path, before reserving quota", async () => {
    m.listMessagesAfterSeq.mockResolvedValue([row(1, "user", "x".repeat(40_000))]);
    await expect(svc.openStream("u1", "s1", input)).rejects.toMatchObject({ code: "CONTEXT_LIMIT_EXCEEDED" });
    expect(m.reserve).not.toHaveBeenCalled();
    expect(m.stream).not.toHaveBeenCalled();
  });
  it("quota exhaustion is raised before streaming starts", async () => {
    m.reserve.mockRejectedValue(new AppError(429, "limit", "QUOTA_EXCEEDED"));
    await expect(svc.openStream("u1", "s1", input)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect(m.stream).not.toHaveBeenCalled();
  });
});

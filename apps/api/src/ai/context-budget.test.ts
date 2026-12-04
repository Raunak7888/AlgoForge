/* R8-MANAGED */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../config/env", () => ({ env: { ai: { contextTokenLimit: 200_000 } } }));
const warn = vi.hoisted(() => vi.fn());
vi.mock("../utils/logger", () => ({ logger: { warn, info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { CONTEXT_TOKEN_LIMIT, DEFAULT_CONTEXT_TOKEN_LIMIT, EXACT_COUNT_THRESHOLD, enforceContextBudget, estimateTokens, measurePrompt, resolveContextLimit } from "./context-budget";

const msg = (chars: number) => [{ role: "user" as const, content: "x".repeat(chars) }];
const LIMIT = 10_000; // threshold 7 000 tokens = 24 500 characters

describe("context budget", () => {
  beforeEach(() => warn.mockReset());

  it("estimates ceil(characters / 3.5)", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("x".repeat(7))).toBe(2);
    expect(estimateTokens("x".repeat(8))).toBe(3);
    expect(estimateTokens("x".repeat(35))).toBe(10);
  });
  it("defaults to 200 000 tokens and validates configured limits", () => {
    expect(DEFAULT_CONTEXT_TOKEN_LIMIT).toBe(200_000);
    expect(CONTEXT_TOKEN_LIMIT).toBe(200_000);
    expect(resolveContextLimit(undefined)).toBe(200_000);
    expect(resolveContextLimit(50_000)).toBe(50_000);
    for (const bad of [0, -5, 1.5, Number.NaN, 100, "200000"]) expect(() => resolveContextLimit(bad)).toThrow(/AI_CONTEXT_TOKEN_LIMIT/);
  });
  it("does not call the provider at or below 70% of the limit", async () => {
    const count = vi.fn(async () => 1);
    expect(EXACT_COUNT_THRESHOLD).toBe(0.7);
    const r = await measurePrompt(msg(24_500), { limit: LIMIT, count });
    expect(r).toEqual({ tokens: 7000, method: "estimate" });
    expect(count).not.toHaveBeenCalled();
  });
  it("counts exactly above 70% and uses the provider's number", async () => {
    const count = vi.fn(async () => 123);
    const r = await measurePrompt(msg(24_504), { limit: LIMIT, count });
    expect(count).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ tokens: 123, method: "exact" });
  });
  it("falls back to the estimate, and logs it, when exact counting fails", async () => {
    const count = vi.fn(async () => {
      throw new Error("boom");
    });
    const r = await measurePrompt(msg(30_000), { limit: LIMIT, count });
    expect(r).toEqual({ tokens: estimateTokens("x".repeat(30_000)), method: "estimate-fallback" });
    expect(warn).toHaveBeenCalled();
  });
  it("falls back when the provider returns nonsense or when no counter exists", async () => {
    expect((await measurePrompt(msg(30_000), { limit: LIMIT, count: async () => Number.NaN })).method).toBe("estimate-fallback");
    expect((await measurePrompt(msg(30_000), { limit: LIMIT, count: async () => -1 })).method).toBe("estimate-fallback");
    expect((await measurePrompt(msg(30_000), { limit: LIMIT })).method).toBe("estimate-fallback");
  });
  it("reserves output tokens: prompt + reserve over the limit is CONTEXT_LIMIT_EXCEEDED (409)", async () => {
    await expect(enforceContextBudget(msg(30_000), { limit: LIMIT, outputReserve: 2048, count: async () => 9000 })).rejects.toMatchObject({
      code: "CONTEXT_LIMIT_EXCEEDED",
      statusCode: 409,
    });
  });
  it("accepts exactly the limit and small prompts without any provider call", async () => {
    const count = vi.fn(async () => 7952);
    const edge = await enforceContextBudget(msg(25_000), { limit: LIMIT, outputReserve: 2048, count });
    expect(edge).toMatchObject({ tokens: 7952, method: "exact", limit: LIMIT });
    count.mockClear();
    await enforceContextBudget(msg(20_000), { limit: LIMIT, outputReserve: 2048, count });
    expect(count).not.toHaveBeenCalled();
  });
  it("tells the person to summarize or start a new chat", async () => {
    await expect(enforceContextBudget(msg(60_000), { limit: LIMIT, outputReserve: 10 })).rejects.toThrow(/Summarize.*new chat/i);
  });
});

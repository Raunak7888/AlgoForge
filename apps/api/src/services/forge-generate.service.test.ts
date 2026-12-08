/* R5-MANAGED: ForgeCode generation: cache, quota, retry, usage. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FORGE_PROMPT_VERSION, WORKED_FORGE_EXAMPLE } from "../prompts/forge.prompt";
import { hashNormalizedCode } from "../utils/ai-cache-keys";

const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  release: vi.fn(async () => undefined),
  reserve: vi.fn(),
  cacheGet: vi.fn(),
  cacheSet: vi.fn(async () => undefined),
  record: vi.fn(async () => undefined),
}));
vi.mock("../config/env", () => ({ env: { ai: { visualizeTimeoutMs: 1000, visualizeMaxOutputTokens: 1000 } } }));
vi.mock("./ai.service", () => ({ aiService: { generateTextWithUsage: mocks.generate } }));
vi.mock("./ai-usage.service", () => ({ aiUsageService: { record: mocks.record } }));
vi.mock("./quota.service", () => ({ quotaService: { reserve: mocks.reserve } }));
vi.mock("./lib/layered-cache", () => ({ layeredCache: { get: mocks.cacheGet, set: mocks.cacheSet } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { forgeCacheKey, forgeGenerateService } from "./forge-generate.service";

const input = { code: "function f(a) { return a; }", language: "javascript" as const };
const answer = (content: string) => ({ content, usage: { tokensIn: 2, tokensOut: 3 } });
const GOOD = JSON.stringify(WORKED_FORGE_EXAMPLE);
const withCode = (forgeCode: string) => JSON.stringify({ ...WORKED_FORGE_EXAMPLE, forgeCode });
const withInputs = (inputs: unknown) => JSON.stringify({ ...WORKED_FORGE_EXAMPLE, inputs });

describe("forgeGenerateService.generate", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.release.mockResolvedValue(undefined);
    mocks.reserve.mockResolvedValue({ snapshot: {}, release: mocks.release });
    mocks.cacheGet.mockResolvedValue(null);
    mocks.cacheSet.mockResolvedValue(undefined);
    mocks.record.mockResolvedValue(undefined);
  });

  it("a cache hit returns cached:true and never reserves quota or calls the AI", async () => {
    mocks.cacheGet.mockResolvedValue(WORKED_FORGE_EXAMPLE);
    const res = await forgeGenerateService.generate("u1", input);
    expect(res).toMatchObject({ ...WORKED_FORGE_EXAMPLE, cached: true });
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it("ignores a cached value that no longer passes the checks", async () => {
    mocks.cacheGet.mockResolvedValue({ ...WORKED_FORGE_EXAMPLE, forgeCode: 'fetch("/x");' });
    mocks.generate.mockResolvedValue(answer(GOOD));
    const res = await forgeGenerateService.generate("u1", input);
    expect(res.cached).toBe(false);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
  });
  it("generates, caches, records usage under visualize and keeps the quota", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    const res = await forgeGenerateService.generate("u1", input);
    expect(res).toEqual({ ...WORKED_FORGE_EXAMPLE, cached: false });
    expect(mocks.reserve).toHaveBeenCalledWith("u1", "visualize");
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.cacheSet).toHaveBeenCalledWith(forgeCacheKey("javascript", input.code), WORKED_FORGE_EXAMPLE);
    expect(mocks.record).toHaveBeenCalledWith("u1", "visualize", { tokensIn: 2, tokensOut: 3 });
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("asks for JSON with the visualize budget and passes the abort signal through", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    const ctl = new AbortController();
    await forgeGenerateService.generate("u1", input, ctl.signal);
    expect(mocks.generate.mock.calls[0][1]).toMatchObject({ responseFormat: "json", timeoutMs: 1000, maxOutputTokens: 1000, signal: ctl.signal });
  });

  const retryCases: [string, string][] = [
    ["invalid JSON", "this is not json"],
    ["a schema violation", JSON.stringify({ forgeCode: "x" })],
    ["a static-check failure (fetch)", withCode('fetch("/api/auth/me");')],
    ["invalid input values", withInputs({ arr: [500, 1] })],
  ];
  it.each(retryCases)("retries exactly once after %s, sends the problems, and sums the usage", async (_name, bad) => {
    mocks.generate.mockResolvedValueOnce(answer(bad)).mockResolvedValueOnce(answer(GOOD));
    const res = await forgeGenerateService.generate("u1", input);
    expect(res.cached).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    const second = mocks.generate.mock.calls[1][0] as { role: string; content: string }[];
    expect(second.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(second[3].content).toContain("problems");
    expect(mocks.record).toHaveBeenCalledWith("u1", "visualize", { tokensIn: 4, tokensOut: 6 });
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("fails with AI_INVALID_OUTPUT after two bad answers and releases the quota", async () => {
    mocks.generate.mockResolvedValue(answer(withCode('fetch("x");')));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.record).not.toHaveBeenCalled();
    expect(mocks.cacheSet).not.toHaveBeenCalled();
  });
  it("releases the quota when the provider fails, and does not retry", async () => {
    mocks.generate.mockRejectedValue(Object.assign(new Error("down"), { code: "AI_PROVIDER_UNAVAILABLE" }));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toThrow("down");
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it("a failure of the second attempt also releases", async () => {
    mocks.generate.mockResolvedValueOnce(answer("nope")).mockRejectedValueOnce(new Error("timeout"));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toThrow("timeout");
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
  it("a failed quota reservation calls nothing else", async () => {
    mocks.reserve.mockRejectedValue(new Error("quota"));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toThrow("quota");
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("a usage-recording or cache failure never fails or releases a successful generation", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    mocks.record.mockRejectedValue(new Error("db"));
    mocks.cacheSet.mockRejectedValue(new Error("redis"));
    await expect(forgeGenerateService.generate("u1", input)).resolves.toMatchObject({ cached: false });
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it("the cache key holds the prompt version, the language and the normalized code hash", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    await forgeGenerateService.generate("u1", { code: "let a = 1;  \r\nlet b = 2;", language: "python" });
    const expected = `ai:forge:${FORGE_PROMPT_VERSION}:python:${hashNormalizedCode("let a = 1;\nlet b = 2;").slice(0, 32)}`;
    expect(mocks.cacheGet).toHaveBeenCalledWith(expected);
    expect(forgeCacheKey("python", "let a = 1;\nlet b = 2;")).toBe(expected);
    expect(forgeCacheKey("javascript", "let a = 1;\nlet b = 2;")).not.toBe(expected);
  });
});

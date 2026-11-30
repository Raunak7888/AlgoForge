/* R6-MANAGED: the explicit repair path of ForgeCode generation: no cache read or write, normal quota, release on failure. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WORKED_FORGE_EXAMPLE } from "../prompts/forge.prompt";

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

import { forgeGenerateService } from "./forge-generate.service";

const input = { code: "function f(a) { return a; }", language: "javascript" as const, previous: { forgeCode: 'viz.array("A", inputs.nope);', error: "TypeError: boom" } };
const answer = (content: string) => ({ content, usage: { tokensIn: 2, tokensOut: 3 } });
const GOOD = JSON.stringify(WORKED_FORGE_EXAMPLE);

describe("forgeGenerateService.generate with previous (repair)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.release.mockResolvedValue(undefined);
    mocks.reserve.mockResolvedValue({ snapshot: {}, release: mocks.release });
    mocks.cacheSet.mockResolvedValue(undefined);
    mocks.record.mockResolvedValue(undefined);
  });

  it("never reads or writes the cache, uses the visualize quota and records usage", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    const res = await forgeGenerateService.generate("u1", input);
    expect(res).toEqual({ ...WORKED_FORGE_EXAMPLE, cached: false });
    expect(mocks.cacheGet).not.toHaveBeenCalled();
    expect(mocks.cacheSet).not.toHaveBeenCalled();
    expect(mocks.reserve).toHaveBeenCalledWith("u1", "visualize");
    expect(mocks.record).toHaveBeenCalledWith("u1", "visualize", { tokensIn: 2, tokensOut: 3 });
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("puts the failed code and the error in the prompt", async () => {
    mocks.generate.mockResolvedValue(answer(GOOD));
    await forgeGenerateService.generate("u1", input);
    const messages = mocks.generate.mock.calls[0][0] as { role: string; content: string }[];
    expect(messages[1].content).toContain(input.previous.forgeCode);
    expect(messages[1].content).toContain(input.previous.error);
    expect(messages[1].content).toMatch(/<<<BEGIN_PREVIOUS_FORGECODE_[0-9a-f]{32}>>>/);
  });
  it("releases the quota and does not retry forever when the answers stay invalid", async () => {
    mocks.generate.mockResolvedValue(answer("not json"));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it("releases the quota when the provider fails", async () => {
    mocks.generate.mockRejectedValue(new Error("down"));
    await expect(forgeGenerateService.generate("u1", input)).rejects.toThrow("down");
    expect(mocks.release).toHaveBeenCalledTimes(1);
  });
});

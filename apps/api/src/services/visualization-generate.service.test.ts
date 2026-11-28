/* R3-MANAGED: generate returns the rejected operation count as warnings. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN_SCRIPT, DIRTY_SCRIPT } from "../test-fixtures/scripts";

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

import { visualizationGenerateService } from "./visualization-generate.service";

const input = { code: "const a = 1;", language: "javascript" as const };
const answer = (content: string) => ({ content, usage: { tokensIn: 1, tokensOut: 1 } });

describe("visualizationGenerateService.generate: warnings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.reserve.mockResolvedValue({ snapshot: {}, release: mocks.release });
    mocks.cacheGet.mockResolvedValue(null);
  });
  it("reports 0 warnings for a clean script", async () => {
    mocks.generate.mockResolvedValue(answer(CLEAN_SCRIPT));
    const res = await visualizationGenerateService.generate("u1", input);
    expect(res.warnings).toBe(0);
    expect(res.cached).toBe(false);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
  it("retries once, then returns the usable script with its rejected operation count", async () => {
    mocks.generate.mockResolvedValue(answer(DIRTY_SCRIPT));
    const res = await visualizationGenerateService.generate("u1", input);
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(res.warnings).toBe(1);
    expect(mocks.release).not.toHaveBeenCalled();
  });
  it("counts the rejected operations of a cached script too", async () => {
    mocks.cacheGet.mockResolvedValue({ script: DIRTY_SCRIPT });
    const res = await visualizationGenerateService.generate("u1", input);
    expect(res.cached).toBe(true);
    expect(res.warnings).toBe(1);
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.reserve).not.toHaveBeenCalled();
  });
});

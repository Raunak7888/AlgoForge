/* R8-MANAGED: the analysis part of the assistant context. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ findOneByUser: vi.fn(), findBySlug: vi.fn() }));
vi.mock("../repositories/analysis.repository", () => ({ analysisRepository: { findOneByUser: m.findOneByUser } }));
vi.mock("../repositories/algorithm.repository", () => ({ algorithmRepository: { findBySlug: m.findBySlug } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { buildAssistantContext, OPTIMIZED_CODE_CHARS } from "./context-builder";

const RESULT = {
  summary: "Scans once.",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "scan", steps: ["visit"] },
  bottlenecks: [{ issue: "Nested loop", impact: "slow", location: "line 3" }, { issue: "No early exit", impact: "wasted work" }],
  antiPatterns: ["magic numbers"],
  improvements: [{ suggestion: "Use a Set", expectedImpact: "O(n)" }],
  optimizedCode: "function f() {}",
  edgeCases: ["empty input"],
  readabilityScore: 80,
  tags: ["array"],
};

describe("buildAssistantContext: analysis", () => {
  beforeEach(() => {
    m.findOneByUser.mockReset();
    m.findBySlug.mockReset();
  });

  it("includes a valid analysis owned by the user, scoped by user id, with only the needed fields", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { schemaVersion: 1, data: RESULT } });
    const ctx = await buildAssistantContext({ code: "let a;", analysisId: "a1" }, "u1");
    expect(m.findOneByUser).toHaveBeenCalledWith("u1", "a1");
    expect(ctx.analysis).toMatchObject({ summary: "Scans once.", edgeCases: ["empty input"], optimizedCode: "function f() {}", optimizedCodeTruncated: false });
    expect(ctx.analysis?.bottlenecks).toEqual([{ issue: "Nested loop", impact: "slow", location: "line 3" }, { issue: "No early exit", impact: "wasted work", location: null }]);
    expect(Object.keys(ctx.analysis!).sort()).toEqual(["bottlenecks", "complexity", "edgeCases", "improvements", "optimizedCode", "optimizedCodeTruncated", "summary"]);
    expect(ctx.code).toBe("let a;");
  });
  it("reads a legacy (unwrapped) stored result too", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: RESULT });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis?.summary).toBe("Scans once.");
  });
  it("ignores another user's analysis: the lookup is by the requesting user, and nothing is exposed", async () => {
    m.findOneByUser.mockResolvedValue(null);
    const ctx = await buildAssistantContext({ code: "x", analysisId: "owned-by-u1" }, "u2");
    expect(m.findOneByUser).toHaveBeenCalledWith("u2", "owned-by-u1");
    expect(ctx.analysis).toBeNull();
    expect(ctx.code).toBe("x");
  });
  it("handles a missing id, an unreadable stored result and a failing lookup without breaking the request", async () => {
    expect((await buildAssistantContext({ code: "x" }, "u1")).analysis).toBeNull();
    expect(m.findOneByUser).not.toHaveBeenCalled();
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { bogus: true } });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis).toBeNull();
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { schemaVersion: 99, data: RESULT } });
    expect((await buildAssistantContext({ analysisId: "a1" }, "u1")).analysis).toBeNull();
    m.findOneByUser.mockRejectedValue(new Error("db down"));
    await expect(buildAssistantContext({ code: "x", analysisId: "a1" }, "u1")).resolves.toMatchObject({ analysis: null, code: "x" });
  });
  it("truncates optimized code to 4 000 characters and says so", async () => {
    m.findOneByUser.mockResolvedValue({ id: "a1", result: { ...RESULT, optimizedCode: "y".repeat(5000) } });
    const ctx = await buildAssistantContext({ analysisId: "a1" }, "u1");
    expect(OPTIMIZED_CODE_CHARS).toBe(4000);
    expect(ctx.analysis?.optimizedCode).toHaveLength(4000);
    expect(ctx.analysis?.optimizedCodeTruncated).toBe(true);
  });
});

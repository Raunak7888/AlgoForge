/* R7-MANAGED: the analyzed code survives startRun, finishRun and openAnalysis; the visualize request waits and expires. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult } from "@algoforge/contracts";
import { useWorkspace, VISUALIZE_REQUEST_TTL_MS } from "./store";

const RESULT: AnalysisResult = {
  summary: "s",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "a", steps: ["one"] },
  bottlenecks: [],
  antiPatterns: [],
  improvements: [],
  optimizedCode: "OPTIMIZED",
  edgeCases: [],
};
const done = { id: "a1", language: "javascript" as const, result: RESULT, title: null };
const ws = () => useWorkspace.getState();

describe("run.code", () => {
  beforeEach(() => ws().reset());

  it("startRun stores the exact code that is analyzed", () => {
    ws().setCode("a\n  b  ");
    ws().startRun();
    expect(ws().run).toMatchObject({ status: "running", language: "javascript", code: "a\n  b  " });
  });
  it("startRun can take its own source and leaves the editor alone", () => {
    const before = ws().codes.javascript;
    ws().startRun({ code: "x = 1", language: "python" });
    expect(ws().run).toMatchObject({ language: "python", code: "x = 1" });
    expect(ws().codes.javascript).toBe(before);
  });
  it("finishRun keeps the analyzed code, never the optimized code", () => {
    ws().setCode("orig");
    ws().startRun();
    ws().finishRun(done);
    expect(ws().run.code).toBe("orig");
    expect(ws().run.result?.optimizedCode).toBe("OPTIMIZED");
    expect(ws().codes.javascript).toBe("orig");
  });
  it("openAnalysis restores the original analyzed code into the run and the editor", () => {
    ws().openAnalysis({ id: "a1", code: "orig", language: "python", result: RESULT, title: null });
    expect(ws().run.code).toBe("orig");
    expect(ws().codes.python).toBe("orig");
    expect(ws().language).toBe("python");
  });
  it("a record without code is handled: run.code is null", () => {
    ws().openAnalysis({ id: "a1", code: "", language: "javascript", result: null, title: null });
    expect(ws().run.code).toBeNull();
    expect(ws().run.unreadable).toBe(true);
  });
  it("failRun keeps the code so a retry can use it; resetRun clears it", () => {
    ws().startRun({ code: "x = 1", language: "python" });
    ws().failRun({ message: "boom", code: null, retryAt: null });
    expect(ws().run).toMatchObject({ status: "error", code: "x = 1", language: "python" });
    ws().resetRun();
    expect(ws().run.code).toBeNull();
  });
});

describe("visualize request", () => {
  beforeEach(() => ws().reset());
  afterEach(() => vi.restoreAllMocks());

  it("accepts one request, ignores repeats while it waits, hands it over once", () => {
    expect(ws().requestVisualize({ code: "a", language: "javascript" })).toBe(true);
    expect(ws().requestVisualize({ code: "b", language: "python" })).toBe(false);
    expect(ws().takeVisualizeRequest()).toMatchObject({ code: "a", language: "javascript" });
    expect(ws().takeVisualizeRequest()).toBeNull();
  });
  it("a request expires, and a new one is accepted afterwards", () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    ws().requestVisualize({ code: "a", language: "javascript" });
    clock.mockReturnValue(now + VISUALIZE_REQUEST_TTL_MS + 1);
    expect(ws().takeVisualizeRequest()).toBeNull();
    expect(ws().requestVisualize({ code: "b", language: "javascript" })).toBe(true);
  });
});

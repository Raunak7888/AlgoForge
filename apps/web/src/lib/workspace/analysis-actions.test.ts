/* R7-MANAGED: apply, visualize and link rules. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult } from "@algoforge/contracts";
import { NAV_EVENT } from "@/lib/navEvents";
import { analysisIdFor, applyOptimizedCode, visualizeAnalyzedCode } from "./analysis-actions";
import { useWorkspace } from "./store";

const RESULT: AnalysisResult = {
  summary: "s",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "a", steps: ["one"] },
  bottlenecks: [],
  antiPatterns: [],
  improvements: [],
  optimizedCode: "OPT",
  edgeCases: [],
};

function completedRun(code: string, language: "javascript" | "python" = "javascript") {
  useWorkspace.getState().startRun({ code, language });
  useWorkspace.getState().finishRun({ id: "a1", language, result: RESULT, title: null });
}

describe("applyOptimizedCode", () => {
  beforeEach(() => useWorkspace.getState().reset());

  it("replaces the editor code without asking when the editor still holds the analyzed code", () => {
    useWorkspace.getState().setCode("orig");
    completedRun("orig");
    const confirm = vi.fn(() => true);
    expect(applyOptimizedCode("OPT", confirm)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(useWorkspace.getState().codes.javascript).toBe("OPT");
  });
  it("never changes the analyzed source", () => {
    useWorkspace.getState().setCode("orig");
    completedRun("orig");
    applyOptimizedCode("OPT", () => true);
    expect(useWorkspace.getState().run.code).toBe("orig");
  });
  it("asks before replacing edited code, and a cancel changes nothing", () => {
    useWorkspace.getState().setCode("orig");
    completedRun("orig");
    useWorkspace.getState().setCode("my edit");
    const confirm = vi.fn(() => false);
    expect(applyOptimizedCode("OPT", confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(useWorkspace.getState().codes.javascript).toBe("my edit");
  });
  it("replaces edited code after a yes", () => {
    useWorkspace.getState().setCode("orig");
    completedRun("orig");
    useWorkspace.getState().setCode("my edit");
    expect(applyOptimizedCode("OPT", () => true)).toBe(true);
    expect(useWorkspace.getState().codes.javascript).toBe("OPT");
  });
  it("sets the language of the analysis", () => {
    completedRun("def f(): pass", "python");
    useWorkspace.setState({ language: "javascript" });
    expect(applyOptimizedCode("def g(): pass", () => true)).toBe(true);
    const ws = useWorkspace.getState();
    expect(ws.language).toBe("python");
    expect(ws.codes.python).toBe("def g(): pass");
  });
  it("does nothing without a finished analysis", () => {
    expect(applyOptimizedCode("OPT", () => true)).toBe(false);
  });
  it("a record without stored code asks when the editor holds code", () => {
    useWorkspace.getState().openAnalysis({ id: "a1", code: "", language: "javascript", result: RESULT, title: null });
    const confirm = vi.fn(() => false);
    expect(applyOptimizedCode("OPT", confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });
});

describe("visualizeAnalyzedCode", () => {
  beforeEach(() => {
    useWorkspace.getState().reset();
    window.history.pushState(null, "", "/dashboard/abc");
  });

  it("saves the analyzed code and language, then uses the NAV_EVENT pattern", () => {
    useWorkspace.getState().setCode("some other editor text");
    completedRun("analyzed code", "python");
    const seen = vi.fn();
    window.addEventListener(NAV_EVENT, seen);
    expect(visualizeAnalyzedCode()).toBe(true);
    window.removeEventListener(NAV_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe("/dashboard/abc");
    expect(window.location.search).toBe("?tab=visualizer");
    const request = useWorkspace.getState().visualizeRequest;
    expect(request).toMatchObject({ code: "analyzed code", language: "python" });
  });
  it("repeated clicks make one request", () => {
    completedRun("analyzed code");
    const seen = vi.fn();
    window.addEventListener(NAV_EVENT, seen);
    expect(visualizeAnalyzedCode()).toBe(true);
    expect(visualizeAnalyzedCode()).toBe(false);
    window.removeEventListener(NAV_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(1);
  });
  it("does nothing when the analysis has no stored code", () => {
    useWorkspace.getState().openAnalysis({ id: "a1", code: "", language: "javascript", result: RESULT, title: null });
    expect(visualizeAnalyzedCode()).toBe(false);
    expect(useWorkspace.getState().visualizeRequest).toBeNull();
  });
  it("keeps the analysis result on screen state", () => {
    completedRun("analyzed code");
    visualizeAnalyzedCode();
    expect(useWorkspace.getState().run.status).toBe("completed");
    expect(useWorkspace.getState().run.result).not.toBeNull();
  });
});

describe("analysisIdFor", () => {
  beforeEach(() => useWorkspace.getState().reset());

  it("links only when the code and language are exactly the analyzed ones", () => {
    completedRun("same", "javascript");
    expect(analysisIdFor({ code: "same", language: "javascript" })).toBe("a1");
    expect(analysisIdFor({ code: "same ", language: "javascript" })).toBeNull();
    expect(analysisIdFor({ code: "same", language: "python" })).toBeNull();
    expect(analysisIdFor(null)).toBeNull();
  });
  it("never links without a finished analysis or without stored code", () => {
    expect(analysisIdFor({ code: "x", language: "javascript" })).toBeNull();
    useWorkspace.getState().openAnalysis({ id: "a2", code: "", language: "javascript", result: RESULT, title: null });
    expect(analysisIdFor({ code: "", language: "javascript" })).toBeNull();
  });
});

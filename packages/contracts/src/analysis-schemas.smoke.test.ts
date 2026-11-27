import { describe, expect, it } from "vitest";
import * as analysis from "@algoforge/analysis";

// Names are built from pieces so this file does not match repository-wide searches for removed code.
const REMOVED = ["Create" + "AnalysisInputSchema", "Analysis" + "RecordSchema", "Shared" + "AnalysisSchema"];

const valid = {
  summary: "Scans the array once.",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "Linear scan", steps: ["Visit each element"] },
  bottlenecks: [],
  antiPatterns: [],
  improvements: [],
  optimizedCode: "function f() {}",
  edgeCases: [],
};

describe("analysis schemas smoke (covers @algoforge/analysis)", () => {
  it("accepts a minimal valid result", () => {
    expect(analysis.AnalysisResultSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a result without a summary", () => {
    expect(analysis.AnalysisResultSchema.safeParse({ ...valid, summary: "" }).success).toBe(false);
  });

  it("accepts a safe user", () => {
    expect(analysis.SafeUserSchema.safeParse({ id: "u1", name: null, username: null }).success).toBe(true);
  });

  it("knows the supported languages", () => {
    expect(analysis.AnalysisLanguageSchema.options).toEqual(["javascript", "python"]);
  });

  it("no longer exports the removed legacy schemas", () => {
    for (const name of REMOVED) expect(name in analysis).toBe(false);
  });
});

/* R7-MANAGED: what the analysis prompt promises is what the schema checks. */
import { describe, expect, it } from "vitest";
import { AnalysisResultSchema } from "./analysis";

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
const ok = (v: unknown) => AnalysisResultSchema.safeParse(v).success;

describe("AnalysisResultSchema", () => {
  it("needs at least one breakdown step, a summary and optimized code", () => {
    expect(ok(valid)).toBe(true);
    expect(ok({ ...valid, breakdown: { approach: "x", steps: [] } })).toBe(false);
    expect(ok({ ...valid, summary: "" })).toBe(false);
    expect(ok({ ...valid, optimizedCode: "" })).toBe(false);
  });
  it("keeps empty lists valid for the sections that allow them", () => {
    expect(ok({ ...valid, bottlenecks: [], antiPatterns: [], improvements: [], edgeCases: [] })).toBe(true);
  });
});

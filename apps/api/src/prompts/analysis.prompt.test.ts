/* R7-MANAGED: analysis-v4. The prompt and the schema agree: steps need one item, empty lists stay valid. */
import { describe, expect, it } from "vitest";
import { parseAnalysisOutput } from "../services/lib/ai-output";
import { analysisCacheKey } from "../utils/ai-cache-keys";
import { ANALYSIS_PROMPT_VERSION, buildAnalysisMessages } from "./analysis.prompt";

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
const parse = (value: unknown) => parseAnalysisOutput(JSON.stringify(value));
const system = () => buildAnalysisMessages({ code: "let a = 1;", language: "javascript" }, "abc123")[0].content;

describe("analysis prompt v4", () => {
  it("is analysis-v4, and the cache key follows the version", () => {
    expect(ANALYSIS_PROMPT_VERSION).toBe("analysis-v4");
    expect(analysisCacheKey("javascript", "a".repeat(40), ANALYSIS_PROMPT_VERSION)).toContain("analysis-v4");
  });
  it("tells the model that steps need at least one item and that two strings cannot be empty", () => {
    const text = system();
    expect(text).toMatch(/breakdown\.steps must contain at least one/);
    expect(text).toMatch(/summary and optimizedCode must be non-empty/);
    expect(text).not.toContain("Use [] if empty");
  });
  it("allows [] only for the sections whose schema allows it", () => {
    expect(system()).toMatch(/bottlenecks, antiPatterns, improvements and edgeCases/);
  });
});

describe("the analysis contract the prompt describes", () => {
  it("accepts empty lists where they are allowed", () => {
    expect(() => parse(valid)).not.toThrow();
  });
  it("rejects empty breakdown.steps, an empty summary and empty optimizedCode", () => {
    expect(() => parse({ ...valid, breakdown: { approach: "x", steps: [] } })).toThrow();
    expect(() => parse({ ...valid, summary: "" })).toThrow();
    expect(() => parse({ ...valid, optimizedCode: "" })).toThrow();
  });
});

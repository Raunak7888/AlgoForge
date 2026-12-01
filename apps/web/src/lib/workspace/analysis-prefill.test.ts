/* R7-MANAGED */
import { describe, expect, it } from "vitest";
import { LIMITS } from "@algoforge/contracts";
import { bottleneckPrefill, edgeCasePrefill, improvementPrefill } from "./analysis-prefill";

describe("analysis prefill text", () => {
  it("names the kind of finding and quotes it", () => {
    expect(bottleneckPrefill({ issue: "Nested loops" })).toBe("Explain this bottleneck: Nested loops");
    expect(bottleneckPrefill({ issue: "Nested loops", location: "line 3" })).toBe("Explain this bottleneck: Nested loops (line 3)");
    expect(improvementPrefill("Use a Set")).toBe("Show me how to apply this improvement: Use a Set");
    expect(edgeCasePrefill("Empty array")).toBe("How should my code handle this edge case: Empty array");
  });
  it("puts a long or multi-line finding on one line within the message limit", () => {
    const text = bottleneckPrefill({ issue: "a\n\n  b " + "x".repeat(5000) });
    expect(text).not.toContain("\n");
    expect(text.length).toBeLessThanOrEqual(LIMITS.message.maxChars);
  });
});

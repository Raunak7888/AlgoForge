/* R3-MANAGED: rejected-operation counts in the visualization responses. */
import { describe, expect, it } from "vitest";
import { GenerateVisualizationResponseSchema, ValidateScriptResponseSchema } from "./visualizations";

const generated = { script: "[]", stepCount: 1, structures: [], cached: false };

describe("visualization responses (R3)", () => {
  it("GenerateVisualizationResponse carries the rejected operation count", () => {
    expect(GenerateVisualizationResponseSchema.parse({ ...generated, warnings: 2 }).warnings).toBe(2);
  });
  it("an older response without warnings still parses, as 0", () => {
    expect(GenerateVisualizationResponseSchema.parse(generated).warnings).toBe(0);
  });
  it("rejects a negative or fractional count", () => {
    expect(GenerateVisualizationResponseSchema.safeParse({ ...generated, warnings: -1 }).success).toBe(false);
    expect(GenerateVisualizationResponseSchema.safeParse({ ...generated, warnings: 1.5 }).success).toBe(false);
  });
  it("ValidateScriptResponse takes an optional rejectedOps", () => {
    const base = { ok: true, stepCount: 1, structures: [], diagnostics: [] };
    expect(ValidateScriptResponseSchema.parse(base).rejectedOps).toBeUndefined();
    expect(ValidateScriptResponseSchema.parse({ ...base, rejectedOps: 3 }).rejectedOps).toBe(3);
  });
});

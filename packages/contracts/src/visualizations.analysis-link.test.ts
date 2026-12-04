/* R7-MANAGED: analysisId in the visualization contracts. */
import { describe, expect, it } from "vitest";
import { CreateVisualizationRequestSchema, UpdateVisualizationRequestSchema, VisualizationSchema, VisualizationSummarySchema } from "./visualizations";

const base = { title: "t", script: "[]" };

describe("analysisId", () => {
  it("create takes it together with code", () => {
    expect(CreateVisualizationRequestSchema.safeParse({ ...base, code: "let a = 1;", analysisId: "cm1abc" }).success).toBe(true);
  });
  it("create refuses it without code", () => {
    expect(CreateVisualizationRequestSchema.safeParse({ ...base, analysisId: "cm1abc" }).success).toBe(false);
  });
  it("create refuses a malformed id", () => {
    expect(CreateVisualizationRequestSchema.safeParse({ ...base, code: "x", analysisId: "bad id!" }).success).toBe(false);
  });
  it("update takes an id or null", () => {
    expect(UpdateVisualizationRequestSchema.safeParse({ analysisId: "cm1abc" }).success).toBe(true);
    expect(UpdateVisualizationRequestSchema.safeParse({ analysisId: null }).success).toBe(true);
  });
  it("the owner view has it (optional); list summaries do not", () => {
    expect(VisualizationSchema.shape).toHaveProperty("analysisId");
    expect(VisualizationSummarySchema.shape).not.toHaveProperty("analysisId");
  });
});

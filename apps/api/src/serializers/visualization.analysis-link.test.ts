/* R7-MANAGED: analysisId reaches the owner's view and never a list summary. */
import { describe, expect, it } from "vitest";
import { VisualizationSchema, VisualizationSummarySchema } from "@algoforge/contracts";
import { serializeVisualization, serializeVisualizationSummary } from "./visualization";

const row = {
  id: "v1", title: "t", description: null, language: "javascript", structures: [], stepCount: 1, schemaVersion: 1, forkedFromId: null,
  createdAt: new Date("2026-11-30T00:00:00Z"), updatedAt: new Date("2026-11-30T00:00:00Z"), script: "[]", code: "a",
};

describe("serializeVisualization and analysisId", () => {
  it("returns the id, or null for a row without a link", () => {
    expect(serializeVisualization({ ...row, analysisId: "a1" }).analysisId).toBe("a1");
    expect(serializeVisualization(row).analysisId).toBeNull();
    expect(VisualizationSchema.safeParse(serializeVisualization({ ...row, analysisId: "a1" })).success).toBe(true);
  });
  it("summaries never carry it", () => {
    const summary = serializeVisualizationSummary({ ...row, analysisId: "a1" } as never);
    expect(summary).not.toHaveProperty("analysisId");
    expect(VisualizationSummarySchema.safeParse(summary).success).toBe(true);
  });
});

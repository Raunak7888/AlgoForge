/* R5-MANAGED: visualization serialization with and without ForgeCode. */
import { describe, expect, it } from "vitest";
import { VisualizationSchema, VisualizationSummarySchema } from "@algoforge/contracts";
import { WORKED_FORGE_EXAMPLE as W } from "../prompts/forge.prompt";
import { serializeVisualization, serializeVisualizationSummary } from "./visualization";

const row = {
  id: "v1", title: "t", description: null, language: "javascript", structures: [], stepCount: 1, schemaVersion: 1, forkedFromId: null,
  createdAt: new Date("2026-11-29T00:00:00Z"), updatedAt: new Date("2026-11-29T00:00:00Z"), script: "[]", code: "a",
};

describe("serializeVisualization", () => {
  it("an existing row without forge columns still serializes, with null forge fields", () => {
    const v = serializeVisualization(row);
    expect(v).toMatchObject({ forgeCode: null, inputSpec: null, inputs: null, script: "[]" });
    expect(VisualizationSchema.safeParse(v).success).toBe(true);
  });
  it("returns valid forge data", () => {
    const v = serializeVisualization({ ...row, forgeCode: W.forgeCode, inputSpec: W.inputSpec, inputs: W.inputs });
    expect(v).toMatchObject({ forgeCode: W.forgeCode, inputs: W.inputs });
    expect(VisualizationSchema.safeParse(v).success).toBe(true);
  });
  it("unreadable or inconsistent stored forge data degrades to none instead of failing", () => {
    for (const bad of [{ inputSpec: "junk", inputs: W.inputs }, { inputSpec: W.inputSpec, inputs: { arr: [999, 1] } }, { inputSpec: W.inputSpec, inputs: null }]) {
      const v = serializeVisualization({ ...row, forgeCode: W.forgeCode, ...bad });
      expect(v).toMatchObject({ forgeCode: null, inputSpec: null, inputs: null });
    }
  });
  it("summaries never carry the forge fields", () => {
    const s = serializeVisualizationSummary({ ...row, forgeCode: "c" } as never);
    expect(Object.keys(s)).not.toEqual(expect.arrayContaining(["forgeCode"]));
    expect(VisualizationSummarySchema.safeParse(s).success).toBe(true);
  });
});

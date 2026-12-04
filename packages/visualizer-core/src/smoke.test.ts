import { describe, expect, it } from "vitest";
import { analyzeScript, compileScript, MAX_SCRIPT_CHARS, SCRIPT_SCHEMA_VERSION } from "./index";
import { CATALOG_SCRIPTS } from "./catalog-scripts/index";

const SCRIPT = JSON.stringify([
  { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
  { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);

describe("visualizer-core smoke", () => {
  it("compiles a minimal array script", () => {
    const compiled = compileScript(SCRIPT);
    expect(compiled.ok).toBe(true);
    expect(compiled.frames.length).toBeGreaterThan(0);
  });

  it("analyzes the same script without errors", () => {
    const analysis = analyzeScript(SCRIPT);
    expect(analysis.ok).toBe(true);
    expect(analysis.structures.map((s) => s.id)).toEqual(["A"]);
  });

  it("reports an error for text that is not JSON", () => {
    expect(analyzeScript("this is not json").ok).toBe(false);
  });

  it("keeps the catalog bubble-sort script valid", () => {
    expect(analyzeScript(CATALOG_SCRIPTS["bubble-sort"]).ok).toBe(true);
  });

  it("exposes sane limits", () => {
    expect(MAX_SCRIPT_CHARS).toBeGreaterThan(0);
    expect(SCRIPT_SCHEMA_VERSION).toBeGreaterThanOrEqual(1);
  });
});

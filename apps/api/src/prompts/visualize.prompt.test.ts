/* R3-MANAGED: visualize prompt v2. */
import { describe, expect, it } from "vitest";
import { analyzeScript, operationReference } from "@algoforge/visualizer-core";
import { VISUALIZE_PROMPT_VERSION, WORKED_EXAMPLES, buildVisualizeMessages } from "./visualize.prompt";

const system = () => buildVisualizeMessages({ code: "x", language: "javascript", nonce: "abc123" })[0].content;

describe("visualize prompt", () => {
  it("is version visualize-v2", () => {
    expect(VISUALIZE_PROMPT_VERSION).toBe("visualize-v2");
  });
  it("only shows worked examples that compile with no error and no rejected operation", () => {
    for (const [name, script] of Object.entries(WORKED_EXAMPLES)) {
      const a = analyzeScript(JSON.stringify(script));
      expect(a.diagnostics.filter((d) => d.severity !== "info").map((d) => `${name}: ${d.message}`)).toEqual([]);
      expect(a.ok).toBe(true);
      expect(a.rejectedOps).toBe(0);
    }
  });
  it("covers a bubble-sort pass and a graph BFS that initializes the graph", () => {
    expect(WORKED_EXAMPLES.bubbleSortPass.some((e) => "op" in e && e.op === "swap")).toBe(true);
    expect(WORKED_EXAMPLES.graphBfs.some((e) => "op" in e && e.op === "initialize" && e.ds === "graph")).toBe(true);
  });
  it("contains the shared operation reference, the examples and the new rules", () => {
    const text = system();
    expect(text).toContain(operationReference());
    expect(text).toContain(JSON.stringify(WORKED_EXAMPLES.graphBfs[0]));
    expect(text).toContain("Initialization, arguments and steps:");
    expect(text).toContain("Works as written");
  });
  it("is deterministic for a fixed nonce", () => {
    const a = buildVisualizeMessages({ code: "x", language: "python", nonce: "n1" });
    expect(buildVisualizeMessages({ code: "x", language: "python", nonce: "n1" })).toEqual(a);
  });
});

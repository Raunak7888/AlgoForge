/* R3-MANAGED: analyzeScript.rejectedOps. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "./analyze";

const init = { step: 1, id: "G", ds: "graph", op: "initialize", data: { vertices: ["A", "B"], edges: [[0, 1]] } };
const bad = (step: number, to: string) => ({ step, id: "G", op: "addEdge", sourceId: "v1", targetId: to });

describe("analyzeScript.rejectedOps", () => {
  it("is 0 for a clean script", () => {
    const a = analyzeScript(JSON.stringify([init, { step: 2, id: "G", op: "readVertex", vertexId: "v1" }]));
    expect(a.ok).toBe(true);
    expect(a.rejectedOps).toBe(0);
  });
  it("counts rejected operations over all frames and keeps ok true (they are warnings)", () => {
    const a = analyzeScript(JSON.stringify([init, bad(2, "v9"), bad(3, "v8")]));
    expect(a.rejectedOps).toBe(2);
    expect(a.ok).toBe(true);
    expect(a.diagnostics.filter((d) => d.severity === "warning")).toHaveLength(2);
  });
  it("is 0 when the script does not even parse", () => {
    const a = analyzeScript("not json");
    expect(a.ok).toBe(false);
    expect(a.rejectedOps).toBe(0);
  });
});

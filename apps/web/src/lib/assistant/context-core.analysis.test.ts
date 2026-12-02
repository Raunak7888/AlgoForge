/* R8-MANAGED: analysisId in the assistant context. */
import { describe, expect, it } from "vitest";
import { assembleContext, type ContextSources } from "./context-core";

const base: ContextSources = { language: "javascript", code: "let a;", script: null, step: null, algorithmSlug: null };

describe("assembleContext: analysisId", () => {
  it("includes a well-formed id", () => {
    expect(assembleContext({ ...base, analysisId: "cm1_abc-9" }).analysisId).toBe("cm1_abc-9");
  });
  it("omits the field when there is no id, and never sends an arbitrary one", () => {
    expect(assembleContext(base)).not.toHaveProperty("analysisId");
    expect(assembleContext({ ...base, analysisId: null })).not.toHaveProperty("analysisId");
    for (const bad of ["bad id!", "../x", "a".repeat(65), "", "x;DROP"]) expect(assembleContext({ ...base, analysisId: bad })).not.toHaveProperty("analysisId");
  });
  it("keeps the existing context", () => {
    expect(assembleContext({ ...base, analysisId: "a1" })).toMatchObject({ language: "javascript", code: "let a;" });
  });
});

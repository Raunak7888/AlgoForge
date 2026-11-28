/* R3-MANAGED: the strict publishing gate. */
import { describe, expect, it } from "vitest";
import { CLEAN_SCRIPT, DIRTY_SCRIPT, dirtyScript } from "../test-fixtures/scripts";
import { assertCleanScript, assertValidScript } from "./script.service";

function thrown(fn: () => unknown): { statusCode: number; message: string; details?: readonly { path: string; message: string }[] } {
  try {
    fn();
  } catch (e) {
    return e as { statusCode: number; message: string; details?: readonly { path: string; message: string }[] };
  }
  throw new Error("expected a throw");
}

describe("assertValidScript (ordinary saves)", () => {
  it("allows rejected operations: they are warnings", () => {
    expect(assertValidScript(DIRTY_SCRIPT).rejectedOps).toBe(1);
  });
});

describe("assertCleanScript (publishing)", () => {
  it("accepts a clean script", () => {
    expect(assertCleanScript(CLEAN_SCRIPT).rejectedOps).toBe(0);
  });
  it("refuses a script with a rejected operation with a 400 that names it", () => {
    const e = thrown(() => assertCleanScript(DIRTY_SCRIPT));
    expect(e.statusCode).toBe(400);
    expect(e.message).toContain("rejected");
    expect(e.details).toHaveLength(1);
    expect(e.details?.[0].message).toContain("was rejected");
  });
  it("lists only the first five diagnostics", () => {
    const e = thrown(() => assertCleanScript(dirtyScript(7)));
    expect(e.statusCode).toBe(400);
    expect(e.details).toHaveLength(5);
  });
  it("still refuses a script with errors", () => {
    expect(thrown(() => assertCleanScript("not json")).statusCode).toBe(400);
  });
});

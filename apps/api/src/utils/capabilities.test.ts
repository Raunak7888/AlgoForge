/* R2-MANAGED: capabilities contract and builder */
import { describe, expect, it } from "vitest";
import { CapabilitiesResponseSchema } from "@algoforge/contracts";
import { buildCapabilities } from "./capabilities";

describe("buildCapabilities", () => {
  it("offers visualize only when AI is configured", () => {
    expect(buildCapabilities({ aiConfigured: true }).visualize).toBe(true);
    expect(buildCapabilities({ aiConfigured: false }).visualize).toBe(false);
  });

  it("keeps analysis, assistant and visualize on the same AI switch", () => {
    for (const aiConfigured of [true, false]) {
      const c = buildCapabilities({ aiConfigured });
      expect([c.analysis, c.assistant, c.visualize]).toEqual([aiConfigured, aiConfigured, aiConfigured]);
    }
  });

  it("never turns off sharing or saved work because AI is missing", () => {
    const c = buildCapabilities({ aiConfigured: false });
    expect(c.sharing).toBe(true);
    expect(c.savedWork).toBe(true);
  });

  it("matches the shared contract", () => {
    for (const aiConfigured of [true, false]) {
      expect(CapabilitiesResponseSchema.safeParse(buildCapabilities({ aiConfigured })).success).toBe(true);
    }
  });
});

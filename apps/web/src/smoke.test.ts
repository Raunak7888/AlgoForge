import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "@/lib/api/config";
import { NAV_EVENT, readDashboardParams } from "@/lib/navEvents";
import { PRODUCT_FACTS } from "@/lib/productFacts";

describe("web smoke", () => {
  it("runs in a jsdom environment", () => {
    expect(typeof window).toBe("object");
    const el = document.createElement("div");
    el.textContent = "ok";
    expect(el.textContent).toBe("ok");
  });

  it("resolves the API base URL", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("");
    expect(resolveApiBaseUrl(" http://localhost:4000/// ")).toBe("http://localhost:4000");
  });

  it("reads the dashboard tab used by the /visualizer redirect", () => {
    expect(readDashboardParams("?tab=visualizer").tab).toBe("visualizer");
    expect(readDashboardParams("?tab=visualizer&viz=abc_123")).toEqual({ tab: "visualizer", viz: "abc_123" });
    expect(readDashboardParams("?tab=nope&viz=bad id")).toEqual({ tab: null, viz: null });
    expect(NAV_EVENT).toBe("algoforge:navigate");
  });

  it("exposes product facts", () => {
    expect(PRODUCT_FACTS.structures).toBeGreaterThan(0);
  });
});

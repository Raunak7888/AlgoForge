import { describe, expect, it } from "vitest";
import { buildOpenApiDocument, routes, toExpressPath } from "./index";

describe("contracts smoke", () => {
  it("has a route table with unique ids", () => {
    expect(routes.length).toBeGreaterThan(0);
    const ids = routes.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("converts OpenAPI paths to Express paths", () => {
    expect(toExpressPath("/api/analysis/{id}")).toBe("/api/analysis/:id");
  });

  it("builds an OpenAPI document that covers every route", () => {
    const doc = buildOpenApiDocument();
    expect(doc.openapi).toBe("3.1.0");
    for (const route of routes) {
      expect(doc.paths[route.path]?.[route.method]).toBeDefined();
    }
  });

  it("mentions no removed legacy forge feature in the OpenAPI document", () => {
    // R5 adds ForgeCode generation on purpose; only the old ForgeConfig feature must stay gone.
    const text = JSON.stringify(buildOpenApiDocument());
    for (const legacy of ["ForgeConfig", "forge_configs", "legacy forge", "guardRanges", "inputSchema"]) expect(text).not.toContain(legacy);
  });
});

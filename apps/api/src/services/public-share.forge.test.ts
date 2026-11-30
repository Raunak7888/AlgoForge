/* R5-MANAGED: public shares never expose ForgeCode, its input spec or its inputs. */
import { describe, expect, it, vi } from "vitest";
import { SharedVisualizationResponseSchema } from "@algoforge/contracts";
import { WORKED_FORGE_EXAMPLE } from "../prompts/forge.prompt";

const m = vi.hoisted(() => ({ findActive: vi.fn(), findPublicViz: vi.fn() }));
vi.mock("../repositories/analysis.repository", () => ({ analysisRepository: { findPublicById: vi.fn() } }));
vi.mock("../repositories/explanation-session.repository", () => ({ explanationSessionRepository: { findPublicById: vi.fn() } }));
vi.mock("../repositories/share.repository", () => ({ shareRepository: { findActiveByShareId: m.findActive, incrementViewCount: vi.fn(async () => ({ count: 1 })) } }));
vi.mock("../repositories/visualization.repository", () => ({ visualizationRepository: { findPublicById: m.findPublicViz } }));
vi.mock("../serializers/analysis", () => ({ serializeSharedAnalysis: vi.fn() }));
vi.mock("../serializers/explain", () => ({ serializeMessage: vi.fn() }));
vi.mock("./lib/layered-cache", () => ({ layeredCache: { get: vi.fn(async () => null), set: vi.fn(async () => undefined) } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { publicShareService } from "./public-share.service";

describe("public visualization share", () => {
  it("returns only title, description, script and structures, even if the repository returned more", async () => {
    m.findActive.mockResolvedValue({ type: "visualization", targetId: "viz1", createdAt: new Date("2026-11-29T00:00:00Z") });
    m.findPublicViz.mockResolvedValue({
      title: "Bubble",
      description: null,
      script: "[]",
      structures: [{ id: "A", ds: "array", label: "Array" }],
      user: null,
      forgeCode: "SECRET_FORGE_CODE",
      inputSpec: WORKED_FORGE_EXAMPLE.inputSpec,
      inputs: WORKED_FORGE_EXAMPLE.inputs,
    });
    const res = await publicShareService.resolve("abcdefghijkl");
    expect(res.type).toBe("visualization");
    if (res.type !== "visualization") return;
    expect(Object.keys(res.data).sort()).toEqual(["description", "script", "structures", "title"]);
    const text = JSON.stringify(res);
    for (const leak of ["forgeCode", "inputSpec", "inputs", "SECRET_FORGE_CODE"]) expect(text).not.toContain(leak);
  });
  it("the shared contract has no forge fields", () => {
    expect(Object.keys(SharedVisualizationResponseSchema.shape).sort()).toEqual(["description", "script", "structures", "title"]);
  });
});

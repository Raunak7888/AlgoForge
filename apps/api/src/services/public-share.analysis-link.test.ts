/* R7-MANAGED: a public visualization never exposes the analysis it came from. */
import { describe, expect, it, vi } from "vitest";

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

describe("public visualization share and analysisId", () => {
  it("returns only title, description, script and structures", async () => {
    m.findActive.mockResolvedValue({ type: "visualization", targetId: "viz1", createdAt: new Date("2026-11-30T00:00:00Z") });
    m.findPublicViz.mockResolvedValue({ title: "Bubble", description: null, script: "[]", structures: [], user: null, analysisId: "analysis-secret-id" });
    const res = await publicShareService.resolve("abcdefghijkl");
    if (res.type !== "visualization") throw new Error("expected a visualization");
    expect(Object.keys(res.data).sort()).toEqual(["description", "script", "structures", "title"]);
    const text = JSON.stringify(res);
    expect(text).not.toContain("analysisId");
    expect(text).not.toContain("analysis-secret-id");
  });
});

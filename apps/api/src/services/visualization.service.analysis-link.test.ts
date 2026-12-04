/* R7-MANAGED: a visualization links to its analysis only when its code is the analyzed code, and only for the owner. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN_SCRIPT } from "../test-fixtures/scripts";

const m = vi.hoisted(() => ({ create: vi.fn(), count: vi.fn(), findOne: vi.fn(), update: vi.fn(), findAnalysis: vi.fn() }));
vi.mock("../repositories/visualization.repository", () => ({
  visualizationRepository: { create: m.create, countByUser: m.count, findOneByUser: m.findOne, updateByUser: m.update },
}));
vi.mock("../repositories/analysis.repository", () => ({ analysisRepository: { findOneByUser: m.findAnalysis } }));

import { visualizationService } from "./visualization.service";

const base = { title: "t", script: CLEAN_SCRIPT };
const status = async (p: Promise<unknown>) => ((await p.then(() => null, (e: unknown) => e)) as { statusCode?: number } | null)?.statusCode ?? null;

describe("visualizationService and analysisId", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.create.mockImplementation(async (_u: string, d: unknown) => d);
    m.count.mockResolvedValue(0);
    m.update.mockResolvedValue({ count: 1 });
    m.findAnalysis.mockResolvedValue({ id: "a1", code: "let a = 1;\n" });
  });

  it("links when the code matches (line endings and trailing blanks do not matter)", async () => {
    await visualizationService.createFromRequest("u1", { ...base, code: "let a = 1;  \r\n", language: "javascript", analysisId: "a1" });
    expect(m.findAnalysis).toHaveBeenCalledWith("u1", "a1");
    expect(m.create.mock.calls[0][1]).toMatchObject({ analysisId: "a1" });
  });
  it("refuses a different code", async () => {
    expect(await status(visualizationService.createFromRequest("u1", { ...base, code: "let a = 2;", analysisId: "a1" }))).toBe(400);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("refuses a link without code", async () => {
    expect(await status(visualizationService.createFromRequest("u1", { ...base, analysisId: "a1" }))).toBe(400);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("refuses an analysis that is not the user's (not found)", async () => {
    m.findAnalysis.mockResolvedValue(null);
    expect(await status(visualizationService.createFromRequest("u1", { ...base, code: "let a = 1;", analysisId: "a9" }))).toBe(404);
  });
  it("without analysisId nothing is linked and no analysis is read", async () => {
    await visualizationService.createFromRequest("u1", { ...base, code: "let a = 1;" });
    expect(m.create.mock.calls[0][1]).not.toHaveProperty("analysisId");
    expect(m.findAnalysis).not.toHaveBeenCalled();
  });
  it("update can unlink", async () => {
    m.findOne.mockResolvedValue({ id: "v1" });
    await visualizationService.updateFromRequest("u1", "v1", { analysisId: null });
    expect(m.update).toHaveBeenCalledWith("v1", "u1", expect.objectContaining({ analysisId: null }));
  });
  it("update links against the code it saves", async () => {
    m.findOne.mockResolvedValue({ id: "v1" });
    expect(await status(visualizationService.updateFromRequest("u1", "v1", { analysisId: "a1", code: "other" }))).toBe(400);
    await visualizationService.updateFromRequest("u1", "v1", { analysisId: "a1", code: "let a = 1;" });
    expect(m.update).toHaveBeenCalledWith("v1", "u1", expect.objectContaining({ analysisId: "a1" }));
  });
  it("update with new code that no longer matches drops an existing link; matching code keeps it", async () => {
    m.findOne.mockResolvedValue({ id: "v1", analysisId: "a1" });
    await visualizationService.updateFromRequest("u1", "v1", { code: "let a = 2;" });
    expect(m.update.mock.calls[0][2]).toMatchObject({ analysisId: null });
    await visualizationService.updateFromRequest("u1", "v1", { code: "let a = 1;" });
    expect(m.update.mock.calls[1][2]).not.toHaveProperty("analysisId");
  });
});

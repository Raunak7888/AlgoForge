/* R5-MANAGED: saving, updating and clearing ForgeCode on a visualization. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WORKED_FORGE_EXAMPLE as W } from "../prompts/forge.prompt";
import { CLEAN_SCRIPT } from "../test-fixtures/scripts";

const m = vi.hoisted(() => ({ create: vi.fn(), count: vi.fn(), findOne: vi.fn(), update: vi.fn() }));
vi.mock("../repositories/visualization.repository", () => ({
  visualizationRepository: { create: m.create, countByUser: m.count, findOneByUser: m.findOne, updateByUser: m.update },
}));

vi.mock("../repositories/analysis.repository", () => ({ analysisRepository: { findOneByUser: vi.fn(async () => null) } }));

import { visualizationService } from "./visualization.service";

const base = { title: "t", script: CLEAN_SCRIPT };
const forge = { forgeCode: W.forgeCode, inputSpec: W.inputSpec, inputs: W.inputs };
const status = async (p: Promise<unknown>) => ((await p.then(() => null, (e: unknown) => e)) as { statusCode?: number } | null)?.statusCode ?? null;

describe("visualizationService and ForgeCode", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.create.mockImplementation(async (_u: string, d: unknown) => d);
    m.count.mockResolvedValue(0);
    m.update.mockResolvedValue({ count: 1 });
  });
  it("create without forge data passes no forge fields (existing behaviour)", async () => {
    await visualizationService.createFromRequest("u1", base);
    expect(m.create.mock.calls[0][1]).not.toHaveProperty("forgeCode");
  });
  it("create stores forge data that passes the checks", async () => {
    await visualizationService.createFromRequest("u1", { ...base, ...forge });
    expect(m.create.mock.calls[0][1]).toMatchObject(forge);
  });
  it("create refuses ForgeCode that fails the static check, and inputs that break the spec", async () => {
    expect(await status(visualizationService.createFromRequest("u1", { ...base, ...forge, forgeCode: 'fetch("/x");' }))).toBe(400);
    expect(await status(visualizationService.createFromRequest("u1", { ...base, ...forge, inputs: { arr: [999, 1] } }))).toBe(400);
    expect(m.create).not.toHaveBeenCalled();
  });
  it("update with all three null clears the forge data", async () => {
    m.findOne.mockResolvedValue({ id: "v1" });
    await visualizationService.updateFromRequest("u1", "v1", { forgeCode: null, inputSpec: null, inputs: null });
    expect(m.update).toHaveBeenCalledWith("v1", "u1", expect.objectContaining({ forgeCode: null, inputSpec: null, inputs: null }));
  });
  it("update refuses a partial clear", async () => {
    expect(await status(visualizationService.updateFromRequest("u1", "v1", { forgeCode: null, inputs: { arr: [1, 2] } }))).toBe(400);
  });
  it("new inputs are checked against the stored spec", async () => {
    m.findOne.mockResolvedValue({ id: "v1", ...forge });
    expect(await status(visualizationService.updateFromRequest("u1", "v1", { inputs: { arr: [999, 1] } }))).toBe(400);
    await visualizationService.updateFromRequest("u1", "v1", { inputs: { arr: [9, 8, 7] } });
    expect(m.update).toHaveBeenCalledWith("v1", "u1", expect.objectContaining({ inputs: { arr: [9, 8, 7] }, forgeCode: W.forgeCode }));
  });
  it("forge data cannot be saved incomplete", async () => {
    m.findOne.mockResolvedValue({ id: "v1", forgeCode: null, inputSpec: null, inputs: null });
    expect(await status(visualizationService.updateFromRequest("u1", "v1", { inputs: { arr: [1, 2] } }))).toBe(400);
  });
});

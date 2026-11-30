/* R5-MANAGED: what the visualization repository selects and writes for the forge columns. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() }));
vi.mock("@algoforge/db", () => ({
  prisma: { visualization: { findUnique: db.findUnique, findMany: db.findMany, create: db.create, updateMany: db.updateMany } },
  Prisma: { QueryMode: { insensitive: "insensitive" }, DbNull: "DbNull" },
}));

import { visualizationRepository } from "./visualization.repository";

const FORGE_KEYS = ["forgeCode", "inputSpec", "inputs"];

describe("visualizationRepository and the forge columns", () => {
  beforeEach(() => vi.clearAllMocks());

  it("the public read selects script only: no forge column, no userId", async () => {
    await visualizationRepository.findPublicById("v1");
    const select = db.findUnique.mock.calls[0][0].select as Record<string, unknown>;
    expect(Object.keys(select).sort()).toEqual(["description", "script", "structures", "title", "user"]);
    for (const key of [...FORGE_KEYS, "userId", "code"]) expect(select).not.toHaveProperty(key);
  });
  it("list pages do not select the forge columns", async () => {
    await visualizationRepository.findPageByUser("u1", { take: 21 });
    const select = db.findMany.mock.calls[0][0].select as Record<string, unknown>;
    for (const key of FORGE_KEYS) expect(select).not.toHaveProperty(key);
  });
  it("create stores SQL NULL for a visualization without ForgeCode (old behaviour)", async () => {
    await visualizationRepository.create("u1", { title: "t", script: "[]", structures: [], stepCount: 1 });
    expect(db.create.mock.calls[0][0].data).toMatchObject({ forgeCode: null, inputSpec: "DbNull", inputs: "DbNull" });
  });
  it("create stores the forge data, and update can set or clear it", async () => {
    await visualizationRepository.create("u1", { title: "t", script: "[]", structures: [], stepCount: 1, forgeCode: "c", inputSpec: [], inputs: {} });
    expect(db.create.mock.calls[0][0].data).toMatchObject({ forgeCode: "c", inputSpec: [], inputs: {} });
    await visualizationRepository.updateByUser("v1", "u1", { forgeCode: null, inputSpec: null, inputs: null });
    expect(db.updateMany.mock.calls[0][0].data).toEqual({ forgeCode: null, inputSpec: "DbNull", inputs: "DbNull" });
    await visualizationRepository.updateByUser("v1", "u1", { title: "x" });
    expect(db.updateMany.mock.calls[1][0].data).toEqual({ title: "x" });
  });
});

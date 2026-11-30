/* R5-MANAGED: POST /api/visualizations/generate-forge through the real router, controller, validation and error handler. */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GenerateForgeResponseSchema } from "@algoforge/contracts";
import { WORKED_FORGE_EXAMPLE } from "../prompts/forge.prompt";

const m = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("../config/env", () => ({ env: { isProduction: false, redis: { visualizationRateLimitPerMinute: 60 } } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));
vi.mock("../middleware/auth", async () => {
  const { AppError } = await import("../utils/app-error");
  return {
    requireAuth: (req: { headers: Record<string, unknown> }, _res: unknown, next: (e?: unknown) => void) => {
      if (!req.headers["x-test-user"]) return next(AppError.unauthorized("Sign in."));
      Object.assign(req, { auth: { user: { id: String(req.headers["x-test-user"]) } } });
      next();
    },
  };
});
vi.mock("../middleware/csrf", () => ({ requireCsrf: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../middleware/rate-limit", () => ({ generalRateLimiter: () => (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../services/forge-generate.service", () => ({ forgeGenerateService: { generate: m.generate } }));
vi.mock("../services/visualization-generate.service", () => ({ visualizationGenerateService: { generate: vi.fn() } }));
vi.mock("../services/visualization.service", () => ({ visualizationService: {} }));

import { errorHandler } from "../middleware/error-handler";
import router from "./visualizations";

let server: Server;
let base = "";
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/visualizations", router);
  app.use(errorHandler);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => m.generate.mockReset());

const post = (body: unknown, user: string | null = "u1") =>
  fetch(`${base}/api/visualizations/generate-forge`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(user ? { "x-test-user": user } : {}) },
    body: JSON.stringify(body),
  });

describe("POST /api/visualizations/generate-forge", () => {
  it("requires authentication", async () => {
    const res = await post({ code: "let a = 1;", language: "javascript" }, null);
    expect(res.status).toBe(401);
    expect(m.generate).not.toHaveBeenCalled();
  });
  it("returns exactly the GenerateForgeResponse shape for the signed-in user", async () => {
    m.generate.mockResolvedValue({ ...WORKED_FORGE_EXAMPLE, cached: false });
    const res = await post({ code: "let a = 1;", language: "javascript" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = GenerateForgeResponseSchema.parse(await res.json());
    expect(body).toEqual({ ...WORKED_FORGE_EXAMPLE, cached: false });
    expect(m.generate).toHaveBeenCalledWith("u1", { code: "let a = 1;", language: "javascript" }, expect.any(AbortSignal));
  });
  it.each([
    ["empty code", { code: "   ", language: "javascript" }],
    ["unknown language", { code: "x", language: "ruby" }],
    ["too many lines", { code: "a\n".repeat(150), language: "python" }],
    ["no body fields", {}],
  ])("rejects a bad request (%s) with 400 and never calls the service", async (_name, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("BAD_REQUEST");
    expect(m.generate).not.toHaveBeenCalled();
  });
});

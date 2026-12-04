/* R10-MANAGED: search and catalog limit separately; the Redis fallback still works. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("../config/redis", () => ({
  getRedisClient: () => {
    throw new Error("redis is down");
  },
}));
vi.mock("../config/env", () => ({ env: { redis: { defaultRateLimitPerMinute: 10 } } }));
vi.mock("../utils/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() }, serializeError: () => ({}) }));

import { generalRateLimiter } from "./rate-limit";

type Mw = ReturnType<typeof generalRateLimiter>;
const call = (mw: Mw, ip: string) =>
  new Promise<unknown>((resolve) => {
    void mw({ ip } as Request, { setHeader: () => undefined } as unknown as Response, (err?: unknown) => resolve(err));
  });

describe("rate-limit scopes", () => {
  it("search traffic cannot use up the catalog allowance, and the other way round", async () => {
    const search = generalRateLimiter({ scope: "search", limitPerMinute: 2 });
    const catalog = generalRateLimiter({ scope: "catalog", limitPerMinute: 2 });
    const ip = "10.0.0.1";
    expect(await call(search, ip)).toBeUndefined();
    expect(await call(search, ip)).toBeUndefined();
    expect(await call(search, ip)).toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(await call(catalog, ip)).toBeUndefined();
    expect(await call(catalog, ip)).toBeUndefined();
    expect(await call(catalog, ip)).toMatchObject({ code: "TOO_MANY_REQUESTS" });
    // and a different IP is untouched by both
    expect(await call(search, "10.0.0.2")).toBeUndefined();
  });
  it("keeps limiting through the in-memory fallback when Redis is down", async () => {
    const mw = generalRateLimiter({ scope: "fallback-check", limitPerMinute: 1 });
    expect(await call(mw, "10.0.0.3")).toBeUndefined();
    expect(await call(mw, "10.0.0.3")).toMatchObject({ statusCode: 429 });
  });
  it("search route uses the search scope and the catalog routes keep the catalog scope", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const search = readFileSync(join(here, "..", "routes", "search.ts"), "utf8");
    const app = readFileSync(join(here, "..", "app.ts"), "utf8");
    expect(search).toContain('scope: "search"');
    expect(search).not.toContain('scope: "catalog"');
    expect(app).toContain('"/api/algorithms", generalRateLimiter({ scope: "catalog"');
  });
});

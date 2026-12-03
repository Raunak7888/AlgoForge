/* R10-MANAGED: the sitemap lists public pages and published content, and survives an unreachable API. robots keeps learning pages open. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ all: vi.fn(), paths: vi.fn() }));
vi.mock("@/lib/server/api", () => ({ fetchAllPublished: m.all, fetchPublishedPaths: m.paths }));

import robots from "./robots";
import sitemap from "./sitemap";

describe("sitemap", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists the library, the paths, every published algorithm and path, with canonical absolute URLs", async () => {
    m.all.mockResolvedValue([{ slug: "binary-search" }, { slug: "bubble-sort" }]);
    m.paths.mockResolvedValue([{ slug: "sorting-and-searching", updatedAt: "2026-12-01T00:00:00.000Z" }]);
    const urls = (await sitemap()).map((e) => e.url);
    for (const path of ["/algos", "/learn", "/algos/binary-search", "/algos/bubble-sort", "/learn/sorting-and-searching"]) {
      expect(urls.some((u) => u.endsWith(path)), path).toBe(true);
    }
    expect(urls.every((u) => /^https?:\/\//.test(u))).toBe(true);
    expect(urls.some((u) => /dashboard|admin|\/api\/|\/s\//.test(u))).toBe(false);
    const path = (await sitemap()).find((e) => e.url.endsWith("/learn/sorting-and-searching"));
    expect(path?.lastModified).toEqual(new Date("2026-12-01T00:00:00.000Z"));
  });
  it("still answers when the API has nothing (it is unreachable)", async () => {
    m.all.mockResolvedValue([]);
    m.paths.mockResolvedValue([]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/algos"))).toBe(true);
  });
});

describe("robots", () => {
  it("opens the public learning pages and closes the app, admin and API", () => {
    const r = robots();
    const rule = (Array.isArray(r.rules) ? r.rules[0] : r.rules) as { allow?: string | string[]; disallow?: string | string[] };
    expect(rule.allow).toBe("/");
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    for (const blocked of ["/dashboard", "/admin", "/api/"]) expect(disallow).toContain(blocked);
    for (const open of ["/algos", "/learn"]) expect(disallow.some((d) => open.startsWith(d))).toBe(false);
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/);
  });
});

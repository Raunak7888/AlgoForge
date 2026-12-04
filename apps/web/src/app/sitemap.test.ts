/* The sitemap lists public pages and published algorithms, and survives an unreachable API. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ all: vi.fn() }));
vi.mock("@/lib/server/api", () => ({ fetchAllPublished: m.all }));

import robots from "./robots";
import sitemap from "./sitemap";

describe("sitemap", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists the library and every published algorithm, with canonical absolute URLs", async () => {
    m.all.mockResolvedValue([{ slug: "binary-search" }, { slug: "bubble-sort" }]);
    const urls = (await sitemap()).map((e) => e.url);
    for (const path of ["/algos", "/algos/binary-search", "/algos/bubble-sort"]) {
      expect(urls.some((u) => u.endsWith(path)), path).toBe(true);
    }
    expect(urls.every((u) => /^https?:\/\//.test(u))).toBe(true);
    expect(urls.some((u) => /dashboard|admin|\/api\/|\/s\/|\/learn/.test(u))).toBe(false);
  });
  it("still answers when the API has nothing (it is unreachable)", async () => {
    m.all.mockResolvedValue([]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/algos"))).toBe(true);
  });
});

describe("robots", () => {
  it("opens the public library pages and closes the app, admin and API", () => {
    const r = robots();
    const rule = (Array.isArray(r.rules) ? r.rules[0] : r.rules) as { allow?: string | string[]; disallow?: string | string[] };
    expect(rule.allow).toBe("/");
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    for (const blocked of ["/dashboard", "/admin", "/api/"]) expect(disallow).toContain(blocked);
    expect(disallow.some((d) => "/algos".startsWith(d))).toBe(false);
    expect(String(r.sitemap)).toMatch(/\/sitemap\.xml$/);
  });
});

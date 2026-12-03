// @vitest-environment node
/* R10-MANAGED: the server-side API reader is anonymous, validates slugs, tells 404 from failure, and never throws. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAlgorithm, fetchAllPublished, isSlug } from "./api";

const detail = {
  id: "i", slug: "binary-search", name: "Binary Search", description: "d", difficulty: "beginner", categoryId: "searching", categoryLabel: "Searching",
  isPublished: true, complexity: null, displayCode: null, displayCodes: [], tags: [], script: null, scriptVersion: 1,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("server api", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts only kebab-case slugs", () => {
    expect(isSlug("binary-search")).toBe(true);
    for (const bad of ["", "A", "a b", "../x", "a/b", 5, null]) expect(isSlug(bad)).toBe(false);
  });
  it("does not even call the API for an invalid slug", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect(await fetchAlgorithm("../etc")).toEqual({ kind: "notfound" });
    expect(f).not.toHaveBeenCalled();
  });
  it("returns the algorithm, caches for 300 s and sends no credentials", async () => {
    const f = vi.fn(async () => json(detail));
    vi.stubGlobal("fetch", f);
    const r = await fetchAlgorithm("binary-search");
    expect(r).toMatchObject({ kind: "ok", data: { slug: "binary-search" } });
    const init = (f.mock.calls[0] as unknown as [string, RequestInit & { next?: { revalidate: number } }])[1];
    expect(init.next?.revalidate).toBe(300);
    expect(init.credentials).toBeUndefined();
  });
  it("tells a 404 from a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 404)));
    expect(await fetchAlgorithm("x")).toEqual({ kind: "notfound" });
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    expect(await fetchAlgorithm("x")).toMatchObject({ kind: "error" });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await fetchAlgorithm("x")).toMatchObject({ kind: "error", message: "down" });
  });
  it("an unreachable API gives an empty list instead of throwing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("down"); }));
    expect(await fetchAllPublished()).toEqual([]);
  });
  it("follows the cursor through every page", async () => {
    const summary = (slug: string) => ({ id: slug, slug, name: slug, description: "d", categoryId: "c", categoryLabel: "C", difficulty: "beginner", complexity: null, tags: [] });
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [summary("a")], meta: { hasMore: true, nextCursor: "cur" } }))
      .mockResolvedValueOnce(json({ data: [summary("b")], meta: { hasMore: false, nextCursor: null } }));
    vi.stubGlobal("fetch", f);
    expect((await fetchAllPublished()).map((a) => a.slug)).toEqual(["a", "b"]);
    expect(String(f.mock.calls[1][0])).toContain("cursor=cur");
  });
});

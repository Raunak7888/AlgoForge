/* R10-MANAGED */
import { describe, expect, it } from "vitest";
import type { AlgorithmDetailResponse } from "@algoforge/contracts";
import { comparisonRows, parseCompareParams } from "./compare";

describe("parseCompareParams", () => {
  it("accepts two different valid slugs", () => {
    expect(parseCompareParams({ a: "bubble-sort", b: "merge-sort" })).toEqual({ ok: true, a: "bubble-sort", b: "merge-sort" });
    expect(parseCompareParams({ a: ["x", "y"], b: " z " })).toEqual({ ok: true, a: "x", b: "z" });
  });
  it("handles a missing a, a missing b, nothing, bad slugs and the same slug", () => {
    expect(parseCompareParams({ b: "x" })).toMatchObject({ ok: false, reason: "missing", b: "x" });
    expect(parseCompareParams({ a: "x" })).toMatchObject({ ok: false, reason: "missing", a: "x" });
    expect(parseCompareParams({})).toMatchObject({ ok: false, reason: "none" });
    expect(parseCompareParams({ a: "Not Valid", b: "x" })).toMatchObject({ ok: false, reason: "invalid" });
    expect(parseCompareParams({ a: "../x", b: "y" })).toMatchObject({ ok: false, reason: "invalid" });
    expect(parseCompareParams({ a: "x", b: "x" })).toMatchObject({ ok: false, reason: "same" });
  });
});

const alg = (over: Partial<AlgorithmDetailResponse>): AlgorithmDetailResponse => ({
  id: "i", slug: "s", name: "N", description: "d", difficulty: "beginner", categoryId: "c", categoryLabel: "Sorting", isPublished: true,
  complexity: { timeBest: "O(n)", timeAverage: "O(n^2)", timeWorst: "O(n^2)", space: "O(1)" }, displayCode: null, displayCodes: [], tags: [], script: null, scriptVersion: 1, ...over,
});

describe("comparisonRows", () => {
  it("uses the real values of both algorithms", () => {
    const rows = comparisonRows(alg({}), alg({ categoryLabel: "Searching", difficulty: "advanced", complexity: { timeBest: "O(1)", timeAverage: "O(log n)", timeWorst: "O(log n)", space: "O(n)" } }));
    const get = (label: string) => rows.find((r) => r.label === label);
    expect(get("Category")).toMatchObject({ a: "Sorting", b: "Searching" });
    expect(get("Time, average case")).toMatchObject({ a: "O(n^2)", b: "O(log n)" });
    expect(get("Space")).toMatchObject({ a: "O(1)", b: "O(n)" });
  });
  it("shows a dash, not an invented value, when complexity is missing", () => {
    const rows = comparisonRows(alg({ complexity: null }), alg({}));
    expect(rows.find((r) => r.label === "Time, best case")).toMatchObject({ a: "–", b: "O(n)" });
  });
});

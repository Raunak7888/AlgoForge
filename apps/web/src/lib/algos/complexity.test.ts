/* R10-MANAGED: charts are drawn only from complete data, and unknown growth rates are reported, not guessed. */
import { describe, expect, it } from "vitest";
import { growthFor } from "@/lib/complexity";
import { toComplexityResult } from "./complexity";

describe("toComplexityResult", () => {
  it("maps a complete summary", () => {
    expect(toComplexityResult({ timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", space: "O(1)" })).toEqual({ time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" });
  });
  it("returns null for null or any missing value", () => {
    expect(toComplexityResult(null)).toBeNull();
    expect(toComplexityResult({ timeBest: null, timeAverage: "O(n)", timeWorst: "O(n)", space: "O(1)" })).toBeNull();
    expect(toComplexityResult({ timeBest: "O(1)", timeAverage: "O(n)", timeWorst: "O(n)", space: null })).toBeNull();
  });
});

describe("growthFor (the helper behind the chart)", () => {
  it("knows the common classes and returns null for unknown text", () => {
    for (const ok of ["O(1)", "O(log n)", "O(n)", "O(n log n)", "O(n^2)", "O(V + E)"]) expect(growthFor(ok), ok).not.toBeNull();
    for (const unknown of ["O(sqrt(n) * k!)", "fast", ""]) expect(growthFor(unknown), unknown).toBeNull();
  });
});

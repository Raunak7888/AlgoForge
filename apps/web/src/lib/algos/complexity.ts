/* R10-MANAGED: from the API's complexity summary to the shape the existing chart helper takes. */
import type { AlgorithmDetailResponse, ComplexityResult } from "@algoforge/contracts";

export type ComplexitySummaryValue = NonNullable<AlgorithmDetailResponse["complexity"]>;

/** Null unless all four values exist: a chart is never drawn from guessed or partial data. */
export function toComplexityResult(summary: ComplexitySummaryValue | null | undefined): ComplexityResult | null {
  if (!summary || !summary.timeBest || !summary.timeAverage || !summary.timeWorst || !summary.space) return null;
  return { time: { best: summary.timeBest, average: summary.timeAverage, worst: summary.timeWorst }, space: summary.space };
}

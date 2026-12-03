"use client";
/* R10-MANAGED: the chart is loaded dynamically (recharts and the dashboard module stay out of the page's first load).
 * The complexity values are also written as a table, so the information is there before and without the chart. */
import dynamic from "next/dynamic";
import { toComplexityResult, type ComplexitySummaryValue } from "@/lib/algos/complexity";

const Chart = dynamic(() => import("./ComplexityChartsInner"), {
  ssr: false,
  loading: () => <div aria-busy aria-label="Loading chart" className="h-72 animate-pulse rounded-lg bg-foreground/5" />,
});

export function ComplexityCharts({ summary }: { summary: ComplexitySummaryValue | null }) {
  const complexity = toComplexityResult(summary);
  return (
    <div>
      {summary && (
        <dl className="mb-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {([["Best", summary.timeBest], ["Average", summary.timeAverage], ["Worst", summary.timeWorst], ["Space", summary.space]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl border border-foreground/10 px-3 py-2">
              <dt className="text-xs text-foreground/50">{k}</dt>
              <dd className="font-mono">{v ?? "–"}</dd>
            </div>
          ))}
        </dl>
      )}
      {complexity ? (
        <figure aria-label="Growth of time and space with input size">
          <Chart complexity={complexity} />
          <figcaption className="mt-2 text-xs text-foreground/50">
            Illustrative growth curves for an input of size n. They show how the cost grows, not measured running times.
          </figcaption>
        </figure>
      ) : (
        <p role="note" className="text-sm text-foreground/60">
          A growth chart needs the best, average and worst time and the space complexity. This algorithm does not list all four yet.
        </p>
      )}
    </div>
  );
}

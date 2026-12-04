"use client";
/* R10-MANAGED: the chart is loaded dynamically (recharts and the dashboard module stay out of the page's first load).
 * The complexity values are also written as cards, so the information is there before and without the chart. */
import dynamic from "next/dynamic";
import { Reveal } from "@/components/LandingPage/shared";
import { toComplexityResult, type ComplexitySummaryValue } from "@/lib/algos/complexity";

const Chart = dynamic(() => import("./ComplexityChartsInner"), {
  ssr: false,
  loading: () => <div aria-busy aria-label="Loading chart" className="h-72 animate-pulse rounded-2xl bg-foreground/5" />,
});

export function ComplexityCharts({ summary }: { summary: ComplexitySummaryValue | null }) {
  const complexity = toComplexityResult(summary);
  return (
    <div>
      {summary && (
        <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([["Best case", summary.timeBest, "bg-emerald-400"], ["Average", summary.timeAverage, "bg-amber-400"], ["Worst case", summary.timeWorst, "bg-rose-400"], ["Space", summary.space, "bg-sky-400"]] as const).map(([k, v, dot], i) => (
            <Reveal key={k} delay={i * 0.06} y={10}>
              <div className="rounded-2xl border border-foreground/10 bg-foreground/[.03] px-4 py-3 transition-colors duration-300 hover:border-foreground/25">
                <dt className="flex items-center gap-2 text-xs text-foreground/50">
                  <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                  {k}
                </dt>
                <dd className="mt-1 font-mono text-lg">{v ?? "–"}</dd>
              </div>
            </Reveal>
          ))}
        </dl>
      )}
      {complexity ? (
        <figure aria-label="Growth of time and space with input size" className="rounded-2xl border border-foreground/10 bg-foreground/[.02] p-4 sm:p-5">
          <Chart complexity={complexity} />
          <figcaption className="mt-3 text-xs text-foreground/50">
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
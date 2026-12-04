"use client";
/* R10-MANAGED: the chart itself. It reuses ComplexityChart and generateChartData from the dashboard's Analysis module,
 * which is why this file is only ever loaded through next/dynamic (see ComplexityCharts.tsx). */
import { useMemo, useState } from "react";
import type { ComplexityResult } from "@algoforge/contracts";
import { ComplexityChart, generateChartData } from "@/components/DashBoard/Analysis";

export default function ComplexityChartsInner({ complexity }: { complexity: ComplexityResult }) {
  const [tab, setTab] = useState<"time" | "space">("time");
  const model = useMemo(() => generateChartData(complexity), [complexity]);
  return (
    <div>
      <div role="group" aria-label="Chart type" className="mb-3 flex gap-2">
        {(["time", "space"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-md border px-3 py-1 font-mono text-xs ${tab === t ? "border-foreground bg-foreground text-background" : "border-foreground/15 text-foreground/70 hover:text-foreground"}`}
          >
            {t === "time" ? "Time" : "Space"}
          </button>
        ))}
      </div>
      <ComplexityChart model={model} type={tab} />
    </div>
  );
}

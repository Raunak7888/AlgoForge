/* R8-MANAGED: how much of the assistant's context window this chat uses. */
"use client";

import { CONTEXT_WARNING_PERCENT, contextPercent, formatTokenCount } from "@/lib/assistant/usage";

export function ContextMeter({ used, limit }: { used?: number | null; limit?: number | null }) {
  const percent = contextPercent(used, limit);
  if (percent === null || typeof used !== "number" || typeof limit !== "number") {
    return (
      <p data-testid="context-meter-empty" className="px-1 text-[11px] text-primary-foreground/50">
        Context usage appears after the first answer.
      </p>
    );
  }
  const warn = percent >= CONTEXT_WARNING_PERCENT;
  return (
    <div data-testid="context-meter" className="px-1">
      <div className="mb-1 flex items-center justify-between text-[11px] text-primary-foreground/60">
        <span>Context</span>
        <span className={warn ? "text-amber-300" : ""}>
          {formatTokenCount(used)} / {formatTokenCount(limit)} tokens · {percent}%{warn ? " · almost full" : ""}
        </span>
      </div>
      <div role="progressbar" aria-label="Context used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-1.5 w-full overflow-hidden rounded-full bg-primary-foreground/10">
        <div className={`h-full rounded-full transition-all ${warn ? "bg-amber-400" : "bg-accent"}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

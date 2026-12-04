"use client";
/* R6-MANAGED: how the visualization was produced. Shown next to the transport controls. */
import { useId } from "react";
import { useForge, type ForgeMode } from "@/lib/forge/store";

/** "live" follows the Forge state; "recorded" is for public shared views (a stored script, never executed there). */
export type Fidelity = "live" | "recorded";
type Key = ForgeMode | "recorded";

export const FIDELITY_LABEL: Record<Key, string> = { forge: "Executed", simulated: "AI-simulated", manual: "Manual script", recorded: "Recorded" };
const HELP: Record<Key, string> = {
  forge: "The code was run in a sandbox and every step was recorded from what it did.",
  simulated: "The AI wrote this animation directly. The code was not executed, so it may not match what the code really does.",
  manual: "This script was written or edited by hand. Changing inputs does not affect it.",
  recorded: "A stored recording of a script. It is played back here and not executed.",
};
const TONE: Record<Key, string> = {
  forge: "border-emerald-400/40 text-emerald-300",
  recorded: "border-emerald-400/40 text-emerald-300",
  simulated: "border-amber-400/40 text-amber-300",
  manual: "border-primary-foreground/20 text-muted-foreground",
};

export function ForgeBadge({ fidelity = "live", hasScript }: { fidelity?: Fidelity; hasScript: boolean }) {
  const mode = useForge((s) => s.mode);
  const descId = useId();
  if (!hasScript) return null;
  const key: Key = fidelity === "recorded" ? "recorded" : mode;
  return (
    <>
      <span
        data-forge-badge={key}
        title={HELP[key]}
        aria-describedby={descId}
        className={`inline-flex h-7 items-center whitespace-nowrap rounded-md border px-2 font-mono text-[11px] ${TONE[key]}`}
      >
        {FIDELITY_LABEL[key]}
      </span>
      <span id={descId} className="sr-only">
        {HELP[key]}
      </span>
    </>
  );
}

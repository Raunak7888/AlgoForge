"use client";
/* R10-MANAGED: the two interactive bits of the algorithm page that are not the player: "Open in the visualizer" and the code tabs. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { btnPrimary } from "@/components/visualizers/shared/styles";
import { rememberAlgorithm } from "@/lib/assistant/algorithmContext";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { restoreForge } from "@/lib/forge/rerun";
import { useForge } from "@/lib/forge/store";
import { useWorkspace } from "@/lib/workspace/store";

export function OpenInVisualizer({ slug, script, forge }: { slug: string; script: string; forge: { forgeCode: string; inputSpec: ForgeInputSpec; defaultInputs: Record<string, unknown> } | null }) {
  const router = useRouter();
  const open = () => {
    useWorkspace.getState().setSavedVisualization(null);
    rememberAlgorithm(slug, script);
    // The recorded script shows at once; ForgeCode (if any) is then run again so the inputs and the badge are true.
    visualizer.getState().loadScriptText(script);
    cancelScheduledForge();
    if (forge) {
      void restoreForge({ forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.defaultInputs });
    } else {
      useForge.getState().reset();
      useWorkspace.getState().setForge(null, null);
    }
    router.push("/dashboard?tab=visualizer");
  };
  return (
    <button type="button" className={btnPrimary} onClick={open}>
      Open in the visualizer
    </button>
  );
}

export function CodeTabs({ codes }: { codes: readonly { language: string; code: string }[] }) {
  const [lang, setLang] = useState<string | null>(null);
  const current = codes.find((c) => c.language === lang) ?? codes.find((c) => c.language === "javascript") ?? codes[0];
  if (!current) return null;
  return (
    <div className="overflow-hidden rounded-2xl border border-foreground/10">
      <div role="group" aria-label="Code language" className="flex items-center gap-2 border-b border-foreground/10 px-3 py-2">
        {codes.map((c) => (
          <button
            key={c.language}
            type="button"
            aria-pressed={c.language === current.language}
            onClick={() => setLang(c.language)}
            className={`rounded-md px-2 py-1 font-mono text-xs ${c.language === current.language ? "bg-foreground text-background" : "text-foreground/60 hover:text-foreground"}`}
          >
            {c.language}
          </button>
        ))}
      </div>
      <pre tabIndex={0} aria-label={`${current.language} code`} className="overflow-x-auto p-4 font-mono text-[12.5px] leading-6">
        <code>{current.code}</code>
      </pre>
    </div>
  );
}

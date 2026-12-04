"use client";
/* R10-MANAGED: an interactive visualization on a public page. Each player owns a private visualizer store (persist: false)
 * and, when the algorithm has ForgeCode, its own Forge state. It never reads or writes the dashboard's visualizer, never needs a
 * sign-in, and never calls the API. Keyboard shortcuts work only while focus is inside this player. */
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { VisualizerCanvas } from "@/components/visualizers/canvas";
import { createVisualizer } from "@/components/visualizers/engine";
import { InputPanel } from "@/components/visualizers/ui/InputPanel";
import { PlayerChrome } from "@/components/visualizers/ui/PlayerChrome";
import { createLibraryForge } from "@/lib/forge/library";

export interface EmbeddedForge {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  defaultInputs: Record<string, unknown>;
}
export interface EmbeddedPlayerProps {
  script: string | null;
  title: string;
  /** Present only for algorithms with ForgeCode: shows the inputs. Otherwise the recorded script plays as it is. */
  forge?: EmbeddedForge | null;
}

const CANVAS_CLASS = "relative min-h-[320px] w-full touch-none select-none overflow-hidden rounded-2xl border border-neutral-500/25 bg-neutral-500/5 outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/40";

export function EmbeddedPlayer({ script, title, forge = null }: EmbeddedPlayerProps) {
  const [store] = useState(() => createVisualizer({ persist: false }));
  const [lib] = useState(() => (forge ? createLibraryForge(store, forge) : null));
  const [active, setActive] = useState(false);
  const compiled = useStore(store, (s) => s.compiled);
  const hasScript = typeof script === "string" && script.trim() !== "";

  useEffect(() => {
    if (script && script.trim() !== "") store.getState().loadScriptText(script);
  }, [store, script]);

  useEffect(
    () => () => {
      lib?.dispose();
      store.getState().pause();
    },
    [store, lib],
  );

  if (!hasScript) {
    return (
      <p role="status" className="rounded-2xl border border-foreground/10 p-5 text-sm text-foreground/60">
        This algorithm has no visualization yet.
      </p>
    );
  }

  return (
    <div
      data-embedded-player
      aria-label={`${title} visualization`}
      onFocusCapture={() => setActive(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false);
      }}
      className="flex flex-col gap-3"
    >
      {compiled && !compiled.ok && (
        <p role="alert" className="text-sm text-destructive">
          This visualization could not be loaded. The rest of the page still works.
        </p>
      )}
      {lib && <InputPanel store={store} forge={lib.forge} onRun={lib.run} onSchedule={lib.schedule} repair={false} />}
      <div className="flex min-h-[320px] flex-col">
        <VisualizerCanvas store={store} className={CANVAS_CLASS} />
      </div>
      <PlayerChrome store={store} showVisualize={false} fidelity="recorded" hotkeys={active} />
    </div>
  );
}

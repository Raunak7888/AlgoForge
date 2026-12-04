/* R4-MANAGED: puts recorded entries on the canvas through the R2 source-of-truth flow (store.loadScriptText). */
import type { StoreApi } from "zustand/vanilla";
import { scriptFromEntries, type Compiled, type ForgeEntry } from "@algoforge/visualizer-core";
import { visualizer } from "@/components/visualizers/engine/instance";
import type { VisualizerStore } from "@/components/visualizers/engine/store";

/** Serializes the entries and loads them via loadScriptText: the editor, the canvas and the browser copy stay in step,
 *  and playback resets exactly as for any other script. */
export function loadForgeEntries(entries: readonly ForgeEntry[], store: StoreApi<VisualizerStore> = visualizer): Compiled {
  return store.getState().loadScriptText(scriptFromEntries(entries));
}

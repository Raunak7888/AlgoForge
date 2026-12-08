/* A public share opened INSIDE the dashboard (instead of on the /s/<id> page).
 * Nothing here is written to the owner's account or to the viewer's: the shared item is only put on screen.
 *  - analysis:      the result goes to the Analysis tab; the code is NOT put in the editor unless the person asks (banner button).
 *  - visualization: the recorded script is loaded into the Visualizer tab; ForgeCode never reaches a public share. */
import { create } from "zustand";
import type { AnalysisLanguage, PublicShareResponse } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { useForge } from "@/lib/forge/store";
import { IDLE_RUN, useWorkspace } from "@/lib/workspace/store";

export interface OpenedShare {
  type: "analysis" | "visualization";
  title: string;
  by: string | null;
  /** analysis: the analyzed code, so it can be loaded into the editor on purpose. */
  code?: string;
  language?: AnalysisLanguage;
  /** visualization: the script that was loaded, so the banner knows when it is no longer on screen. */
  script?: string;
}

interface OpenedShareStore {
  info: OpenedShare | null;
  open: (info: OpenedShare) => void;
  clear: () => void;
}

export const useOpenedShare = create<OpenedShareStore>()((set) => ({
  info: null,
  open: (info) => set({ info }),
  clear: () => set({ info: null }),
}));

export type SharedDestination = "analysis" | "visualizer";

/** Puts a public share into the dashboard's stores. Returns the tab it belongs on, or null when it cannot be shown there. */
export function openShareInDashboard(share: PublicShareResponse): SharedDestination | null {
  const by = share.creator?.name ?? share.creator?.username ?? null;

  if (share.type === "analysis") {
    const d = share.data;
    if (d.result === null) return null;
    useWorkspace.setState({
      selectedAnalysisId: null,
      // analysisId stays null: this analysis belongs to someone else, so "Share" on this tab has nothing of the viewer's to share.
      run: { ...IDLE_RUN, status: "completed", language: d.language, code: d.code, result: d.result },
    });
    useOpenedShare.getState().open({
      type: "analysis",
      title: `${d.language === "python" ? "Python" : "JavaScript"} analysis`,
      by,
      code: d.code,
      language: d.language,
    });
    return "analysis";
  }

  if (share.type === "visualization") {
    const d = share.data;
    cancelScheduledForge();
    useForge.getState().reset();
    const ws = useWorkspace.getState();
    ws.setForge(null, null);
    ws.setSavedVisualization(null);
    visualizer.getState().loadScriptText(d.script); // the dashboard visualizer does not persist scripts (persist: false)
    useOpenedShare.getState().open({ type: "visualization", title: d.title, by, script: d.script });
    return "visualizer";
  }

  return null;
}

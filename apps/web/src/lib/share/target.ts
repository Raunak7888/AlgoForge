import type { ShareType } from "@algoforge/contracts";

export interface ShareTarget {
  type: ShareType;
  id: string;
  title: string;
}
export type ShareFeature = "analysis" | "visualizer" | "history";

/** Thrown while a share target is being prepared (for example "Visualize your code first"). The message is safe to show. */
export class SharePrepareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SharePrepareError";
  }
}

export interface WorkspaceShareState {
  run: { status: string; analysisId: string | null; title: string | null };
  selectedAnalysisId: string | null;
  savedVisualization: { id: string; title: string } | null;
}

/** What "Share" means on the active dashboard tab. Null = there is nothing saved to share yet. */
export function targetForFeature(feature: ShareFeature, ws: WorkspaceShareState): ShareTarget | null {
  switch (feature) {
    case "analysis":
      return ws.run.status === "completed" && ws.run.analysisId ? { type: "analysis", id: ws.run.analysisId, title: ws.run.title ?? "Analysis" } : null;
    case "history":
      return ws.selectedAnalysisId ? { type: "analysis", id: ws.selectedAnalysisId, title: "Analysis" } : null;
    case "visualizer":
      return ws.savedVisualization ? { type: "visualization", id: ws.savedVisualization.id, title: ws.savedVisualization.title } : null;
  }
}

export function shareHintFor(feature: ShareFeature): string {
  switch (feature) {
    case "analysis":
      return "Run an analysis first: only saved results can be shared.";
    case "history":
      return "Select an analysis in the list, then press Share.";
    case "visualizer":
      return "Visualize your code first, then press Share. The visualization is saved to your account when you turn the link on.";
  }
}

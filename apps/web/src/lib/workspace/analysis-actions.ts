/* R7-MANAGED: what the analysis report can do to the editor, the Visualizer and the link between a saved visualization and its analysis. */
import type { AnalysisLanguage } from "@algoforge/contracts";
import { NAV_EVENT } from "@/lib/navEvents";
import { useWorkspace } from "./store";

type Confirm = (message: string) => boolean;
const browserConfirm: Confirm = (message) => (typeof window === "undefined" ? false : window.confirm(message));

/**
 * "Apply to editor". The language of the analysis is set and the optimized code replaces the editor's code.
 * When the editor no longer holds the analyzed code, the person is asked first (same pattern as "Insert into editor").
 * The analyzed source (run.code) is never touched. useWorkspaceDraft saves the editor change; nothing else saves here.
 * Returns true when the editor now holds the optimized code.
 */
export function applyOptimizedCode(optimizedCode: string, confirm: Confirm = browserConfirm): boolean {
  const ws = useWorkspace.getState();
  const { run } = ws;
  if (optimizedCode.trim() === "" || run.language === null) return false;
  const language = run.language;
  const current = ws.codes[language] ?? "";
  if (current !== optimizedCode) {
    const edited = run.code !== null ? current !== run.code : current.trim() !== "";
    if (edited && !confirm(`Replace the ${language} code in the editor with the optimized code?`)) return false;
  }
  ws.setLanguage(language);
  ws.setCode(optimizedCode);
  return true;
}

/** Same pattern as the search box: change the address bar without a remount, then tell the dashboard. */
export function navigateToVisualizerTab(): void {
  if (typeof window === "undefined") return;
  window.history.pushState(null, "", `${window.location.pathname}?tab=visualizer`);
  window.dispatchEvent(new Event(NAV_EVENT));
}

/**
 * "Visualize this code". The analyzed code and its language are saved as a request first, then the dashboard
 * switches to the Visualizer tab, which runs the request through the existing useVisualize hook.
 * A second click while a request waits does nothing.
 */
export function visualizeAnalyzedCode(): boolean {
  const { run } = useWorkspace.getState();
  if (run.code === null || run.code.trim() === "" || run.language === null) return false;
  if (!useWorkspace.getState().requestVisualize({ code: run.code, language: run.language })) return false;
  navigateToVisualizerTab();
  return true;
}

/** The analysis a visualization may be linked to: only while the code being saved is exactly the analyzed code. */
export function analysisIdFor(source: { code: string; language: AnalysisLanguage } | null): string | null {
  if (!source) return null;
  const { run } = useWorkspace.getState();
  if (run.status !== "completed" || run.analysisId === null || run.code === null) return null;
  return run.language === source.language && run.code === source.code ? run.analysisId : null;
}

import { create } from "zustand";
import type { AnalysisLanguage, AnalysisResult, ErrorCode, ForgeInputSpec } from "@algoforge/contracts";

/**
 * The one place that holds what the person is working on: the language, the code of each language,
 * and the state of the current analysis. The editor, the analysis panel, the history and the AI
 * drawer all read it, so they can never disagree.
 */
export const STARTER_CODE: Record<AnalysisLanguage, string> = {
  javascript: `function binarySearch(arr, target) {
  let lo = 0, hi = arr.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
`,
  python: `def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        if arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1
`,
};

export type RunStatus = "idle" | "running" | "completed" | "error";

export interface RunState {
  status: RunStatus;
  analysisId: string | null;
  language: AnalysisLanguage | null;
  title: string | null;
  result: AnalysisResult | null;
  /** A stored analysis whose result can no longer be displayed (its code is still restored). */
  unreadable: boolean;
  error: string | null;
  errorCode: ErrorCode | null;
  /** Epoch ms after which trying again can work (quota windows). */
  retryAt: number | null;
  startedAt: number | null;
}

export const IDLE_RUN: RunState = {
  status: "idle",
  analysisId: null,
  language: null,
  title: null,
  result: null,
  unreadable: false,
  error: null,
  errorCode: null,
  retryAt: null,
  startedAt: null,
};

export interface RunFailure {
  message: string;
  code: ErrorCode | null;
  retryAt: number | null;
}

export interface OpenedAnalysis {
  id: string;
  code: string;
  language: AnalysisLanguage;
  result: AnalysisResult | null;
  title: string | null;
}

/** The saved visualization the editor is bound to. `script` is the text last saved or opened: the baseline for "unsaved changes". */
export interface SavedVisualizationRef {
  id: string;
  title: string;
  script?: string;
}

/** R5: the ForgeCode that produced the script on the canvas. `script` is the exact text it produced, so an edited script is never mistaken for it. */
export interface ForgeMetadata {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  inputs: Record<string, unknown>;
  script: string;
}
/** "forge": recorded by running ForgeCode. "simulated": the AI wrote the script directly (the fallback). */
export type VisualizationMode = "forge" | "simulated";

export interface WorkspaceStore {
  language: AnalysisLanguage;
  codes: Record<AnalysisLanguage, string>;
  run: RunState;
  /** The analysis id that /dashboard/[id] last restored. Unlike run.analysisId it survives new runs. */
  lastOpenedId: string | null;
  /** The history row the person selected (what Share targets on the History tab). */
  selectedAnalysisId: string | null;
  /** When the editor content last changed (epoch ms). Null until the person edits, opens something or a draft is restored. */
  draftAt: number | null;
  /** The saved visualization the editor is bound to (what Share targets on the Visualizer tab). */
  savedVisualization: SavedVisualizationRef | null;
  /** The ForgeCode behind the script on the canvas (null = a manual, opened or simulated script). */
  forge: ForgeMetadata | null;
  visualizationMode: VisualizationMode | null;

  setCode: (code: string) => void;
  restoreDraft: (draft: { language: AnalysisLanguage; codes: Record<AnalysisLanguage, string>; updatedAt: number }) => void;
  setLanguage: (language: AnalysisLanguage) => void;
  openAnalysis: (analysis: OpenedAnalysis) => void;
  startRun: () => void;
  finishRun: (done: Omit<OpenedAnalysis, "code">) => void;
  failRun: (failure: RunFailure) => void;
  resetRun: () => void;
  forgetAnalysis: (id: string) => void;
  selectAnalysis: (id: string | null) => void;
  setSavedVisualization: (v: SavedVisualizationRef | null) => void;
  setForge: (forge: ForgeMetadata | null, mode: VisualizationMode | null) => void;
  reset: () => void;
}

const initial = () => ({
  language: "javascript" as AnalysisLanguage,
  codes: { ...STARTER_CODE },
  run: IDLE_RUN,
  lastOpenedId: null as string | null,
  selectedAnalysisId: null as string | null,
  savedVisualization: null as SavedVisualizationRef | null,
  forge: null as ForgeMetadata | null,
  visualizationMode: null as VisualizationMode | null,
  draftAt: null as number | null,
});

const completed = (a: Omit<OpenedAnalysis, "code">): RunState => ({
  ...IDLE_RUN,
  status: "completed",
  analysisId: a.id,
  language: a.language,
  title: a.title,
  result: a.result,
  unreadable: a.result === null,
});

export const useWorkspace = create<WorkspaceStore>()((set) => ({
  ...initial(),

  setCode: (code) => set((s) => ({ codes: { ...s.codes, [s.language]: code }, draftAt: Date.now() })),
  setLanguage: (language) => set({ language, draftAt: Date.now() }),
  restoreDraft: (d) => set({ language: d.language, codes: { ...d.codes }, draftAt: d.updatedAt }),

  openAnalysis: (a) =>
    set((s) => ({
      language: a.language,
      codes: { ...s.codes, [a.language]: a.code },
      lastOpenedId: a.id,
      draftAt: Date.now(),
      run: completed(a),
    })),

  startRun: () => set((s) => ({ run: { ...IDLE_RUN, status: "running", language: s.language, startedAt: Date.now() } })),
  finishRun: (done) => set({ run: completed(done) }),
  failRun: (failure) =>
    set((s) => ({ run: { ...IDLE_RUN, status: "error", language: s.run.language, error: failure.message, errorCode: failure.code, retryAt: failure.retryAt } })),
  resetRun: () => set({ run: IDLE_RUN }),

  selectAnalysis: (id) => set({ selectedAnalysisId: id }),
  setSavedVisualization: (v) => set({ savedVisualization: v }),
  setForge: (forge, mode) => set({ forge, visualizationMode: mode }),
  forgetAnalysis: (id) =>
    set((s) => {
      const patch: Partial<WorkspaceStore> = {};
      if (s.run.analysisId === id) patch.run = IDLE_RUN;
      if (s.lastOpenedId === id) patch.lastOpenedId = null;
      if (s.selectedAnalysisId === id) patch.selectedAnalysisId = null;
      return patch;
    }),

  reset: () => set(initial()),
}));

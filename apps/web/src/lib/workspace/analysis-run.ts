import type { QueryClient } from "@tanstack/react-query";
import { checkRunnableCode, type AnalysisLanguage, type AnalysisResult } from "@algoforge/contracts";
import { endpoints } from "../api/endpoints";
import { queryKeys } from "../query/keys";
import { failureFrom } from "./failure";
import { useWorkspace } from "./store";

/** Same cosmetic normalization the server uses for its cache: line endings and trailing whitespace do not count as a change. */
const normalize = (code: string): string => code.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n+$/, "");
const keyOf = (language: AnalysisLanguage, code: string): string => `${language}\n${normalize(code)}`;

interface LastAnalysis {
  key: string;
  record: { id: string; language: AnalysisLanguage; result: AnalysisResult; title: string | null };
}
/** The last successful analysis of this tab. Unchanged code shows it again without a request. */
let last: LastAnalysis | null = null;

/** Called when an analysis is deleted, so it can never be shown again from here. */
export function forgetCachedAnalysis(id: string): void {
  if (last?.record.id === id) last = null;
}

/**
 * Runs one analysis for the code and language in the workspace. It lives outside React on purpose:
 * switching dashboard tabs mid-run unmounts the panel, but the run keeps going and the result is
 * waiting in the store when the person comes back.
 *
 * When the code has not changed since the last analysis, nothing is sent: the result is shown again.
 */
export async function runAnalysis(queryClient: QueryClient, source?: { code: string; language: AnalysisLanguage }): Promise<void> {
  const state = useWorkspace.getState();
  if (state.run.status === "running") return;
  // R7: a re-run of a stored analysis brings its own code and language; the editor is then neither read nor changed.
  const language = source?.language ?? state.language;
  const code = source?.code ?? state.codes[language];
  if (code.trim() === "") return;
  const sizeCheck = checkRunnableCode(code);
  if (!sizeCheck.ok) {
    state.startRun({ code, language });
    useWorkspace.getState().failRun({ message: sizeCheck.message, code: null, retryAt: null });
    return;
  }

  const key = keyOf(language, code);
  if (!source) {
    const { run } = state;
    // The report for exactly this code is already on screen.
    if (run.status === "completed" && run.result !== null && run.language !== null && run.code !== null && keyOf(run.language, run.code) === key) return;
    // The report was closed, the code is unchanged: bring it back.
    if (last !== null && last.key === key) {
      state.startRun({ code, language });
      useWorkspace.getState().finishRun({ ...last.record });
      return;
    }
  }

  state.startRun({ code, language });
  try {
    const record = await endpoints.createAnalysis({ code, language });
    useWorkspace.getState().finishRun({ id: record.id, language: record.language, result: record.result, title: record.title });
    if (record.result !== null) last = { key, record: { id: record.id, language: record.language, result: record.result, title: record.title } };
    void queryClient.invalidateQueries({ queryKey: ["analysis", "history"] });
  } catch (error) {
    useWorkspace.getState().failRun(failureFrom(error));
  } finally {
    void queryClient.invalidateQueries({ queryKey: queryKeys.analysisQuota() });
  }
}

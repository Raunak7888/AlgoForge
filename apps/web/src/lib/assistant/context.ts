import type { ExplainContext } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { currentMessages, progressOf } from "@/components/visualizers/engine/selectors";
import { describeStep } from "@/components/visualizers/ui/describe";
import { useWorkspace } from "@/lib/workspace/store";
import { analysisIdFor } from "@/lib/workspace/analysis-actions";
import { recallAlgorithm } from "./algorithmContext";
import { assembleContext, type ContextSources } from "./context-core";

/** Reads the live workspace: editor code and language, the script on the canvas, the step on screen and its narration. */
export function readSources(): ContextSources {
  const ws = useWorkspace.getState();
  const { compiled, transport, scriptText } = visualizer.getState();
  // The store is the single source of truth for the current script text (recallAlgorithm below is unchanged).
  const script = scriptText || null;
  const { position, total } = progressOf(transport);
  const info = describeStep(compiled, transport);
  return {
    language: ws.language,
    code: ws.codes[ws.language],
    script,
    step: position > 0 && total >= position ? { position, total, call: info.call, messages: currentMessages(compiled, transport, true) } : null,
    algorithmSlug: recallAlgorithm(script),
    // Only while the editor still holds exactly the analyzed code: an old analysis is never attached to new code.
    analysisId: analysisIdFor({ code: ws.codes[ws.language], language: ws.language }),
  };
}

export const readAssistantContext = (): ExplainContext => assembleContext(readSources());

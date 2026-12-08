/* Saving the visualization that is on the canvas so it can be shared.
 * The Visualizer tab has no "Save" button of its own: turning the share link on creates the saved copy on demand,
 * and opening the Share dialog brings an existing copy up to date when the inputs (and so the script) changed. */
import { LIMITS, type CreateVisualizationRequest, type UpdateVisualizationRequest } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { endpoints } from "@/lib/api/endpoints";
import { isApiError } from "@/lib/api/errors";
import { SharePrepareError, type ShareTarget } from "@/lib/share/target";
import { useWorkspace } from "./store";

const LANGUAGE_LABEL = { javascript: "JavaScript", python: "Python" } as const;

/** "bubbleSort visualization" from the first function in the code, else "JavaScript visualization". */
export function titleFromCode(code: string, language: keyof typeof LANGUAGE_LABEL): string {
  const name = /\b(?:function|def)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(code)?.[1];
  return (name ? `${name} visualization` : `${LANGUAGE_LABEL[language]} visualization`).slice(0, LIMITS.title.maxChars);
}

/**
 * Makes sure a saved visualization exists for what is on the canvas and returns it as a share target.
 *  - nothing on the canvas: SharePrepareError
 *  - a saved copy with the same script: returned as it is
 *  - a saved copy with an older script (the inputs were changed): updated
 *  - no saved copy (or it was deleted): created
 * The ForgeCode and its inputs travel with it only while they still produced the script on the canvas.
 */
export async function saveVisualizationForShare(): Promise<ShareTarget> {
  const ws = useWorkspace.getState();
  const script = visualizer.getState().scriptText;
  if (script.trim() === "") throw new SharePrepareError("Visualize your code first, then share it.");

  const language = ws.language;
  const code = ws.codes[language] ?? "";
  const forge = ws.forge !== null && ws.forge.script === script ? ws.forge : null;
  const attach = code.trim() !== "" && code.length <= LIMITS.code.maxChars ? { code, language } : {};
  const saved = ws.savedVisualization;

  if (saved && saved.script === script) return { type: "visualization", id: saved.id, title: saved.title };

  if (saved) {
    const patch: UpdateVisualizationRequest = {
      script,
      ...attach,
      forgeCode: forge?.forgeCode ?? null,
      inputSpec: forge?.inputSpec ?? null,
      inputs: forge?.inputs ?? null,
    };
    try {
      const row = await endpoints.updateVisualization(saved.id, patch);
      useWorkspace.getState().setSavedVisualization({ id: row.id, title: row.title, script });
      return { type: "visualization", id: row.id, title: row.title };
    } catch (error) {
      if (!(isApiError(error) && error.status === 404)) throw error;
      useWorkspace.getState().setSavedVisualization(null); // it was deleted elsewhere: save a new one below
    }
  }

  const body: CreateVisualizationRequest = {
    title: titleFromCode(code, language),
    script,
    ...attach,
    ...(forge ? { forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.inputs } : {}),
  };
  const row = await endpoints.createVisualization(body);
  useWorkspace.getState().setSavedVisualization({ id: row.id, title: row.title, script });
  return { type: "visualization", id: row.id, title: row.title };
}

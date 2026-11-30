/* R6-MANAGED: the one debounce timer, and "the script was edited by hand" (detaches the inputs). Kept tiny so ScriptDrawer can import it. */
import { useForge } from "./store";

export const FORGE_DEBOUNCE_MS = 300;

let timer: ReturnType<typeof setTimeout> | null = null;

export function cancelScheduledForge(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

export function scheduleForgeTask(task: () => void, ms: number = FORGE_DEBOUNCE_MS): void {
  cancelScheduledForge();
  timer = setTimeout(() => {
    timer = null;
    task();
  }, ms);
}

/** The script on the canvas no longer comes from the ForgeCode: stop any pending input-driven run and mark it. */
export function markScriptEdited(): void {
  cancelScheduledForge();
  useForge.getState().setMode("manual");
}

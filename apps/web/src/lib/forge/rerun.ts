/* R6-MANAGED: local re-execution of ForgeCode (no API call) and the explicit AI repair.
 * Reuses runForge (R4 sandbox), scriptFromEntries, compileScript and store.loadScriptText (R2). */
import type { StoreApi } from "zustand/vanilla";
import { checkRunnableCode, validateForgeInputs, type ForgeInputSpec } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { visualizer } from "@/components/visualizers/engine/instance";
import type { VisualizerStore } from "@/components/visualizers/engine/store";
import { compileScript } from "@/components/visualizers/script";
import { endpoints } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { useWorkspace } from "@/lib/workspace/store";
import { cancelScheduledForge, FORGE_DEBOUNCE_MS, scheduleForgeTask } from "./detach";
import { disposeForgeHost, runForge } from "./sandbox";
import { useForge, type ForgeInputValues } from "./store";

export type ForgeRunOutcome = { ok: true } | { ok: false; reason: "invalid" | "detached" | "stale" | "failed"; message?: string };

const MAX_ERROR_CHARS = 1_000;
let seq = 0;
let active: number | null = null;

/**
 * Runs the current ForgeCode with the current inputs and puts the result on the canvas. Never calls the API.
 * A newer run replaces an older one (the sandbox frame is rebuilt); a result from an older run, or from a run
 * that was detached by a manual edit, is dropped.
 */
export async function executeForge(store: StoreApi<VisualizerStore> = visualizer): Promise<ForgeRunOutcome> {
  const s = useForge.getState();
  if (s.forgeCode === null || s.mode !== "forge") return { ok: false, reason: "detached" };
  if (!validateForgeInputs(s.inputSpec, s.inputs).ok) return { ok: false, reason: "invalid" };

  if (active !== null) disposeForgeHost(); // cancels the run in flight; its answer is ignored below
  const id = ++seq;
  active = id;
  const { forgeCode, inputSpec, inputs } = s;
  useForge.getState().setStatus("running");

  const run = await runForge({ code: forgeCode, inputs });
  if (id !== seq) return { ok: false, reason: "stale" };
  active = null;

  const now = useForge.getState();
  if (now.mode !== "forge" || now.forgeCode !== forgeCode) {
    useForge.getState().setStatus("idle");
    return { ok: false, reason: "stale" };
  }
  if (!run.ok) {
    useForge.getState().setStatus("error", run.message);
    return { ok: false, reason: "failed", message: run.message };
  }
  const script = scriptFromEntries(run.entries);
  const compiled = compileScript(script);
  if (!compiled.ok) {
    const first = compiled.diagnostics.find((d) => d.severity === "error");
    const message = "The recorded script is invalid" + (first ? ": " + first.message : ".");
    useForge.getState().setStatus("error", message);
    return { ok: false, reason: "failed", message };
  }
  store.getState().loadScriptText(script);
  // The workspace record is what SavedWork saves; it always matches the script on the canvas.
  useWorkspace.getState().setForge({ forgeCode, inputSpec, inputs, script: store.getState().scriptText }, "forge");
  useForge.getState().setStatus("success");
  return { ok: true };
}

/** Debounced (300 ms) run. Invalid inputs and detached state are handled by executeForge. */
export function scheduleForgeRun(store: StoreApi<VisualizerStore> = visualizer, ms: number = FORGE_DEBOUNCE_MS): void {
  scheduleForgeTask(() => {
    void executeForge(store);
  }, ms);
}

/** Opens saved ForgeCode: restores it with its inputs and runs it again. */
export function restoreForge(stored: { forgeCode: string; inputSpec: ForgeInputSpec; inputs: ForgeInputValues }, store: StoreApi<VisualizerStore> = visualizer): Promise<ForgeRunOutcome> {
  cancelScheduledForge();
  useForge.getState().setGenerated(stored.forgeCode, stored.inputSpec, stored.inputs);
  return executeForge(store);
}

function readEditor() {
  const { language, codes } = useWorkspace.getState();
  return { code: codes[language] ?? "", language };
}

/**
 * The explicit "Fix with AI": ONE generate-forge request with `previous`, charged to the visualize quota.
 * On any failure the original ForgeCode, specification, inputs and error stay exactly as they were.
 */
export async function repairForge(store: StoreApi<VisualizerStore> = visualizer): Promise<{ ok: true } | { ok: false; message: string }> {
  const before = useForge.getState();
  if (before.forgeCode === null || before.mode !== "forge" || before.status === "running") return { ok: false, message: "There is nothing to repair right now." };
  const { code, language } = readEditor();
  const check = checkRunnableCode(code);
  if (!check.ok) return { ok: false, message: check.message };

  const snapshot = { forgeCode: before.forgeCode, inputSpec: before.inputSpec, inputs: before.inputs, defaults: before.defaults, status: before.status, error: before.error };
  const error = (before.error ?? "The ForgeCode failed to run.").slice(0, MAX_ERROR_CHARS);
  cancelScheduledForge();

  let repaired;
  try {
    repaired = await endpoints.generateForge({ code, language, previous: { forgeCode: before.forgeCode, error } });
  } catch (e) {
    return { ok: false, message: errorMessage(e) };
  }
  if (useForge.getState().mode !== "forge") return { ok: false, message: "The script was edited by hand while the repair ran, so it was not applied." };

  useForge.getState().setGenerated(repaired.forgeCode, repaired.inputSpec, repaired.inputs);
  // Keep the person's own inputs when the repaired specification still accepts them.
  if (validateForgeInputs(repaired.inputSpec, snapshot.inputs).ok) useForge.getState().setInputs(snapshot.inputs, "program");

  const outcome = await executeForge(store);
  if (outcome.ok) return { ok: true };
  useForge.setState(snapshot); // mode is left alone: a manual edit made meanwhile must stay manual
  return { ok: false, message: outcome.reason === "failed" ? `The repaired code also failed to run: ${outcome.message ?? "unknown error"}` : "The repair was interrupted." };
}

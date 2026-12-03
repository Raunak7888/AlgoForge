/* R10-MANAGED: running a library algorithm's ForgeCode with the visitor's inputs, for ONE embedded player.
 * It reuses the R4 sandbox (runForge), validateForgeInputs, scriptFromEntries, compileScript and store.loadScriptText.
 * It has its own Forge state and its own debounce timer, so it never touches the dashboard's state, and it never calls the API:
 * no AI request is possible from here, and there is no repair. Nothing is executed until the visitor changes an input or presses Run. */
import type { StoreApi } from "zustand/vanilla";
import { validateForgeInputs, type ForgeInputSpec } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import type { VisualizerStore } from "@/components/visualizers/engine/store";
import { compileScript } from "@/components/visualizers/script";
import { runForge } from "./sandbox";
import { createForgeStore, type ForgeStore } from "./store";

export const LIBRARY_DEBOUNCE_MS = 300;

export interface LibraryForgeSource {
  forgeCode: string;
  inputSpec: ForgeInputSpec;
  defaultInputs: Record<string, unknown>;
}

export interface LibraryForge {
  forge: ForgeStore;
  run(): Promise<void>;
  schedule(): void;
  dispose(): void;
}

export function createLibraryForge(store: StoreApi<VisualizerStore>, source: LibraryForgeSource): LibraryForge {
  const forge = createForgeStore();
  forge.getState().setGenerated(source.forgeCode, source.inputSpec, source.defaultInputs);

  let seq = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };

  async function run(): Promise<void> {
    clear();
    const s = forge.getState();
    if (s.forgeCode === null || s.mode !== "forge") return;
    if (!validateForgeInputs(s.inputSpec, s.inputs).ok) return; // the panel shows the field errors
    const id = ++seq;
    forge.getState().setStatus("running");
    const result = await runForge({ code: s.forgeCode, inputs: s.inputs });
    if (id !== seq) return; // a newer run (or dispose) replaced this one
    if (!result.ok) {
      forge.getState().setStatus("error", result.message);
      return;
    }
    const script = scriptFromEntries(result.entries);
    const compiled = compileScript(script);
    if (!compiled.ok) {
      const first = compiled.diagnostics.find((d) => d.severity === "error");
      forge.getState().setStatus("error", `The recorded script is invalid${first ? `: ${first.message}` : "."}`);
      return;
    }
    store.getState().loadScriptText(script);
    forge.getState().setStatus("success");
  }

  return {
    forge,
    run,
    schedule() {
      clear();
      timer = setTimeout(() => {
        timer = null;
        void run();
      }, LIBRARY_DEBOUNCE_MS);
    },
    dispose() {
      clear();
      seq += 1; // a run still in flight is ignored
    },
  };
}

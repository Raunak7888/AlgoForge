/* R6-MANAGED (R10-MANAGED: a store factory, so a library player can have its own Forge state; `useForge` is the unchanged dashboard store).
 * Live ForgeCode state for the visualizer. Pure state: no React components, no network.
 * The workspace store keeps the record of the last SUCCESSFUL run (what SavedWork saves); this store is what the panel edits. */
import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { ForgeInputSpec } from "@algoforge/contracts";

/** forge = recorded by running ForgeCode; simulated = the AI wrote the script (legacy path); manual = edited by hand. */
export type ForgeMode = "forge" | "simulated" | "manual";
export type ForgeStatus = "idle" | "running" | "success" | "error";
export type ForgeInputValues = Record<string, unknown>;

export interface ForgeState {
  forgeCode: string | null;
  inputSpec: ForgeInputSpec;
  inputs: ForgeInputValues;
  /** The inputs the AI generated: "Reset to defaults" returns to these. */
  defaults: ForgeInputValues;
  mode: ForgeMode;
  status: ForgeStatus;
  error: string | null;
  /** Bumped when values change from outside the fields (generate, open, random, reset) so the fields re-read them. */
  revision: number;

  setGenerated: (forgeCode: string, inputSpec: ForgeInputSpec, inputs: ForgeInputValues, mode?: ForgeMode) => void;
  setInputs: (inputs: ForgeInputValues, source?: "user" | "program") => void;
  setMode: (mode: ForgeMode) => void;
  setStatus: (status: ForgeStatus, error?: string | null) => void;
  reset: () => void;
}

const initial = () => ({
  forgeCode: null as string | null,
  inputSpec: [] as ForgeInputSpec,
  inputs: {} as ForgeInputValues,
  defaults: {} as ForgeInputValues,
  mode: "manual" as ForgeMode,
  status: "idle" as ForgeStatus,
  error: null as string | null,
  revision: 0,
});

type SetState = (partial: Partial<ForgeState> | ((state: ForgeState) => Partial<ForgeState>)) => void;

const build = (set: SetState): ForgeState => ({
  ...initial(),
  setGenerated: (forgeCode, inputSpec, inputs, mode = "forge") =>
    set((s) => ({ forgeCode, inputSpec, inputs: { ...inputs }, defaults: { ...inputs }, mode, status: "idle", error: null, revision: s.revision + 1 })),
  setInputs: (inputs, source = "user") => set((s) => ({ inputs: { ...inputs }, revision: source === "program" ? s.revision + 1 : s.revision })),
  setMode: (mode) => set({ mode }),
  setStatus: (status, error = null) => set({ status, error: status === "error" ? error : null }),
  reset: () => set((s) => ({ ...initial(), revision: s.revision + 1 })),
});

export type ForgeStore = UseBoundStore<StoreApi<ForgeState>>;

/** A new, independent Forge state (used by library players). */
export const createForgeStore = (): ForgeStore => create<ForgeState>()((set) => build(set));

/** The dashboard's Forge state. */
export const useForge: ForgeStore = createForgeStore();

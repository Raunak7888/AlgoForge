/* R10-MANAGED: the library runner is local, isolated and cancellable, and never calls the API. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ runForge: vi.fn(), generate: vi.fn() }));
vi.mock("./sandbox", () => ({ runForge: m.runForge }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateForge: m.generate } }));

import type { ForgeInputSpec } from "@algoforge/contracts";
import { scriptFromEntries, type ForgeEntry } from "@algoforge/visualizer-core";
import { createVisualizer } from "@/components/visualizers/engine/store";
import { createLibraryForge, LIBRARY_DEBOUNCE_MS } from "./library";
import { useForge } from "./store";

const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: 0, max: 99, default: [3, 1, 2] }];
const SOURCE = { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } };
const entries = (arr: number[]): ForgeEntry[] => [{ step: 1, id: "A", ds: "array", op: "initialize", values: arr }];
const ok = (arr: number[]) => ({ ok: true as const, entries: entries(arr), stepCount: 1 });

describe("createLibraryForge", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useForge.getState().reset();
  });
  afterEach(() => vi.useRealTimers());

  it("starts from the defaults and executes nothing by itself", () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    expect(lib.forge.getState()).toMatchObject({ forgeCode: SOURCE.forgeCode, inputs: { arr: [3, 1, 2] }, mode: "forge", status: "idle" });
    expect(m.runForge).not.toHaveBeenCalled();
    expect(store.getState().scriptText).toBe("");
  });
  it("runs locally with the current inputs, loads the script, and never calls the API", async () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    lib.forge.getState().setInputs({ arr: [9, 8] });
    m.runForge.mockResolvedValue(ok([9, 8]));
    await lib.run();
    expect(m.runForge).toHaveBeenCalledWith({ code: SOURCE.forgeCode, inputs: { arr: [9, 8] } });
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([9, 8])));
    expect(lib.forge.getState().status).toBe("success");
    expect(m.generate).not.toHaveBeenCalled();
  });
  it("does not run invalid inputs", async () => {
    const lib = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    lib.forge.getState().setInputs({ arr: [999] });
    await lib.run();
    expect(m.runForge).not.toHaveBeenCalled();
  });
  it("shows a sandbox error or timeout and keeps the current script", async () => {
    const store = createVisualizer({ persist: false });
    store.getState().loadScriptText(scriptFromEntries(entries([1])));
    const before = store.getState().scriptText;
    const lib = createLibraryForge(store, SOURCE);
    m.runForge.mockResolvedValue({ ok: false, code: "timeout", message: "Timed out after 3000 ms." });
    await lib.run();
    expect(lib.forge.getState()).toMatchObject({ status: "error", error: "Timed out after 3000 ms." });
    expect(store.getState().scriptText).toBe(before);
  });
  it("a newer run replaces an older one", async () => {
    const store = createVisualizer({ persist: false });
    const lib = createLibraryForge(store, SOURCE);
    let resolveFirst: (v: unknown) => void = () => undefined;
    m.runForge.mockImplementationOnce(() => new Promise((res) => (resolveFirst = res)));
    m.runForge.mockResolvedValueOnce(ok([7, 7]));
    const first = lib.run();
    const second = lib.run();
    await second;
    resolveFirst(ok([3, 1, 2]));
    await first;
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([7, 7])));
  });
  it("debounces scheduled runs and dispose cancels them", async () => {
    vi.useFakeTimers();
    const lib = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    m.runForge.mockResolvedValue(ok([3, 1, 2]));
    lib.schedule();
    lib.schedule();
    await vi.advanceTimersByTimeAsync(LIBRARY_DEBOUNCE_MS - 1);
    expect(m.runForge).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(m.runForge).toHaveBeenCalledTimes(1);
    lib.schedule();
    lib.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.runForge).toHaveBeenCalledTimes(1);
  });
  it("is isolated from the dashboard's Forge state and from other players", () => {
    const a = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    const b = createLibraryForge(createVisualizer({ persist: false }), SOURCE);
    a.forge.getState().setInputs({ arr: [5] });
    expect(b.forge.getState().inputs).toEqual({ arr: [3, 1, 2] });
    expect(useForge.getState().forgeCode).toBeNull();
  });
});

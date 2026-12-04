/* R7-MANAGED: visualizing the code of an analysis report. Uses the R5 ForgeCode flow; no simulated fallback; one request at a time. */
import { act, renderHook } from "@testing-library/react";
import type { StoreApi } from "zustand/vanilla";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { ApiError } from "@/lib/api/errors";
import { useForge } from "@/lib/forge/store";
import { useWorkspace } from "@/lib/workspace/store";
import type { VisualizerStore } from "../../components/visualizers/engine";

const m = vi.hoisted(() => ({ generate: vi.fn(), generateForge: vi.fn(), runForge: vi.fn(), compile: vi.fn(), openLogin: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "authed", openLoginModal: m.openLogin }) }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateVisualization: m.generate, generateForge: m.generateForge } }));
vi.mock("@/lib/forge/sandbox", () => ({ runForge: m.runForge }));
vi.mock("../../components/visualizers/engine/instance", () => ({ visualizer: {} }));
vi.mock("../../components/visualizers/script", () => ({ compileScript: m.compile }));

import { useVisualize } from "./VisualizerApi";

const ENTRIES = [{ step: 1, id: "A", ds: "array", op: "initialize", values: [1] }];
const FORGE = {
  forgeCode: 'viz.array("A", inputs.arr);',
  inputSpec: [{ kind: "intArray" as const, name: "arr", label: "Array", minLength: 1, maxLength: 6, min: 0, max: 9, default: [1] }],
  inputs: { arr: [1] },
  cached: false,
};
const SOURCE = { code: "def f(): pass", language: "python" as const };

function fakeStore() {
  const loadScriptText = vi.fn();
  return { store: { getState: () => ({ loadScriptText }) } as unknown as StoreApi<VisualizerStore>, loadScriptText };
}

describe("useVisualize().visualizeCode", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useWorkspace.getState().reset();
    useForge.getState().reset();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    m.compile.mockReturnValue({ ok: true, diagnostics: [], frames: [] });
    m.runForge.mockResolvedValue({ ok: true, entries: ENTRIES, stepCount: 1 });
    m.generateForge.mockResolvedValue(FORGE);
  });

  it("generates from the given code and language, not from the editor, and keeps the R6 input state working", async () => {
    useWorkspace.getState().setCode("editor text that is not analyzed");
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
      await result.current.visualizeCode(SOURCE);
    });
    expect(m.generateForge).toHaveBeenCalledTimes(1);
    expect(m.generateForge.mock.calls[0][0]).toEqual({ code: SOURCE.code, language: "python" });
    expect(loadScriptText).toHaveBeenCalledWith(scriptFromEntries(ENTRIES));
    expect(useForge.getState()).toMatchObject({ forgeCode: FORGE.forgeCode, mode: "forge", inputs: FORGE.inputs });
    expect(useWorkspace.getState().visualizationMode).toBe("forge");
  });
  it("a ForgeCode generation failure shows an error and never tries the simulated path", async () => {
    m.generateForge.mockRejectedValue(new ApiError({ status: 502, code: "AI_INVALID_OUTPUT", message: "bad" }));
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
      await result.current.visualizeCode(SOURCE);
    });
    expect(m.generate).not.toHaveBeenCalled();
    expect(loadScriptText).not.toHaveBeenCalled();
    expect(result.current.error).toBeTruthy();
  });
  it("a ForgeCode run failure shows an error and never tries the simulated path", async () => {
    m.runForge.mockResolvedValue({ ok: false, code: "runtime", message: "boom" });
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
      await result.current.visualizeCode(SOURCE);
    });
    expect(m.generate).not.toHaveBeenCalled();
    expect(loadScriptText).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/boom/);
  });
  it("repeated calls while one is running make a single request", async () => {
    let release: (value: unknown) => void = () => undefined;
    m.generateForge.mockImplementation(() => new Promise((resolve) => (release = resolve)));
    const { store } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.visualizeCode(SOURCE);
      void result.current.visualizeCode(SOURCE);
      void result.current.visualizeCode(SOURCE);
    });
    expect(m.generateForge).toHaveBeenCalledTimes(1);
    await act(async () => {
      release(FORGE);
      await first;
    });
  });
});

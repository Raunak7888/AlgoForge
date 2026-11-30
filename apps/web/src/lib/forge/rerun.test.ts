/* R6-MANAGED: local re-execution, cancellation, detachment and the explicit repair. No API request for ordinary runs. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ runForge: vi.fn(), dispose: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/forge/sandbox", () => ({ runForge: m.runForge, disposeForgeHost: m.dispose }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateForge: m.generate } }));
vi.mock("@/components/visualizers/engine/instance", () => ({ visualizer: {} }));

import { scriptFromEntries, type ForgeEntry } from "@algoforge/visualizer-core";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { createVisualizer } from "@/components/visualizers/engine/store";
import { useWorkspace } from "@/lib/workspace/store";
import { cancelScheduledForge, markScriptEdited } from "./detach";
import { executeForge, repairForge, restoreForge, scheduleForgeRun } from "./rerun";
import { useForge } from "./store";

const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: -9, max: 99, default: [3, 1, 2] }];
const CODE = 'viz.array("A", inputs.arr);';
const entries = (arr: number[]): ForgeEntry[] => [{ step: 1, id: "A", ds: "array", op: "initialize", values: arr }];
const ok = (arr: number[]) => ({ ok: true as const, entries: entries(arr), stepCount: 1 });

function fresh() {
  cancelScheduledForge();
  useForge.getState().reset();
  useWorkspace.getState().reset();
  useForge.getState().setGenerated(CODE, SPEC, { arr: [3, 1, 2] });
  return createVisualizer({ persist: false });
}

describe("executeForge", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.useRealTimers());

  it("runs the existing ForgeCode locally, loads the script, and never calls the API", async () => {
    const store = fresh();
    m.runForge.mockResolvedValue(ok([3, 1, 2]));
    expect(await executeForge(store)).toEqual({ ok: true });
    expect(m.runForge).toHaveBeenCalledWith({ code: CODE, inputs: { arr: [3, 1, 2] } });
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([3, 1, 2])));
    expect(useForge.getState().status).toBe("success");
    expect(useWorkspace.getState().forge).toMatchObject({ forgeCode: CODE, inputs: { arr: [3, 1, 2] }, script: store.getState().scriptText });
    expect(m.generate).not.toHaveBeenCalled();
  });
  it("blocks invalid inputs", async () => {
    const store = fresh();
    useForge.getState().setInputs({ arr: [999] });
    expect(await executeForge(store)).toEqual({ ok: false, reason: "invalid" });
    expect(m.runForge).not.toHaveBeenCalled();
  });
  it("reports an execution error and keeps the canvas", async () => {
    const store = fresh();
    m.runForge.mockResolvedValue({ ok: false, code: "runtime", message: "boom" });
    expect(await executeForge(store)).toMatchObject({ ok: false, reason: "failed", message: "boom" });
    expect(useForge.getState()).toMatchObject({ status: "error", error: "boom", forgeCode: CODE });
    expect(store.getState().scriptText).toBe("");
  });
  it("does nothing when detached (manual mode)", async () => {
    const store = fresh();
    useForge.getState().setMode("manual");
    expect(await executeForge(store)).toEqual({ ok: false, reason: "detached" });
    expect(m.runForge).not.toHaveBeenCalled();
  });
  it("debounces scheduled runs by 300 ms", async () => {
    vi.useFakeTimers();
    const store = fresh();
    m.runForge.mockResolvedValue(ok([3, 1, 2]));
    scheduleForgeRun(store);
    scheduleForgeRun(store);
    await vi.advanceTimersByTimeAsync(299);
    expect(m.runForge).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(m.runForge).toHaveBeenCalledTimes(1);
  });
  it("a newer run cancels the older one and the older result never overwrites it", async () => {
    const store = fresh();
    let resolveFirst: (v: unknown) => void = () => undefined;
    m.runForge.mockImplementationOnce(() => new Promise((res) => (resolveFirst = res)));
    m.runForge.mockResolvedValueOnce(ok([9, 9]));
    const first = executeForge(store);
    useForge.getState().setInputs({ arr: [9, 9] });
    const second = executeForge(store);
    expect(m.dispose).toHaveBeenCalledTimes(1);
    expect(await second).toEqual({ ok: true });
    resolveFirst(ok([3, 1, 2]));
    expect(await first).toEqual({ ok: false, reason: "stale" });
    expect(store.getState().scriptText).toBe(scriptFromEntries(entries([9, 9])));
  });
  it("a manual edit during a run discards its result", async () => {
    const store = fresh();
    let resolveRun: (v: unknown) => void = () => undefined;
    m.runForge.mockImplementationOnce(() => new Promise((res) => (resolveRun = res)));
    const run = executeForge(store);
    markScriptEdited();
    resolveRun(ok([3, 1, 2]));
    expect(await run).toEqual({ ok: false, reason: "stale" });
    expect(store.getState().scriptText).toBe("");
    expect(useForge.getState()).toMatchObject({ mode: "manual", status: "idle" });
  });
  it("a manual edit cancels a pending debounced run", async () => {
    vi.useFakeTimers();
    const store = fresh();
    scheduleForgeRun(store);
    markScriptEdited();
    await vi.advanceTimersByTimeAsync(1000);
    expect(m.runForge).not.toHaveBeenCalled();
    expect(useForge.getState().mode).toBe("manual");
  });
  it("restoreForge restores the saved inputs and runs them", async () => {
    const store = fresh();
    m.runForge.mockResolvedValue(ok([7, 8]));
    await restoreForge({ forgeCode: CODE, inputSpec: SPEC, inputs: { arr: [7, 8] } }, store);
    expect(m.runForge).toHaveBeenCalledWith({ code: CODE, inputs: { arr: [7, 8] } });
    expect(useForge.getState()).toMatchObject({ mode: "forge", inputs: { arr: [7, 8] }, status: "success" });
    expect(m.generate).not.toHaveBeenCalled();
  });
});

describe("repairForge", () => {
  const repaired = { forgeCode: 'viz.array("A", inputs.arr); /* fixed */', inputSpec: SPEC, inputs: { arr: [3, 1, 2] }, cached: false };
  beforeEach(() => vi.resetAllMocks());

  function failedState() {
    const store = fresh();
    useForge.getState().setStatus("error", "boom");
    return store;
  }
  it("sends ONE generate-forge request with previous, then runs the repaired code", async () => {
    const store = failedState();
    m.generate.mockResolvedValue(repaired);
    m.runForge.mockResolvedValue(ok([3, 1, 2]));
    expect(await repairForge(store)).toEqual({ ok: true });
    expect(m.generate).toHaveBeenCalledTimes(1);
    expect(m.generate.mock.calls[0][0]).toMatchObject({ previous: { forgeCode: CODE, error: "boom" } });
    expect(useForge.getState()).toMatchObject({ forgeCode: repaired.forgeCode, status: "success" });
    expect(store.getState().scriptText).not.toBe("");
  });
  it("keeps the person's inputs when the repaired spec accepts them", async () => {
    const store = failedState();
    useForge.getState().setInputs({ arr: [5, 4] });
    m.generate.mockResolvedValue(repaired);
    m.runForge.mockResolvedValue(ok([5, 4]));
    await repairForge(store);
    expect(m.runForge).toHaveBeenCalledWith({ code: repaired.forgeCode, inputs: { arr: [5, 4] } });
  });
  it("restores the original code, inputs and error when the repaired code also fails", async () => {
    const store = failedState();
    m.generate.mockResolvedValue(repaired);
    m.runForge.mockResolvedValue({ ok: false, code: "runtime", message: "bad again" });
    const r = await repairForge(store);
    expect(r).toMatchObject({ ok: false });
    expect(r.ok ? "" : r.message).toContain("bad again");
    expect(useForge.getState()).toMatchObject({ forgeCode: CODE, inputs: { arr: [3, 1, 2] }, status: "error", error: "boom", mode: "forge" });
    expect(m.generate).toHaveBeenCalledTimes(1);
  });
  it("keeps everything when the request fails", async () => {
    const store = failedState();
    m.generate.mockRejectedValue(new Error("down"));
    expect((await repairForge(store)).ok).toBe(false);
    expect(useForge.getState()).toMatchObject({ forgeCode: CODE, status: "error", error: "boom" });
    expect(m.runForge).not.toHaveBeenCalled();
  });
  it("refuses to run without ForgeCode and does not call the API", async () => {
    const store = createVisualizer({ persist: false });
    useForge.getState().reset();
    expect((await repairForge(store)).ok).toBe(false);
    expect(m.generate).not.toHaveBeenCalled();
  });
});

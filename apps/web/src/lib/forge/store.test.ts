/* R6-MANAGED: the live Forge store. */
import { beforeEach, describe, expect, it } from "vitest";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { useForge } from "./store";

const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: -9, max: 99, default: [3, 1, 2] }];

describe("useForge", () => {
  beforeEach(() => useForge.getState().reset());

  it("starts empty and manual", () => {
    const s = useForge.getState();
    expect(s).toMatchObject({ forgeCode: null, inputSpec: [], inputs: {}, mode: "manual", status: "idle", error: null });
  });
  it("setGenerated initializes everything, keeps defaults, copies the inputs", () => {
    const inputs = { arr: [3, 1, 2] };
    useForge.getState().setGenerated("code", SPEC, inputs);
    const s = useForge.getState();
    expect(s).toMatchObject({ forgeCode: "code", inputSpec: SPEC, inputs, defaults: inputs, mode: "forge", status: "idle" });
    expect(s.inputs).not.toBe(inputs);
    expect(s.defaults).not.toBe(s.inputs);
  });
  it("setInputs updates values immutably; only program changes bump the revision", () => {
    useForge.getState().setGenerated("code", SPEC, { arr: [1] });
    const before = useForge.getState();
    useForge.getState().setInputs({ arr: [9] });
    expect(useForge.getState().inputs).toEqual({ arr: [9] });
    expect(useForge.getState().defaults).toEqual({ arr: [1] });
    expect(useForge.getState().revision).toBe(before.revision);
    useForge.getState().setInputs({ arr: [8] }, "program");
    expect(useForge.getState().revision).toBe(before.revision + 1);
  });
  it("reset clears the generated state", () => {
    useForge.getState().setGenerated("code", SPEC, { arr: [1] });
    useForge.getState().setStatus("error", "boom");
    useForge.getState().reset();
    expect(useForge.getState()).toMatchObject({ forgeCode: null, inputs: {}, defaults: {}, status: "idle", error: null, mode: "manual" });
  });
  it("setMode changes the mode; the error is kept only with the error status", () => {
    useForge.getState().setGenerated("code", SPEC, { arr: [1] });
    useForge.getState().setMode("manual");
    expect(useForge.getState().mode).toBe("manual");
    useForge.getState().setStatus("error", "boom");
    expect(useForge.getState().error).toBe("boom");
    useForge.getState().setStatus("success");
    expect(useForge.getState().error).toBeNull();
  });
});

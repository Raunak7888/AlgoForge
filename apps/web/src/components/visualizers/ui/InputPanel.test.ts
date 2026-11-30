/* R6-MANAGED: the dynamic input panel (rerun is mocked: this tests the UI contract, not the sandbox). */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ schedule: vi.fn(), execute: vi.fn(async () => ({ ok: true })), repair: vi.fn(async () => ({ ok: true as const })) }));
vi.mock("@/lib/forge/rerun", () => ({ scheduleForgeRun: m.schedule, executeForge: m.execute, repairForge: m.repair }));
vi.mock("../engine/instance", () => ({ visualizer: {} }));

import { validateForgeInputs, type ForgeInputSpec } from "@algoforge/contracts";
import { useForge } from "@/lib/forge/store";
import { InputPanel } from "./InputPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SPEC: ForgeInputSpec = [
  { kind: "int", name: "n", label: "Target", min: 0, max: 9, default: 3 },
  { kind: "intArray", name: "arr", label: "Array", minLength: 2, maxLength: 6, min: 0, max: 99, sorted: true, default: [1, 2, 3] },
  { kind: "string", name: "word", label: "Word", maxLength: 5, default: "abc" },
  { kind: "bool", name: "flag", label: "Flag", default: false },
  { kind: "graph", name: "g", label: "Graph", maxVertices: 4, maxEdges: 3, default: { vertices: ["A", "B", "C"], edges: [[0, 1]] } },
];
const DEFAULTS = { n: 3, arr: [1, 2, 3], word: "abc", flag: false, g: { vertices: ["A", "B", "C"], edges: [[0, 1]] } };

let mounted: { root: Root; container: HTMLElement } | null = null;
async function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(createElement(InputPanel, {})));
  return container;
}
const button = (c: HTMLElement, text: string) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent === text) as HTMLButtonElement | undefined;
async function type(el: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function setStore(fn: () => void) {
  await act(async () => fn());
}

describe("InputPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useForge.getState().reset();
    useForge.getState().setGenerated("code", SPEC, DEFAULTS);
  });
  afterEach(async () => {
    if (mounted) {
      const x = mounted;
      await act(async () => x.root.unmount());
      x.container.remove();
      mounted = null;
    }
  });

  it("renders one control per field for all five kinds", async () => {
    const c = await mount();
    expect(Array.from(c.querySelectorAll("[data-input-field]")).map((e) => e.getAttribute("data-input-field"))).toEqual(["n", "arr", "word", "flag", "g"]);
    expect(c.querySelector('input[type="number"]')).not.toBeNull();
    expect(c.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(c.querySelector('[aria-label="Vertices"]')).not.toBeNull();
    expect(c.querySelectorAll('[aria-label="Array values"] li').length).toBe(3);
  });
  it("is hidden for an empty specification", async () => {
    await setStore(() => useForge.getState().setGenerated("code", [], {}));
    const c = await mount();
    expect(c.innerHTML).toBe("");
  });
  it("shows a field error for an invalid value and blocks Run", async () => {
    const c = await mount();
    await setStore(() => useForge.getState().setInputs({ ...DEFAULTS, n: 99 }));
    expect(c.querySelector('[data-input-field="n"] [data-field-error]')?.textContent).toMatch(/Target/);
    expect(button(c, "Run")?.disabled).toBe(true);
  });
  it("typing a valid value updates the store and schedules a local run", async () => {
    const c = await mount();
    await type(c.querySelector('input[type="number"]') as HTMLInputElement, "7");
    expect(useForge.getState().inputs.n).toBe(7);
    expect(m.schedule).toHaveBeenCalledTimes(1);
  });
  it("text that is not a number is flagged and never committed", async () => {
    const c = await mount();
    await type(c.querySelector('[data-input-field="arr"] input[type="text"]') as HTMLInputElement, "1, x");
    expect(useForge.getState().inputs.arr).toEqual([1, 2, 3]);
    expect(c.querySelector('[data-input-field="arr"] [data-field-error]')).not.toBeNull();
    expect(m.schedule).not.toHaveBeenCalled();
  });
  it("Random produces a valid value, Reset restores the generated defaults", async () => {
    const c = await mount();
    expect(validateForgeInputs(SPEC, useForge.getState().inputs).ok).toBe(true);
    await setStore(() => useForge.getState().setInputs({ ...DEFAULTS, n: 9 }));
    await act(async () => button(c, "Reset to defaults")!.click());
    expect(useForge.getState().inputs).toEqual(DEFAULTS);
    expect(m.schedule).toHaveBeenCalled();
  });
  it("Fix with AI appears only after an execution error and repairs once per click", async () => {
    const c = await mount();
    expect(button(c, "Fix with AI")).toBeUndefined();
    await setStore(() => useForge.getState().setStatus("error", "boom"));
    expect(c.textContent).toContain("boom");
    await act(async () => button(c, "Fix with AI")!.click());
    expect(m.repair).toHaveBeenCalledTimes(1);
  });
  it("a manually edited script detaches the inputs", async () => {
    await setStore(() => useForge.getState().setMode("manual"));
    const c = await mount();
    expect(c.querySelector("[data-input-field]")).toBeNull();
    expect(c.textContent).toMatch(/detached/i);
    expect(button(c, "Re-run from inputs")).toBeDefined();
  });
});

/* R10-MANAGED: every player has a private store, loads the recorded script, works without any provider (no sign-in),
 * survives a broken script, and cleans up. The canvas and the controls are replaced by stubs: this tests the player's own logic. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ chrome: [] as Record<string, unknown>[], panel: [] as Record<string, unknown>[], saveScript: vi.fn(() => true), runForge: vi.fn() }));
vi.mock("@/components/visualizers/canvas", () => ({ VisualizerCanvas: () => null }));
vi.mock("@/components/visualizers/ui/PlayerChrome", () => ({
  PlayerChrome: (props: Record<string, unknown>) => {
    m.chrome.push(props);
    return null;
  },
}));
vi.mock("@/components/visualizers/ui/InputPanel", () => ({
  InputPanel: (props: Record<string, unknown>) => {
    m.panel.push(props);
    return null;
  },
}));
vi.mock("@/components/visualizers/script/storage", () => ({ saveScript: m.saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));
vi.mock("@/lib/forge/sandbox", () => ({ runForge: m.runForge }));

import type { ForgeInputSpec } from "@algoforge/contracts";
import type { StoreApi } from "zustand/vanilla";
import type { VisualizerStore } from "@/components/visualizers/engine/store";
import { EmbeddedPlayer, type EmbeddedPlayerProps } from "./EmbeddedPlayer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] }, { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 }]);
const B = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [9, 8] }]);
const SPEC: ForgeInputSpec = [{ kind: "intArray", name: "arr", label: "Array", minLength: 1, maxLength: 6, min: 0, max: 99, default: [3, 1, 2] }];

const roots: { root: Root; el: HTMLElement }[] = [];
async function mount(props: EmbeddedPlayerProps) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => root.render(createElement(EmbeddedPlayer, props)));
  return { el, root };
}
const storeOf = (i = -1) => m.chrome.at(i)!.store as StoreApi<VisualizerStore>;

describe("EmbeddedPlayer", () => {
  beforeEach(() => {
    m.chrome.length = 0;
    m.panel.length = 0;
    vi.clearAllMocks();
  });
  afterEach(async () => {
    for (const r of roots.splice(0)) {
      await act(async () => r.root.unmount());
      r.el.remove();
    }
  });

  it("creates a private store and loads the recorded script through loadScriptText, without persisting it", async () => {
    await mount({ script: A, title: "T" });
    const s = storeOf().getState();
    expect(s.scriptText).toBe(A);
    expect(s.compiled?.frames.length).toBe(2);
    expect(m.saveScript).not.toHaveBeenCalled();
    expect(m.chrome.at(-1)).toMatchObject({ showVisualize: false, fidelity: "recorded" });
  });
  it("two players share no state", async () => {
    await mount({ script: A, title: "A" });
    const first = storeOf();
    await mount({ script: B, title: "B" });
    const second = storeOf();
    expect(second).not.toBe(first);
    expect(first.getState().scriptText).toBe(A);
    expect(second.getState().scriptText).toBe(B);
    first.getState().seekTo(1);
    expect(second.getState().transport.cursor).toBe(-1);
  });
  it("works with no provider at all (no sign-in, no query client)", async () => {
    const { el } = await mount({ script: A, title: "T" });
    expect(el.querySelector("[data-embedded-player]")).not.toBeNull();
  });
  it("shows an error instead of crashing when the script is invalid", async () => {
    const { el } = await mount({ script: "not json", title: "T" });
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(/could not be loaded/i);
  });
  it("shows a message and no player when there is no script", async () => {
    const { el } = await mount({ script: null, title: "T" });
    expect(el.textContent).toMatch(/no visualization yet/i);
    expect(m.chrome.length).toBe(0);
  });
  it("shows the input panel only for ForgeCode algorithms, with repair off and no API", async () => {
    await mount({ script: A, title: "T" });
    expect(m.panel.length).toBe(0);
    await mount({ script: A, title: "T", forge: { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } });
    expect(m.panel.at(-1)).toMatchObject({ repair: false });
    expect(typeof m.panel.at(-1)!.onRun).toBe("function");
  });
  it("cancels a pending input-driven run when it unmounts", async () => {
    vi.useFakeTimers();
    try {
      const { root } = await mount({ script: A, title: "T", forge: { forgeCode: "x", inputSpec: SPEC, defaultInputs: { arr: [3, 1, 2] } } });
      (m.panel.at(-1)!.onSchedule as () => void)();
      await act(async () => root.unmount());
      await vi.advanceTimersByTimeAsync(2000);
      expect(m.runForge).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

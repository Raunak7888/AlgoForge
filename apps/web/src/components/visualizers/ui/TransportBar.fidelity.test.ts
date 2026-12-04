/* R6-MANAGED: the fidelity badge next to the transport controls. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/workspace/VisualizerApi", () => ({ useVisualize: () => ({ visualize: vi.fn(), loading: false, error: null }) }));
vi.mock("@/lib/auth", () => ({ useFeatureState: () => "ready" }));

import { useForge } from "@/lib/forge/store";
import { createVisualizer } from "../engine/store";
import { TransportBar, type TransportOptions } from "./TransportBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCRIPT = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [1, 2] }]);
const base: TransportOptions = { details: false, onDetails: () => {}, persist: true, onPersist: () => {}, help: false, onHelp: () => {} };

let mounted: { root: Root; container: HTMLElement } | null = null;
async function render(options: TransportOptions, withScript = true) {
  const store = createVisualizer({ persist: false });
  if (withScript) store.getState().loadScriptText(SCRIPT);
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(createElement(TransportBar, { store, options })));
  return container;
}
const badge = (c: HTMLElement) => c.querySelector("[data-forge-badge]");

describe("fidelity badge", () => {
  beforeEach(() => useForge.getState().reset());
  afterEach(async () => {
    if (mounted) {
      const x = mounted;
      await act(async () => x.root.unmount());
      x.container.remove();
      mounted = null;
    }
  });

  it.each([
    ["forge", "Executed"],
    ["simulated", "AI-simulated"],
    ["manual", "Manual script"],
  ] as const)("mode %s shows %s", async (mode, label) => {
    useForge.getState().setMode(mode);
    const c = await render(base);
    expect(badge(c)?.textContent).toBe(label);
    expect(badge(c)?.getAttribute("title")).toBeTruthy();
  });
  it("updates immediately when the mode changes", async () => {
    useForge.getState().setMode("forge");
    const c = await render(base);
    expect(badge(c)?.textContent).toBe("Executed");
    await act(async () => useForge.getState().setMode("manual"));
    expect(badge(c)?.textContent).toBe("Manual script");
  });
  it("public shared views say Recorded whatever the local Forge state is", async () => {
    useForge.getState().setMode("forge");
    const c = await render({ ...base, fidelity: "recorded" });
    expect(badge(c)?.textContent).toBe("Recorded");
  });
  it("shows no badge before there is a script", async () => {
    const c = await render(base, false);
    expect(badge(c)).toBeNull();
  });
});

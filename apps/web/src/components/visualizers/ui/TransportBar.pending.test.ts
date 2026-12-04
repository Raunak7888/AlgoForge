/* R7-MANAGED: a "Visualize this code" request from the analysis report runs on the Visualizer tab, through the same hook as the button. */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ visualizeCode: vi.fn(), state: { value: "ready" as string } }));
vi.mock("@/lib/workspace/VisualizerApi", () => ({ useVisualize: () => ({ visualize: vi.fn(), visualizeCode: m.visualizeCode, loading: false, error: null }) }));
vi.mock("@/lib/auth", () => ({ useFeatureState: () => m.state.value }));

import { useWorkspace } from "@/lib/workspace/store";
import { createVisualizer } from "../engine/store";
import { TransportBar, type TransportOptions } from "./TransportBar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const base: TransportOptions = { details: false, onDetails: () => {}, persist: true, onPersist: () => {}, help: false, onHelp: () => {} };
let mounted: { root: Root; container: HTMLElement } | null = null;

async function render(options: TransportOptions) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(createElement(TransportBar, { store: createVisualizer({ persist: false }), options })));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

describe("pending visualize request", () => {
  beforeEach(() => {
    m.visualizeCode.mockReset();
    m.state.value = "ready";
    useWorkspace.getState().reset();
    useWorkspace.getState().requestVisualize({ code: "x = 1", language: "python" });
  });
  afterEach(async () => {
    if (mounted) {
      const x = mounted;
      await act(async () => x.root.unmount());
      x.container.remove();
      mounted = null;
    }
  });

  it("is taken and run once with the analyzed code and language", async () => {
    await render(base);
    expect(m.visualizeCode).toHaveBeenCalledTimes(1);
    expect(m.visualizeCode).toHaveBeenCalledWith({ code: "x = 1", language: "python" });
    expect(useWorkspace.getState().visualizeRequest).toBeNull();
  });
  it("is left alone by views without a Visualize button (shared pages)", async () => {
    await render({ ...base, showVisualize: false });
    expect(m.visualizeCode).not.toHaveBeenCalled();
    expect(useWorkspace.getState().visualizeRequest).not.toBeNull();
  });
  it("is dropped, never sent to the API, when the server offers no visualization", async () => {
    m.state.value = "unavailable";
    await render(base);
    expect(m.visualizeCode).not.toHaveBeenCalled();
    expect(useWorkspace.getState().visualizeRequest).toBeNull();
  });
});

/* R6-MANAGED: editing the script by hand detaches the inputs ("Manual script"). */
import { act, createElement, type ChangeEvent, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const saveScript = vi.hoisted(() => vi.fn(() => true));
vi.mock("../script/storage", () => ({ saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));

import { useForge } from "@/lib/forge/store";
import { useWorkspace } from "@/lib/workspace/store";
import { createVisualizer } from "../engine/store";
import type { ScriptEditorProps } from "./ScriptEditor";
import { ScriptDrawer } from "./ScriptDrawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] }]);
const B = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [7, 8, 9] }]);
const Stub: ComponentType<ScriptEditorProps> = ({ value, onChange }) =>
  createElement("textarea", { "aria-label": "Script editor", value, onChange: (e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value) });

let mounted: { root: Root; container: HTMLElement } | null = null;
async function setup() {
  const store = createVisualizer({ persist: false });
  store.getState().loadScriptText(A);
  useWorkspace.getState().reset();
  useWorkspace.getState().setForge({ forgeCode: "c", inputSpec: [], inputs: {}, script: A }, "forge");
  useForge.getState().reset();
  useForge.getState().setGenerated("c", [], {});
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(createElement(ScriptDrawer, { editor: Stub, store, defaultOpen: true })));
  return { store, container };
}
const run = (c: HTMLElement) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Run") as HTMLButtonElement;

describe("ScriptDrawer and the Forge mode", () => {
  beforeEach(() => saveScript.mockClear());
  afterEach(async () => {
    if (mounted) {
      const x = mounted;
      await act(async () => x.root.unmount());
      x.container.remove();
      mounted = null;
    }
  });

  it("running an edited script switches to manual", async () => {
    const { container } = await setup();
    const area = container.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, B);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => run(container).click());
    expect(useForge.getState().mode).toBe("manual");
  });
  it("running the unchanged script keeps the Forge mode", async () => {
    const { container } = await setup();
    await act(async () => run(container).click());
    expect(useForge.getState().mode).toBe("forge");
  });
  it("a script the ForgeCode produced (loaded through the store) does not detach", async () => {
    const { store } = await setup();
    await act(async () => {
      store.getState().loadScriptText(B);
    });
    expect(useForge.getState().mode).toBe("forge");
  });
});

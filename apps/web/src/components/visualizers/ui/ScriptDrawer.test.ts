/* R2-MANAGED: ScriptDrawer with a textarea stub editor */
import { act, createElement, type ChangeEvent, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { StoreApi } from "zustand/vanilla";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";

const saveScript = vi.hoisted(() => vi.fn(() => true));
vi.mock("../script/storage", () => ({ saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));

import { createVisualizer, type VisualizerStore } from "../engine/store";
import type { ScriptEditorProps } from "./ScriptEditor";
import { ScriptDrawer } from "./ScriptDrawer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const A = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);
const B = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [7, 8, 9] }]);

const StubEditor: ComponentType<ScriptEditorProps> = ({ value, onChange }) =>
    createElement("textarea", {
        "aria-label": "Script editor",
        value,
        onChange: (e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
    });

let mounted: { root: Root; container: HTMLElement } | null = null;

async function mount(store: StoreApi<VisualizerStore>) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    mounted = { root, container };
    await act(async () => {
        root.render(createElement(ScriptDrawer, { editor: StubEditor, store, defaultOpen: true }));
    });
    return container;
}

const area = (c: HTMLElement) => c.querySelector("textarea") as HTMLTextAreaElement;
const status = (c: HTMLElement) => c.querySelector("[data-script-status]")?.textContent ?? "";
const runButton = (c: HTMLElement) => Array.from(c.querySelectorAll("button")).find((b) => b.textContent === "Run") as HTMLButtonElement;

async function type(el: HTMLTextAreaElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(el: HTMLElement) {
    await act(async () => {
        el.click();
    });
}

describe("ScriptDrawer", () => {
    beforeEach(() => saveScript.mockClear());
    afterEach(async () => {
        vi.useRealTimers();
        if (mounted) {
            const m = mounted;
            await act(async () => m.root.unmount());
            m.container.remove();
            mounted = null;
        }
    });

    it("starts from store.scriptText", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        expect(area(c).value).toBe(A);
    });

    it("follows external changes of the store script", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        await act(async () => {
            store.getState().loadScriptText(B);
        });
        expect(area(c).value).toBe(B);
    });

    it("Run loads the editor text through the store", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        saveScript.mockClear();
        await type(area(c), B);
        expect(store.getState().scriptText).toBe(A); // typing alone does not commit
        await click(runButton(c));
        expect(store.getState().scriptText).toBe(B);
        expect(store.getState().compiled?.frames.length).toBe(1);
        expect(saveScript).toHaveBeenCalledTimes(1);
        expect(saveScript).toHaveBeenCalledWith(B);
    });

    it("never saves or loads an empty script", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        saveScript.mockClear();
        await type(area(c), "   ");
        await click(runButton(c));
        expect(store.getState().scriptText).toBe(A);
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("resets the run summary when the store script changes", async () => {
        const store = createVisualizer();
        store.getState().loadScriptText(A);
        const c = await mount(store);
        expect(status(c)).not.toMatch(/Ready/);
        await click(runButton(c));
        expect(status(c)).toMatch(/Ready.*2 steps/);
        await act(async () => {
            store.getState().loadScriptText(B);
        });
        expect(status(c)).not.toMatch(/Ready/);
    });

    it("has no autosave of its own", async () => {
        vi.useFakeTimers();
        const store = createVisualizer();
        const c = await mount(store);
        await type(area(c), "[]");
        await act(async () => {
            vi.advanceTimersByTime(3000);
        });
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("loads a catalog example through the store and shows it in the editor", async () => {
        const store = createVisualizer();
        const c = await mount(store);
        const select = c.querySelector("select") as HTMLSelectElement;
        await act(async () => {
            select.value = "bubble-sort";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        expect(store.getState().scriptText).toBe(CATALOG_SCRIPTS["bubble-sort"]);
        expect(area(c).value).toBe(CATALOG_SCRIPTS["bubble-sort"]);
    });
});

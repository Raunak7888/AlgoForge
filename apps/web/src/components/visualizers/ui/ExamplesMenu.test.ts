/* R2-MANAGED: ExamplesMenu */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { EXAMPLE_TITLES, ExamplesMenu, exampleTitle } from "./ExamplesMenu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mounted: { root: Root; container: HTMLElement } | null = null;
afterEach(async () => {
    if (mounted) {
        const m = mounted;
        await act(async () => m.root.unmount());
        m.container.remove();
        mounted = null;
    }
});

describe("ExamplesMenu", () => {
    it("has a title for every catalog entry and no stale titles", () => {
        const keys = Object.keys(CATALOG_SCRIPTS);
        for (const key of keys) expect(EXAMPLE_TITLES[key], `title for ${key}`).toBeTruthy();
        for (const key of Object.keys(EXAMPLE_TITLES)) expect(keys).toContain(key);
        expect(exampleTitle("some-new-entry")).toBe("Some new entry");
    });

    it("lists the examples and calls api.load(text) for the chosen one", async () => {
        const load = vi.fn();
        const container = document.createElement("div");
        document.body.appendChild(container);
        const root = createRoot(container);
        mounted = { root, container };
        await act(async () => {
            root.render(createElement(ExamplesMenu, { api: { load } }));
        });
        const select = container.querySelector("select") as HTMLSelectElement;
        expect(select.options.length).toBe(Object.keys(CATALOG_SCRIPTS).length + 1);
        await act(async () => {
            select.value = "binary-search";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        expect(load).toHaveBeenCalledTimes(1);
        expect(load).toHaveBeenCalledWith(CATALOG_SCRIPTS["binary-search"]);
    });
});

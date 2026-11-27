"use client";
/* R2-MANAGED: catalog examples in the script drawer header. */
import { useId } from "react";
import { CATALOG_SCRIPTS } from "@algoforge/visualizer-core/catalog-scripts";
import { inputCls } from "../shared/styles";
import type { ScriptApi } from "./ScriptDrawer";

/** Human-readable titles for the catalog keys. A key without an entry falls back to its prettified slug. */
export const EXAMPLE_TITLES: Readonly<Record<string, string>> = {
    "bubble-sort": "Bubble sort",
    "linear-search": "Linear search",
    "binary-search": "Binary search",
    "merge-sort": "Merge sort",
    "breadth-first-search": "Breadth-first search",
    "depth-first-search": "Depth-first search",
};

export function exampleTitle(key: string): string {
    return EXAMPLE_TITLES[key] ?? key.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** Picking an example calls api.load(text): the script goes through the store, and the editor and canvas follow. */
export function ExamplesMenu({ api }: { api: Pick<ScriptApi, "load"> }) {
    const id = useId();
    const keys = Object.keys(CATALOG_SCRIPTS);
    return (
        <>
            <label className="sr-only" htmlFor={id}>
                Load an example
            </label>
            <select
                id={id}
                value=""
                className={`${inputCls} h-8 w-40 py-0`}
                onChange={(e) => {
                    const text = CATALOG_SCRIPTS[e.target.value];
                    if (text) api.load(text);
                }}
            >
                <option value="">Examples</option>
                {keys.map((key) => (
                    <option key={key} value={key}>
                        {exampleTitle(key)}
                    </option>
                ))}
            </select>
        </>
    );
}

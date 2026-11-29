/* R4-MANAGED: recorded entries reach the canvas through store.loadScriptText. */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/visualizers/engine/instance", () => ({ visualizer: {} }));

import { scriptFromEntries, type ForgeEntry } from "@algoforge/visualizer-core";
import { createVisualizer } from "@/components/visualizers/engine/store";
import { loadForgeEntries } from "./load";

const ENTRIES: ForgeEntry[] = [
  { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
  { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
];

describe("loadForgeEntries", () => {
  it("loads the serialized entries through loadScriptText and returns the compiled script", () => {
    const store = createVisualizer({ persist: false });
    const spy = vi.spyOn(store.getState(), "loadScriptText");
    const compiled = loadForgeEntries(ENTRIES, store);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(scriptFromEntries(ENTRIES));
    expect(compiled.ok).toBe(true);
    const s = store.getState();
    expect(s.scriptText).toBe(JSON.stringify(ENTRIES, null, 2));
    expect(s.compiled?.frames.length).toBe(2);
    expect(s.transport.status).toBe("ready");
    expect(s.transport.total).toBe(2);
  });

  it("keeps the existing playback reset behaviour", () => {
    const store = createVisualizer({ persist: false });
    loadForgeEntries(ENTRIES, store);
    store.getState().seekTo(1);
    expect(store.getState().transport.cursor).toBe(1);
    loadForgeEntries(ENTRIES.slice(0, 1), store);
    const t = store.getState().transport;
    expect(t.cursor).toBe(-1);
    expect(t.total).toBe(1);
  });
});

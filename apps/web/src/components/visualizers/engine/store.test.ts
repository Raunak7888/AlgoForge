/* R2-MANAGED: store.loadScriptText */
import { beforeEach, describe, expect, it, vi } from "vitest";

const saveScript = vi.hoisted(() => vi.fn(() => true));
vi.mock("../script/storage", () => ({ saveScript, loadScript: () => null, SCRIPT_KEY: "test" }));

import { createVisualizer } from "./store";

const SCRIPT = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);
const OTHER = JSON.stringify([{ step: 1, id: "A", ds: "array", op: "initialize", values: [9, 8] }]);

describe("visualizer store: loadScriptText", () => {
    beforeEach(() => saveScript.mockClear());

    it("starts without a script", () => {
        expect(createVisualizer().getState().scriptText).toBe("");
    });

    it("compiles the text, loads it and remembers it", () => {
        const store = createVisualizer();
        const compiled = store.getState().loadScriptText(SCRIPT);
        expect(compiled.ok).toBe(true);
        const s = store.getState();
        expect(s.compiled).toBe(compiled);
        expect(s.compiled?.frames.length).toBe(2);
        expect(s.scriptText).toBe(SCRIPT);
        expect(s.transport.status).toBe("ready");
        expect(s.transport.total).toBe(2);
    });

    it("goes through the existing load()", () => {
        const store = createVisualizer();
        const load = vi.spyOn(store.getState(), "load");
        store.getState().loadScriptText(SCRIPT);
        expect(load).toHaveBeenCalledTimes(1);
        expect(load.mock.calls[0][0]?.frames.length).toBe(2);
    });

    it("persists the text once through saveScript", () => {
        const store = createVisualizer();
        store.getState().loadScriptText(SCRIPT);
        expect(saveScript).toHaveBeenCalledTimes(1);
        expect(saveScript).toHaveBeenCalledWith(SCRIPT);
    });

    it("does not persist in a private store (persist: false), but still updates it", () => {
        const store = createVisualizer({ persist: false });
        store.getState().loadScriptText(SCRIPT);
        expect(saveScript).not.toHaveBeenCalled();
        expect(store.getState().scriptText).toBe(SCRIPT);
    });

    it("follows the compiler's validation: invalid text loads as invalid", () => {
        const store = createVisualizer();
        const compiled = store.getState().loadScriptText("not json");
        expect(compiled.ok).toBe(false);
        expect(store.getState().transport.status).toBe("invalid");
        expect(store.getState().scriptText).toBe("not json");
    });

    it("never persists an empty script", () => {
        const store = createVisualizer();
        store.getState().loadScriptText("   ");
        expect(saveScript).not.toHaveBeenCalled();
    });

    it("resets playback like load() does", () => {
        const store = createVisualizer();
        store.getState().loadScriptText(SCRIPT);
        store.getState().seekTo(1);
        expect(store.getState().transport.cursor).toBe(1);
        store.getState().loadScriptText(OTHER);
        const t = store.getState().transport;
        expect(t.cursor).toBe(-1);
        expect(t.total).toBe(1);
    });
});

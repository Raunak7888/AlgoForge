/* R5-MANAGED: useVisualize runs ForgeCode first (generate, sandbox, compile) and falls back to the AI-simulated
 * visualization. It still reports rejected operations instead of hiding them (R3). */
import { act, renderHook } from "@testing-library/react";
import type { StoreApi } from "zustand/vanilla";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { ApiError } from "@/lib/api/errors";
import { useWorkspace } from "@/lib/workspace/store";
import type { VisualizerStore } from "../../components/visualizers/engine";

const m = vi.hoisted(() => ({
    generate: vi.fn(),
    generateForge: vi.fn(),
    runForge: vi.fn(),
    compile: vi.fn(),
    openLogin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "authed", openLoginModal: m.openLogin }) }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateVisualization: m.generate, generateForge: m.generateForge } }));
vi.mock("@/lib/forge/sandbox", () => ({ runForge: m.runForge }));
vi.mock("../../components/visualizers/engine/instance", () => ({ visualizer: {} }));
vi.mock("../../components/visualizers/script", () => ({ compileScript: m.compile }));

import { requestVisualization, useVisualize } from "./VisualizerApi";

const ENTRIES = [{ step: 1, id: "A", ds: "array", op: "initialize", values: [1] }];
const FORGE = { forgeCode: 'viz.array("A", inputs.arr);', inputSpec: [], inputs: {}, cached: false };
const SIM = (warnings = 0) => ({ script: "[]", stepCount: 1, structures: [], cached: false, warnings });
const compiled = (rejected: number) => ({ ok: true, diagnostics: [], frames: [{ beats: Array.from({ length: rejected }, () => ({ outcome: { ok: false } })) }] });

function fakeStore() {
    const loadScriptText = vi.fn();
    return { store: { getState: () => ({ loadScriptText }) } as unknown as StoreApi<VisualizerStore>, loadScriptText };
}

async function run() {
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
        await result.current.visualize();
    });
    return { result, loadScriptText };
}

describe("useVisualize", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        useWorkspace.getState().reset();
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
        m.compile.mockReturnValue(compiled(0));
        m.runForge.mockResolvedValue({ ok: true, entries: ENTRIES, stepCount: 1 });
        m.generateForge.mockResolvedValue(FORGE);
        m.generate.mockResolvedValue(SIM());
    });

    it("runs ForgeCode through the sandbox and loads the recorded script", async () => {
        const { result, loadScriptText } = await run();
        expect(m.runForge).toHaveBeenCalledWith({ code: FORGE.forgeCode, inputs: FORGE.inputs });
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(loadScriptText).toHaveBeenCalledWith(scriptFromEntries(ENTRIES));
        expect(m.generate).not.toHaveBeenCalled();
        expect(result.current.error).toBeNull();
        expect(result.current.warning).toBeNull();
        const ws = useWorkspace.getState();
        expect(ws.visualizationMode).toBe("forge");
        expect(ws.forge).toEqual({ forgeCode: FORGE.forgeCode, inputSpec: [], inputs: {}, script: scriptFromEntries(ENTRIES) });
    });

    it("falls back to the simulated visualization when ForgeCode generation fails, and says so", async () => {
        m.generateForge.mockRejectedValue(new ApiError({ status: 502, code: "AI_INVALID_OUTPUT", message: "bad" }));
        const { result, loadScriptText } = await run();
        expect(m.generate).toHaveBeenCalledTimes(1);
        expect(loadScriptText).toHaveBeenCalledWith("[]");
        expect(result.current.error).toBeNull();
        expect(result.current.warning).toMatch(/AI-simulated/);
        expect(console.warn).toHaveBeenCalled();
        const ws = useWorkspace.getState();
        expect(ws.visualizationMode).toBe("simulated");
        expect(ws.forge).toBeNull();
    });

    it("falls back when the sandbox run fails", async () => {
        m.runForge.mockResolvedValue({ ok: false, code: "runtime", message: "boom" });
        const { result, loadScriptText } = await run();
        expect(m.generate).toHaveBeenCalledTimes(1);
        expect(loadScriptText).toHaveBeenCalledWith("[]");
        expect(result.current.warning).toMatch(/boom/);
        expect(useWorkspace.getState().visualizationMode).toBe("simulated");
    });

    it("falls back when the recorded script does not compile, and never loads the invalid one", async () => {
        m.compile.mockReturnValueOnce({ ok: false, diagnostics: [{ severity: "error", message: "nope" }], frames: [] }).mockReturnValue(compiled(0));
        const { loadScriptText } = await run();
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(loadScriptText).toHaveBeenCalledWith("[]");
    });

    it("an older API without the forge endpoint still works through the fallback", async () => {
        m.generateForge.mockRejectedValue(new ApiError({ status: 404, code: "NOT_FOUND", message: "no" }));
        const { result, loadScriptText } = await run();
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBeNull();
    });

    it.each([401, 429, 400])("does not try the simulated path after a %s (it would fail the same way)", async (status) => {
        m.generateForge.mockRejectedValue(new ApiError({ status, code: status === 429 ? "QUOTA_EXCEEDED" : status === 401 ? "UNAUTHORIZED" : "BAD_REQUEST", message: "x" }));
        const { result, loadScriptText } = await run();
        expect(m.generate).not.toHaveBeenCalled();
        expect(loadScriptText).not.toHaveBeenCalled();
        expect(result.current.error).toBeTruthy();
    });

    it("reports an error when the fallback fails too", async () => {
        m.generateForge.mockRejectedValue(new ApiError({ status: 503, code: "AI_PROVIDER_UNAVAILABLE", message: "down" }));
        m.generate.mockRejectedValue(new ApiError({ status: 503, code: "AI_PROVIDER_UNAVAILABLE", message: "down" }));
        const { result, loadScriptText } = await run();
        expect(loadScriptText).not.toHaveBeenCalled();
        expect(result.current.error).toBeTruthy();
    });

    it("still shows how many operations were rejected", async () => {
        m.compile.mockReturnValue(compiled(2));
        const { result, loadScriptText } = await run();
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(result.current.warning).toMatch(/2 operations were rejected/);
    });

    it("the simulated path uses the larger of the server's count and its own", async () => {
        m.generateForge.mockRejectedValue(new ApiError({ status: 502, code: "BAD_GATEWAY", message: "x" }));
        m.generate.mockResolvedValue(SIM(3));
        const { result } = await run();
        expect(result.current.warning).toMatch(/3 operations were rejected/);
    });
});

describe("requestVisualization", () => {
    beforeEach(() => vi.resetAllMocks());
    it("returns the script with the number of rejected operations", async () => {
        m.generate.mockResolvedValue(SIM(2));
        await expect(requestVisualization("code", "javascript")).resolves.toEqual({ script: "[]", warnings: 2 });
    });
});

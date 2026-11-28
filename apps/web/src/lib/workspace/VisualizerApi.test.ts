/* R3-MANAGED: useVisualize reports rejected operations instead of hiding them. */
import { act, renderHook } from "@testing-library/react";
import type { StoreApi } from "zustand/vanilla";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VisualizerStore } from "../../components/visualizers/engine";

const m = vi.hoisted(() => ({
    generate: vi.fn(),
    compile: vi.fn(),
    openLogin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ status: "authed", openLoginModal: m.openLogin }) }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { generateVisualization: m.generate } }));
vi.mock("../../components/visualizers/engine/instance", () => ({ visualizer: {} }));
vi.mock("../../components/visualizers/script", () => ({ compileScript: m.compile }));

import { requestVisualization, useVisualize } from "./VisualizerApi";

const res = (warnings: number) => ({ script: "[]", stepCount: 1, structures: [], cached: false, warnings });
const compiled = (rejected: number) => ({
    ok: true,
    diagnostics: [],
    frames: [{ beats: Array.from({ length: rejected }, () => ({ outcome: { ok: false } })) }],
});

function fakeStore() {
    const loadScriptText = vi.fn();
    return { store: { getState: () => ({ loadScriptText }) } as unknown as StoreApi<VisualizerStore>, loadScriptText };
}

async function run(warnings: number, rejected: number) {
    m.generate.mockResolvedValue(res(warnings));
    m.compile.mockReturnValue(compiled(rejected));
    const { store, loadScriptText } = fakeStore();
    const { result } = renderHook(() => useVisualize(store));
    await act(async () => {
        await result.current.visualize();
    });
    return { result, loadScriptText };
}

describe("requestVisualization", () => {
    beforeEach(() => vi.clearAllMocks());
    it("returns the script with the number of rejected operations", async () => {
        m.generate.mockResolvedValue(res(2));
        await expect(requestVisualization("code", "javascript")).resolves.toEqual({ script: "[]", warnings: 2 });
    });
});

describe("useVisualize warnings", () => {
    beforeEach(() => vi.clearAllMocks());
    it("shows how many operations were rejected and still loads the script", async () => {
        const { result, loadScriptText } = await run(2, 2);
        expect(loadScriptText).toHaveBeenCalledTimes(1);
        expect(result.current.error).toBeNull();
        expect(result.current.warning).toMatch(/2 operations were rejected/);
    });
    it("uses the larger of the server's count and its own", async () => {
        const { result } = await run(0, 1);
        expect(result.current.warning).toMatch(/1 operation was rejected/);
    });
    it("shows no warning for a clean script", async () => {
        const { result } = await run(0, 0);
        expect(result.current.warning).toBeNull();
    });
});

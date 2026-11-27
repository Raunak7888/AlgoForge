/* R2-MANAGED: TransportBar Visualize button */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const visualize = vi.hoisted(() => vi.fn());
const feature = vi.hoisted(() => ({ state: "ready" as string }));

vi.mock("@/lib/workspace/VisualizerApi", () => ({ useVisualize: () => ({ visualize, loading: false, error: null }) }));
vi.mock("@/lib/auth", () => ({ useFeatureState: () => feature.state }));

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
    await act(async () => {
        root.render(createElement(TransportBar, { store: createVisualizer(), options }));
    });
    return container;
}
const button = (c: HTMLElement) => c.querySelector<HTMLButtonElement>('button[aria-label="Visualize algorithm"]');

describe("TransportBar Visualize", () => {
    beforeEach(() => {
        visualize.mockClear();
        feature.state = "ready";
    });
    afterEach(async () => {
        if (mounted) {
            const m = mounted;
            await act(async () => m.root.unmount());
            m.container.remove();
            mounted = null;
        }
    });

    it("is shown by default and starts Visualize on click", async () => {
        const c = await render(base);
        const b = button(c);
        expect(b).not.toBeNull();
        expect(b?.getAttribute("aria-disabled")).toBeNull();
        await act(async () => b?.click());
        expect(visualize).toHaveBeenCalledTimes(1);
    });

    it("is hidden with showVisualize={false}, other controls stay", async () => {
        const c = await render({ ...base, showVisualize: false });
        expect(button(c)).toBeNull();
        expect(c.querySelector('button[aria-label="Play"]')).not.toBeNull();
    });

    it("stays enabled for guests (the click opens the sign-in prompt)", async () => {
        feature.state = "needs-account";
        const c = await render(base);
        expect(button(c)?.getAttribute("aria-disabled")).toBeNull();
        await act(async () => button(c)?.click());
        expect(visualize).toHaveBeenCalledTimes(1);
    });

    for (const state of ["unavailable", "preview"]) {
        it(`is disabled with an explanation when the server offers no AI (${state})`, async () => {
            feature.state = state;
            const c = await render(base);
            const b = button(c);
            expect(b?.getAttribute("aria-disabled")).toBe("true");
            expect(b?.getAttribute("title")).toMatch(/not configured/i);
            expect(c.querySelector("#visualize-unavailable")?.textContent).toMatch(/not configured/i);
            await act(async () => b?.click());
            expect(visualize).not.toHaveBeenCalled();
        });
    }

    it("does not start a request while availability is still being checked", async () => {
        feature.state = "loading";
        const c = await render(base);
        expect(button(c)?.getAttribute("aria-disabled")).toBe("true");
        await act(async () => button(c)?.click());
        expect(visualize).not.toHaveBeenCalled();
    });
});

"use client";
/* R2-MANAGED: VisualizerPanel = script drawer (collapsible) above the canvas, player controls at the bottom. */
import { useEffect } from "react";
import type { StoreApi } from "zustand/vanilla";
import { useWorkspace } from "@/lib/workspace/store";
import { VisualizerCanvas } from "../canvas";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import { InputPanel } from "./InputPanel";
import { LazyScriptEditor } from "./LazyScriptEditor";
import { PlayerChrome } from "./PlayerChrome";
import { SavedWork } from "./SavedWork";
import { ScriptDrawer } from "./ScriptDrawer";

interface Props {
    store?: StoreApi<VisualizerStore>;
}

const CANVAS_CLASS =
    "relative min-h-[260px] w-full flex-1 touch-none select-none overflow-hidden rounded-2xl border border-neutral-500/25 bg-neutral-500/5 outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/40";

/** Rest on the last finished step when the panel leaves the screen. */
export function parkPlayback(store: StoreApi<VisualizerStore>): void {
    const s = store.getState();
    const t = s.transport;
    if (t.running !== null) s.seek(t.cursor);
}

export function VisualizerPanel({ store = visualizer }: Props) {
    const savedTitle = useWorkspace((s) => s.savedVisualization?.title ?? null);

    useEffect(() => () => parkPlayback(store), [store]);

    return (
        <div data-visualizer-panel className="flex h-full min-h-0 w-full flex-col gap-1.5 overflow-hidden p-1.5">
            {/* The drawer grows only while its editor is open (h-72 lives inside it) and scrolls instead of squeezing the canvas away. */}
            <div data-script-drawer className="max-h-[45vh] shrink-0 overflow-y-auto">
                <ScriptDrawer editor={LazyScriptEditor} store={store} dark title={savedTitle} extras={(api) => <SavedWork api={api} />} />
            </div>
            <InputPanel store={store} />
            <div className="relative flex min-h-0 flex-1 flex-col">
                <VisualizerCanvas store={store} className={CANVAS_CLASS} />
            </div>
            <div className="shrink-0">
                <PlayerChrome store={store} />
            </div>
        </div>
    );
}

"use client";
import { useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import type { Fidelity } from "./ForgeBadge";
import { MessageDock } from "./MessageDock";
import { ShortcutsHelp, TransportBar } from "./TransportBar";
import { useTransportHotkeys } from "./useTransportHotkeys";

/** Everything under the canvas, kept compact so the canvas gets the space: narration (only when present), one transport row, shortcut help. */
export function PlayerChrome({ store = visualizer, showVisualize = true, fidelity = "live", hotkeys = true }: { store?: StoreApi<VisualizerStore>; showVisualize?: boolean; fidelity?: Fidelity; hotkeys?: boolean }) {
    const [details, setDetails] = useState(false);
    const [persist, setPersist] = useState(true);
    const [help, setHelp] = useState(false);

    const toggleDetails = () => setDetails((d) => !d);
    const toggleHelp = () => setHelp((h) => !h);

    useTransportHotkeys(store, { messages: toggleDetails, help: toggleHelp }, hotkeys);

    return (
        <div className="flex flex-col gap-1.5">
            <MessageDock store={store} details={details} persist={persist} />
            <TransportBar
                store={store}
                options={{
                    details,
                    onDetails: toggleDetails,
                    persist,
                    onPersist: () => setPersist((p) => !p),
                    help,
                    onHelp: toggleHelp,
                    showVisualize,
                    fidelity,
                }}
            />
            <ShortcutsHelp open={help} onClose={() => setHelp(false)} />
        </div>
    );
}

// R10-MANAGED: PlayerChrome hotkeys prop.

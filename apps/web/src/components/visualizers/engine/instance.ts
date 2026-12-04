"use client";
import { useStore } from "zustand";
import { loadScript } from "../script/storage";
import { createVisualizer, type VisualizerStore } from "./store";

/** The app-wide visualizer. One canvas, one transport. */
export const visualizer = createVisualizer({ persist: false });

// Restore the script of the last session so a reload keeps it (browser only: the server has no storage).
if (typeof window !== "undefined") {
    const saved = loadScript();
    if (saved !== null && saved.trim() !== "") visualizer.getState().loadScriptText(saved);
}

export function useVisualizer<T>(selector: (s: VisualizerStore) => T): T {
    return useStore(visualizer, selector);
}
